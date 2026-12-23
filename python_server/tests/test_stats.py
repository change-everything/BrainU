"""肿瘤的体积和每层面积"""
import json

import numpy as np
import pytest
import SimpleITK as sitk

from app import db, stats, storage
from data_loader.volumes import voxel_size
from src.utils import save_array_as_mha
from tests.conftest import BIG_ID
from tests.test_api import data, error, patients


def example():
    volume, labels = np.zeros((155, 240, 240), np.int16), np.zeros((155, 240, 240), np.uint8)
    volume[20:140, 30:200, 40:210] = 300
    labels[60:80, 100:130, 50:60] = 2
    labels[70:75, 110:120, 50:60], labels[75, 110:120, 50:60] = 4, 3
    labels[72, 115, 55] = 1
    return volume, labels


def test_measure_matches_slices():
    volume, labels = example()
    result = stats.measure(volume, labels, (1, 1, 1))
    assert result["volumes"] == {"edema": 5.4, "tumor": .599, "necrosis": .001}
    for view, count in {"se": 155, "seFont": 240, "seSide": 240}.items():
        plane = result["planes"][view]
        assert list(plane) == ["brain", "edema", "tumor", "necrosis"] and {len(areas) for areas in plane.values()} == {count}
        # 每层面积加起来等于体积
        assert all(sum(plane[name]) / 10 == pytest.approx(total, abs=1e-6) for name, total in result["volumes"].items())
    # 序号和切片一致：坏死只在轴位第 72、冠状位第 115、矢状位第 55 张
    assert [np.flatnonzero(result["planes"][view]["necrosis"]).tolist() for view in ("se", "seFont", "seSide")] == [[72], [115], [55]]
    brain = np.flatnonzero(result["planes"]["se"]["brain"])
    assert (brain[0], brain[-1]) == (20, 139)


def test_voxel_size_is_used(tmp_path):
    volume, labels = example()
    for modal in ("Flair", "T1", "T1c", "T2"):
        image = sitk.GetImageFromArray(volume)
        image.SetSpacing((.5, .8, 2))
        sitk.WriteImage(image, str(tmp_path / f"Case_{modal}.mha"))
    assert voxel_size(tmp_path) == (2, .8, .5)
    result = stats.measure(volume, labels, voxel_size(tmp_path))
    assert result["volumes"]["edema"] == pytest.approx(5.4 * .8)
    assert result["planes"]["se"]["necrosis"][72] == pytest.approx(.4 / 100)
    assert result["planes"]["seFont"]["necrosis"][115] == pytest.approx(1 / 100)
    assert result["planes"]["seSide"]["necrosis"][55] == pytest.approx(1.6 / 100, abs=.001)


@pytest.fixture
def case(client, tmp_path):
    slices, folder = tmp_path / "uploads/resultEnv/12", tmp_path / "case"
    slices.mkdir(parents=True)
    folder.mkdir()
    volume, labels = example()
    for modal in ("Flair", "T1", "T1c", "T2"):
        save_array_as_mha(volume, str(folder / f"Case_{modal}.mha"))
    save_array_as_mha(labels.astype(np.float32), str(folder / "result.mha"))  # 旧版的分割结果是浮点数
    with db.Session.begin() as session:
        session.add(db.BrainFile(id=1, file_id="case", upload_path=str(folder), patient_id=12))
    return slices, folder, patients(client, 1)["records"][0]["slices"] + "/stats"


def test_stats_are_measured_once(client, case, monkeypatch):
    slices, folder, url = case
    response = client.get(url)
    result = data(response)
    assert result["volumes"]["edema"] == 5.4 and response.headers["cache-control"] == "private, max-age=3600"
    assert [file.name for file in slices.iterdir()] == [stats.STATS_FILE] and json.loads((slices / stats.STATS_FILE).read_text()) == result
    monkeypatch.setattr(stats, "measure", None)
    assert data(client.get(url)) == result


def test_stats_without_disk_space(client, case, monkeypatch):
    slices, folder, url = case
    monkeypatch.setattr(storage.os, "replace", lambda *_: (_ for _ in ()).throw(OSError("full")))
    assert data(client.get(url))["volumes"]["edema"] == 5.4  # 存不下来也能显示
    assert not list(slices.iterdir())


def test_stats_explain_failures(client, case):
    slices, folder, url = case
    for path in ("12/13", "13/12", f"{BIG_ID}/x"):
        assert "没有这个病例的切片" in error(client.get(f"/api/tumor/segment/slices/{path}/stats"))
    (folder / "result.mha").unlink()
    assert "没有 result.mha" in error(client.get(url))
