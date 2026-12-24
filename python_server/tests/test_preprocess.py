"""DICOM 的转换、对齐和检查。去颅骨模型很大，这里用已知的脑代替；头部影像用随代码发布的标准脑"""
import json
import math
from types import SimpleNamespace

import numpy as np
import pytest
import SimpleITK as sitk
import torch

pytest.importorskip("dcm2niix")
pytest.importorskip("pydicom")

from app import hdbet, preprocess, segmentation  # noqa: E402
from app.jobs import Job  # noqa: E402
from data_loader.volumes import MODALS, InputError, find_files, load_volume  # noqa: E402
from tests.test_dicom import write_series  # noqa: E402

GPU = SimpleNamespace(type="cuda")
CENTRE = (119.5, -119.5, 77.)


@pytest.fixture(scope="module")
def head():
    """标准脑，换成和 BraTS 一样的排列"""
    return sitk.Resample(sitk.ReadImage(str(preprocess.ATLAS), sitk.sitkFloat32), preprocess.standard_grid())


@pytest.fixture(scope="module")
def brain(head):
    """标准脑里大约是脑的范围：一个椭球"""
    z, y, x = np.ogrid[:155, :240, :240]
    mask = sitk.GetImageFromArray((((z - 75) / 58) ** 2 + ((y - 115) / 82) ** 2 + ((x - 120) / 66) ** 2 < 1).astype(np.uint8))
    mask.CopyInformation(head)
    return mask


def pose(degrees=(0, 0, 0), shift=(0, 0, 0)):
    """扫描时头的位置"""
    found = sitk.Euler3DTransform()
    found.SetCenter(CENTRE)
    found.SetRotation(*map(math.radians, degrees))
    found.SetTranslation([float(x) for x in shift])
    return found


def scan(head, where, spacing):
    """像扫描仪一样，按指定的层厚扫描摆成 where 的头"""
    size = [round(length / step) for length, step in zip((230, 230, 165), spacing)]
    origin = [middle - (count - 1) * step / 2 for middle, count, step in zip(CENTRE, size, spacing)]
    return sitk.Resample(head, size, where, sitk.sitkLinear, origin, spacing, head.GetDirection(), 0.)


def difference(found, expected, brain):
    """两个变换把脑里的点放到的位置平均差多少毫米"""
    points = [brain.TransformIndexToPhysicalPoint([int(x) for x in index[::-1]]) for index in np.argwhere(sitk.GetArrayViewFromImage(brain))[::9973]]
    return np.linalg.norm([np.subtract(found.TransformPoint(p), expected.TransformPoint(p)) for p in points], axis=1).mean()


# ---------- 转换 ----------

def test_converted_volume_keeps_real_positions_and_drops_patient_details(tmp_path):
    volume = np.arange(12 * 20 * 16).reshape(12, 20, 16)
    # 有的 DICOM 里层间距写错了，要以每层的位置为准
    write_series(tmp_path / "Flair", volume, spacing=(.5, .75, 6), origin=(-10, 20, 30), SpacingBetweenSlices=1, PatientID="SECRET1",
                 ImageComments="SECRET2", RepetitionTime=9000, EchoTime=120, ScanningSequence="SE", MRAcquisitionType="2D")
    image = preprocess.convert(tmp_path / "Flair", "Flair")
    assert sorted(image.GetSize()) == [12, 16, 20] and np.allclose(sorted(image.GetSpacing()), [.5, .75, 6])
    for z, y, x in ((0, 0, 0), (3, 5, 7), (11, 19, 15)):
        index = image.TransformPhysicalPointToIndex((-10 + x * .5, 20 + y * .75, 30 + z * 6))
        assert image[index] == volume[z, y, x]
    assert not image.GetMetaDataKeys()
    sitk.WriteImage(image, str(tmp_path / "saved.nii"))
    assert b"SECRET" not in (tmp_path / "saved.nii").read_bytes()


def test_unusable_dicom_is_explained(tmp_path):
    (tmp_path / "T2").mkdir()
    (tmp_path / "T2" / "0.dcm").write_bytes(b"broken")
    with pytest.raises(InputError, match="T2 的 DICOM 拼不成"):
        preprocess.convert(tmp_path / "T2", "T2")


# ---------- 对齐 ----------

def test_thick_slices_are_aligned_to_the_reference(head, brain):
    turned = pose((6, -5, 8), (7, -6, 5))
    reference, moving = scan(head, pose(), (1, 1, 1)), scan(head, turned, (.9, .9, 6))
    moving = sitk.Cast(sitk.Sqrt(moving) * -1 + 60, sitk.sitkFloat32)  # 不同的模态，亮暗关系不一样
    found = preprocess.align_to_reference(reference, preprocess._even(moving), "T2")
    assert difference(turned, pose(), brain) > 8
    # scan 用的变换从原片指向标准的头，反过来才是要找的
    assert difference(found, turned.GetInverse(), brain) < 1.5


