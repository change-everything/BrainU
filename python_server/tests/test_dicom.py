"""识别 DICOM 序列，以及从命令行导入"""
import json
from pathlib import Path

import numpy as np
import pytest

pydicom = pytest.importorskip("pydicom")

from pydicom.dataset import Dataset, FileMetaDataset  # noqa: E402
from pydicom.uid import ExplicitVRLittleEndian, MRImageStorage, generate_uid  # noqa: E402

from app import db, import_dicom, preprocess  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.dicom import Series, choose, modal_of, read_folder  # noqa: E402
from data_loader.volumes import InputError  # noqa: E402
from tests.test_api import data, error  # noqa: E402

URL = "/api/tumor/segment/dicom"


def write_series(folder, volume, spacing=(1., 1., 1.), origin=(0., 0., 0.), uid=None, **tags):
    """
    把影像存成一个轴位序列
    :param volume: z、y、x 排列
    :param spacing: x、y、z 方向的毫米数
    """
    folder.mkdir(parents=True, exist_ok=True)
    common = {"PatientID": "P1", "PatientName": "ZHANG^SAN", "PatientSex": "M", "PatientAge": "052Y", "StudyDate": "20260105", **tags}
    uid, frame = uid or generate_uid(), generate_uid()
    for i, layer in enumerate(volume):
        one = Dataset()
        one.file_meta = FileMetaDataset()
        one.file_meta.TransferSyntaxUID, one.file_meta.MediaStorageSOPClassUID = ExplicitVRLittleEndian, MRImageStorage
        one.SOPClassUID, one.SOPInstanceUID = MRImageStorage, generate_uid()
        one.file_meta.MediaStorageSOPInstanceUID = one.SOPInstanceUID
        one.Modality, one.SeriesInstanceUID, one.StudyInstanceUID, one.FrameOfReferenceUID = "MR", uid, "1.2.3", frame
        one.InstanceNumber, one.SeriesNumber, one.Manufacturer = i + 1, 1, "SIEMENS"
        one.ImageOrientationPatient, one.PixelSpacing = [1, 0, 0, 0, 1, 0], [spacing[1], spacing[0]]
        one.ImagePositionPatient, one.SliceThickness = [origin[0], origin[1], origin[2] + i * spacing[2]], spacing[2]
        one.Rows, one.Columns = layer.shape
        one.SamplesPerPixel, one.PhotometricInterpretation, one.PixelRepresentation = 1, "MONOCHROME2", 0
        one.BitsAllocated, one.BitsStored, one.HighBit = 16, 16, 15
        for key, value in common.items():
            setattr(one, key, value)
        one.PixelData = layer.astype("<u2").tobytes()
        one.save_as(folder / f"IM{i:04d}", enforce_file_format=True)


PARAMETERS = {
    "Flair": {"SeriesDescription": "t2_tirm_tra_dark-fluid", "RepetitionTime": 9000, "EchoTime": 120, "InversionTime": 2500},
    "T1": {"SeriesDescription": "t1_tra", "RepetitionTime": 500, "EchoTime": 9},
    "T1c": {"SeriesDescription": "t1_tra_+C", "RepetitionTime": 500, "EchoTime": 9, "ContrastBolusAgent": "GADOVIST"},
    "T2": {"SeriesDescription": "t2_tse_tra", "RepetitionTime": 5000, "EchoTime": 100, "ContrastBolusAgent": "GADOVIST"},
}


@pytest.fixture
def exam(tmp_path):
    folder = tmp_path / "光盘"
    for modal, tags in PARAMETERS.items():
        write_series(folder / "DICOM" / modal, np.full((12, 4, 4), 100), **tags)
    write_series(folder / "DICOM" / "定位", np.ones((3, 4, 4)), SeriesDescription="localizer")
    write_series(folder / "DICOM" / "弥散", np.ones((40, 4, 4)), SeriesDescription="ep2d_diff_tra", RepetitionTime=5000, EchoTime=90)
    (folder / "README.TXT").write_text("阅片程序说明")
    return folder


@pytest.mark.parametrize("name, tr, te, ti, contrast, expected", [
    ("t1 axial: Processed_CaPTk", 1760, 3.87, 950, "", "T1"),
    ("t1 axial stealth-post : Processed_CaPTk", 1760, 3.87, 950, "有", "T1c"),
    ("T2 SAG SPACE: Processed_CaPTk", 3200, 444, None, "有", "T2"),  # 打了造影剂以后扫的 T2 仍是 T2
    ("t2_Flair_axial: Processed_CaPTk", 9420, 140, 2500, "", "Flair"),
    ("AX T1 FLAIR", 2100, 12, 780, "", "T1"),
    ("AX T1 FLAIR+C", 2100, 12, 780, "有", "T1c"),
    ("Sag CUBE T2 FLAIR +C", 6300, 140, 1800, "有", "Flair"),
    ("T1W_3D_TFE 增强", 8, 4, None, "", "T1c"),
    ("T1 平扫", 500, 10, None, "有", "T1"),
    ("t2 fat suppressed", 4000, 90, None, "", "T2"),
    ("T1 posterior fossa", 500, 10, None, "", "T1"),
    ("", 9000, 120, 2500, "", "Flair"),
    ("", 500, 9, None, "", "T1"),
    ("", 500, 9, None, "有", "T1c"),
    ("", 5000, 100, None, "", "T2"),
    ("", 2500, 15, None, "", None),  # 质子像
    ("ep2d_diff_tra_ADC", 5000, 90, None, "", None),
    ("AX T2* GRE", 600, 20, None, "", None),
    ("SWI_Images", 28, 20, None, "", None),
    ("ep2d_perf 3cc", 2000, 45, None, "有", None),
    ("3D TOF MRA", 21, 3.4, None, "", None),
    ("3-plane loc", 10, 4, None, "", None),
])
def test_modal_is_guessed_from_name_and_parameters(name, tr, te, ti, contrast, expected):
    assert modal_of(Series(name=name, tr=tr, te=te, ti=ti, contrast=contrast, images=24)) == expected