def test_tilted_head_still_lands_on_the_atlas(head, brain):
    atlas = sitk.ReadImage(str(preprocess.ATLAS), sitk.sitkFloat32)
    turned = pose((25, 5, -22), (12, -15, 10))
    found = preprocess.align_to_atlas(atlas, scan(head, turned, (1, 1, 1)))
    assert difference(found, turned.GetInverse(), brain) < 1.5


def test_images_without_overlap_are_explained(head):
    empty = sitk.Image(20, 20, 20, sitk.sitkFloat32)
    empty.SetOrigin((9000., 9000., 9000.))
    with pytest.raises(InputError, match="没有对齐成功"):
        preprocess._align(head, empty, (sitk.Euler3DTransform(),), "T2 和 T1c ")


# ---------- 检查 ----------

@pytest.fixture
def aligned(head, brain):
    return {"images": dict.fromkeys(MODALS, head), "natives": dict.fromkeys(MODALS, head),
            "transforms": dict.fromkeys(MODALS, sitk.Transform(3, sitk.sitkIdentity)), "brains": dict.fromkeys(MODALS, brain)}


def moved(brain, z=0, y=0):
    return sitk.Resample(brain, brain, sitk.TranslationTransform(3, (0., float(y), float(z))), sitk.sitkNearestNeighbor, 0)


def test_good_alignment_is_recorded(aligned):
    record = preprocess.check(**aligned)
    assert 1200 < record["brainMl"] < 1400
    assert record["Flair"] == {"size": (240, 240, 155), "spacing": [1, 1, 1], "covered": 1, "overlap": 1}
    json.dumps(record)


def test_obvious_mistakes_stop_the_job(aligned, head, brain):
    def stops(match, **changes):
        with pytest.raises(InputError, match=match):
            preprocess.check(**{**aligned, **changes})

    stops("T2 和 T1c 没有对齐", brains={**aligned["brains"], "T2": moved(brain, y=12)})
    stops("去颅骨没有成功", brains=dict.fromkeys(MODALS, sitk.BinaryErode(brain, [25] * 3)))
    stops("在范围外面", brains=dict.fromkeys(MODALS, moved(brain, z=-40)))
    stops("Flair 只扫到了", natives={**aligned["natives"], "Flair": head[:, :, 60:]})


def test_slightly_short_scan_is_not_mistaken_for_misalignment(aligned, head, brain):
    kept = sitk.GetArrayFromImage(brain)
    kept[:28] = 0  # 最下面几层没有扫到，那里也就找不到脑
    kept = sitk.GetImageFromArray(kept)
    kept.CopyInformation(brain)
    record = preprocess.check(**{**aligned, "natives": {**aligned["natives"], "T2": head[:, :, 28:]}, "brains": {**aligned["brains"], "T2": kept}})
    assert .9 < record["T2"]["covered"] < .98 and record["T2"]["overlap"] == 1


def test_values_outside_int16_are_rescaled(head, brain):
    for factor in (1e-4, 1, 100):
        volume = sitk.GetArrayFromImage(preprocess._compact(head * factor, brain))
        assert volume.dtype == np.int16 and 1000 < volume.max() < 32767 and volume.min() == 0
        assert not volume[sitk.GetArrayViewFromImage(brain) == 0].any()
    with pytest.raises(InputError, match="空白"):
        preprocess._compact(head * 0, brain)


# ---------- 整个流程 ----------

@pytest.fixture
def case(tmp_path, head, brain, monkeypatch):
    """四种影像都是同一个头，层厚和头位不同，存成真正的 DICOM"""
    settings = {"T1c": (pose((4, 0, -6), (5, 3, -4)), (1, 1, 2)), "T1": (pose((5, 1, -6), (6, 3, -4)), (1, 1, 5)),
                "T2": (pose((4, 0, -4), (5, 5, -3)), (1, 1, 5)), "Flair": (pose((3, 0, -6), (5, 3, -6)), (1, 1, 5))}
    folder = tmp_path / "case"
    for modal, (where, spacing) in settings.items():
        image = scan(head, where, spacing)
        write_series(folder / "dicom" / modal, sitk.GetArrayFromImage(image).clip(0), image.GetSpacing(), image.GetOrigin(), PatientID="SECRET")
    monkeypatch.setattr(preprocess, "check_installed", lambda: None)
    monkeypatch.setattr(hdbet, "load", lambda device: None)
    monkeypatch.setattr(hdbet, "brain_mask", lambda predictor, image, quick=False: brain)
    return folder


def test_dicom_becomes_four_standard_volumes(case, head, brain):
    stages = []
    assert preprocess.is_needed(case)
    preprocess.run(str(case), GPU, stages.append)
    assert stages == ["converting", "aligning", "stripping"]
    assert not preprocess.is_needed(case)  # 原片已经删除，重新分割时直接用处理好的

    inside = sitk.GetArrayViewFromImage(brain) > 0
    expected = sitk.GetArrayViewFromImage(head)[inside]
    files = find_files(case)
    for modal in MODALS:
        volume = load_volume(modal, files[modal])
        assert volume.dtype == np.int16 and not volume[~inside].any()
        assert np.corrcoef(volume[inside], expected)[0, 1] > (.95 if modal == "T1c" else .8), modal
    assert sitk.ReadImage(files["Flair"]).GetOrigin() == (0, -239, 0)

    native = case / "native"
    assert sorted(file.name for file in native.iterdir()) == sorted(
        ["check.png", "record.json", *(modal + end for modal in MODALS for end in (".nii.gz", ".tfm"))])
    assert json.loads((native / "record.json").read_text())["T2"]["spacing"][2] == 5
    assert not any(b"SECRET" in file.read_bytes() for file in case.rglob("*") if file.is_file())


def test_failure_keeps_the_dicom_for_another_try(case, brain, monkeypatch):
    monkeypatch.setattr(preprocess, "_register", lambda fixed, moving, start, levels: (sitk.Euler3DTransform(start), 0))  # 不关心对得准不准
    small = sitk.BinaryErode(brain, [25] * 3)
    monkeypatch.setattr(hdbet, "brain_mask", lambda predictor, image, quick=False: small)
    with pytest.raises(InputError, match="去颅骨没有成功"):
        preprocess.run(case, GPU, lambda stage: None)
    assert preprocess.is_needed(case) and not list(case.glob("*.mha"))
    assert (case / "native" / "check.png").is_file()  # 看得出问题在哪
    monkeypatch.setattr(hdbet, "brain_mask", lambda predictor, image, quick=False: brain)
    preprocess.run(case, GPU, lambda stage: None)
    assert len(find_files(case)) == 4


def test_missing_parts_are_explained_before_any_work(tmp_path, monkeypatch):
    monkeypatch.setattr(preprocess, "find_spec", lambda name: None)
    with pytest.raises(InputError, match="requirements-dicom.txt"):
        preprocess.run(tmp_path, GPU, None)
    monkeypatch.setattr(preprocess, "find_spec", lambda name: name)
    monkeypatch.setattr(hdbet, "is_ready", lambda: False)
    with pytest.raises(InputError, match="app.hdbet"):
        preprocess.run(tmp_path, GPU, None)
    monkeypatch.setattr(hdbet, "is_ready", lambda: True)
    with pytest.raises(InputError, match="需要 GPU"):
        preprocess.run(tmp_path, torch.device("cpu"), None)
    with pytest.raises(InputError, match="缺少 Flair、T1、T1c、T2"):
        preprocess.run(tmp_path, GPU, None)


# ---------- 接入分割任务 ----------

def test_segmentation_prepares_dicom_first(tmp_path, monkeypatch):
    def prepare(folder, device, on_progress):
        on_progress("converting")
        for modal in MODALS:
            sitk.WriteImage(sitk.GetImageFromArray(np.ones((155, 240, 240), np.int16)), str(tmp_path / f"{modal}.mha"))
        (tmp_path / "dicom").rmdir()

    stages, segmenter = [], segmentation.Segmenter()
    segmenter.device = torch.device("cpu")
    monkeypatch.setattr(preprocess, "run", prepare)
    monkeypatch.setattr(segmenter, "predict", lambda net, volume: np.zeros((155, 240, 240), np.uint8))
    (tmp_path / "dicom").mkdir()
    segmenter.run(str(tmp_path), str(tmp_path / "slices" / "a"), stages.append)
    segmenter.run(str(tmp_path), str(tmp_path / "slices" / "b"), stages.append)  # 重新分割时不再处理
    assert stages == ["converting", "loading", "predicting", "loading", "predicting"]
    assert (tmp_path / "result.mha").is_file()


def test_job_tells_the_page_whether_dicom_comes_first():
    assert (Job(1, "张三", "10001", "/uploads/abc").view()["dicom"], Job(1, "张三", "10001", "/uploads/abc").stage) == (False, "loading")
    view = Job(1, "张三", "10001", "/uploads/abc", dicom=True).view()
    assert (view["dicom"], view["stage"]) == (True, "converting")