def test_too_few_images_or_projections_are_not_used():
    assert modal_of(Series(name="t1_tra", images=5)) is None
    assert modal_of(Series(name="t1_tra", images=24, kind="DERIVED\\SECONDARY\\MIP")) is None


def test_folder_is_grouped_into_series(exam):
    series = read_folder(exam)
    assert sorted((one.modal or "", one.images) for one in series) == [("", 3), ("", 40), ("Flair", 12), ("T1", 12), ("T1c", 12), ("T2", 12)]
    chosen, others = choose(series)
    assert {modal: one.name for modal, one in chosen.items()} == {modal: tags["SeriesDescription"] for modal, tags in PARAMETERS.items()}
    assert others == {} and chosen["T1c"].axial
    assert chosen["T1c"].patient == {"patient_name": "ZHANG SAN", "patient_age": 52, "patient_gender": 1}


def test_chinese_without_declared_encoding(tmp_path):
    write_series(tmp_path, np.ones((12, 4, 4)), SeriesDescription="T1XXXX", PatientName="NAME", ContrastBolusAgent="GD")
    for file in tmp_path.iterdir():  # 不少国内设备这样写
        file.write_bytes(file.read_bytes().replace(b"T1XXXX", "T1平扫".encode("gbk")).replace(b"NAME", "张三".encode("gbk")))
    one = read_folder(tmp_path)[0]
    assert (one.name, one.modal, one.patient["patient_name"]) == ("T1平扫", "T1", "张三")


def test_copies_and_second_echo_are_kept_apart(tmp_path):
    uid = generate_uid()
    write_series(tmp_path / "a", np.ones((12, 4, 4)), uid=uid, SeriesDescription="pd+t2", RepetitionTime=4000, EchoTime=15)
    write_series(tmp_path / "b", np.ones((12, 4, 4)), uid=uid, SeriesDescription="pd+t2", RepetitionTime=4000, EchoTime=100)
    (tmp_path / "copy").mkdir()
    for file in (tmp_path / "a").iterdir():
        (tmp_path / "copy" / file.name).write_bytes(file.read_bytes())
    assert sorted((one.te, one.images) for one in read_folder(tmp_path)) == [(15, 12), (100, 12)]


def test_thinner_series_wins_and_the_rest_are_reported(exam):
    write_series(exam / "薄层", np.ones((60, 4, 4)), spacing=(1, 1, .9), **PARAMETERS["T1c"])
    series = read_folder(exam)
    chosen, others = choose(series)
    assert chosen["T1c"].thickness == .9 and list(others) == ["T1c"]
    other = others["T1c"][0]
    chosen, others = choose(series, {"T1c": other})
    assert chosen["T1c"] is series[other - 1] and others == {}


def test_bad_selections_are_explained(exam, tmp_path):
    series = read_folder(exam)
    t2 = next(i for i, one in enumerate(series, 1) if one.modal == "T2")
    with pytest.raises(InputError, match="没有序号 99"):
        choose(series, {"T1": 99})
    with pytest.raises(InputError, match="同一个序列"):
        choose(series, {"Flair": t2})
    with pytest.raises(InputError, match="没有认出 T1c"):
        choose([one for one in series if one.modal != "T1c"])
    series[t2 - 1].patient_id = "P2"
    with pytest.raises(InputError, match="不是同一位患者"):
        choose(series)
    (tmp_path / "空").mkdir()
    with pytest.raises(InputError, match="没有核磁共振"):
        read_folder(tmp_path / "空")


# ---------- 命令行 ----------

def saved_cases():
    with db.Session() as session:
        return [(row.patient_name, row.patient_age, row.patient_gender, row.is_handle) for row in session.query(db.Patient)
                if not row.patient_name.startswith(("旧病例", "待处理"))]


def test_import_adds_a_waiting_case(client, exam, monkeypatch, capsys):
    monkeypatch.setattr("builtins.input", lambda prompt: "y")
    number = import_dicom.run(import_dicom.parse([str(exam), "--name", "张三"]))
    assert saved_cases() == [("张三", 52, 1, 0)]
    with db.Session() as session:
        folder = get_settings().brainu_upload_dir / session.query(db.BrainFile).filter_by(patient_id=number).one().file_id
        assert session.query(db.Notice).filter_by(patient_id=number).one().is_handle == 0
    copied = {path.name: sorted(file.name for file in path.iterdir()) for path in (folder / "dicom").iterdir()}
    assert copied == {modal: [f"{i:05d}.dcm" for i in range(12)] for modal in PARAMETERS}
    assert "张三，男，52 岁" in capsys.readouterr().out


def test_list_and_refusal_import_nothing(client, exam, monkeypatch, capsys):
    assert import_dicom.run(import_dicom.parse([str(exam), "--list"])) is None
    assert "t1_tra_+C" in capsys.readouterr().out
    monkeypatch.setattr("builtins.input", lambda prompt: "")
    assert import_dicom.run(import_dicom.parse([str(exam)])) is None
    assert saved_cases() == [] and not get_settings().brainu_upload_dir.exists()


def test_yes_does_not_guess_between_similar_series(client, exam):
    write_series(exam / "薄层", np.ones((60, 4, 4)), spacing=(1, 1, .9), **PARAMETERS["T1c"])
    with pytest.raises(InputError, match="--t1c") as problem:
        import_dicom.run(import_dicom.parse([str(exam), "--yes"]))
    number = str(problem.value).rsplit(" ", 1)[-1]
    assert import_dicom.run(import_dicom.parse([str(exam), "--yes", "--t1c", number]))


def test_failed_import_leaves_no_files(client, exam, monkeypatch):
    def broken(*_):
        raise RuntimeError("数据库断开")

    monkeypatch.setattr(import_dicom.cases, "_register", broken)
    with pytest.raises(RuntimeError):
        import_dicom.run(import_dicom.parse([str(exam), "--yes"]))
    assert list(get_settings().brainu_upload_dir.iterdir()) == []


def test_command_explains_problems(client, tmp_path):
    with pytest.raises(SystemExit, match="没有导入：找不到文件夹"):
        import_dicom.main([str(tmp_path / "没有这个")])


# ---------- 页面上传 ----------

@pytest.fixture
def ready(client, monkeypatch):
    monkeypatch.setattr(preprocess, "check_installed", lambda: None)
    return client


def pack(exam, **changes):
    """和页面一样，每个序列合成一个文件"""
    contents = {modal: [file.read_bytes() for file in sorted((exam / "DICOM" / modal).iterdir())] for modal in PARAMETERS}
    contents.update(changes)
    return {"files": [("files", (modal, b"".join(parts))) for modal, parts in contents.items()],
            "data": {"layout": json.dumps({modal: list(map(len, parts)) for modal, parts in contents.items()}),
                     "patientInfo": json.dumps({"patientName": "李四"})}}


def test_page_asks_which_series_to_use(ready):
    body = [{"name": "t1_tra_+C", "images": 24, "thickness": 5}, {"name": "ep2d_diff", "images": 40}, {"name": "", "images": 24, "tr": 5000, "te": 100},
            {"name": "t1_mpr_sag_+C", "images": 176, "thickness": 1}]
    assert data(ready.post(URL + "/identify", json=body)) == {"chosen": {"T1c": 3, "T2": 2}, "others": {"T1c": [0]}}


def test_uploaded_series_are_unpacked(ready, exam, monkeypatch):
    folder = Path(data(ready.post(URL, **pack(exam))))
    for modal in PARAMETERS:
        original = [file.read_bytes() for file in sorted((exam / "DICOM" / modal).iterdir())]
        assert [file.read_bytes() for file in sorted((folder / "dicom" / modal).iterdir())] == original
    assert saved_cases() == [("李四", None, None, 0)]
    with db.Session() as session:
        number = session.query(db.BrainFile).filter_by(file_id=folder.name).one().patient_id
    assert data(ready.post(f"/api/tumor/segment/{number}"))["dicom"] is True


def test_bad_uploads_leave_nothing(ready, exam):
    def refused(match, request):
        message = error(ready.post(URL, **request))
        assert match in message, message
        assert saved_cases() == [] and not any(get_settings().brainu_upload_dir.glob("*"))

    short = pack(exam)
    short["files"][0] = ("files", ("Flair", b"half"))
    refused("没有上传完整", short)
    missing = pack(exam)
    missing["files"].pop()
    refused("没有上传完整", missing)
    refused("不是核磁共振", pack(exam, T2=[b"not dicom"] * 12))
    write_series(exam / "别人", np.ones((12, 4, 4)), **{**PARAMETERS["T2"], "PatientID": "P2"})
    refused("不是同一位患者", pack(exam, T2=[file.read_bytes() for file in (exam / "别人").iterdir()]))


def test_page_is_told_when_dicom_is_not_set_up(client, monkeypatch):
    monkeypatch.setattr(preprocess, "find_spec", lambda name: None)
    assert "requirements-dicom.txt" in error(client.post(URL + "/identify", json=[]))
