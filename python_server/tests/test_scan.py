"""切片用的影像：每个体素的位置、亮度，列表里显示哪一层，以及旧病例第一次查看时的转换"""
import gzip

import numpy as np
import pytest

from app import db, scan, storage
from tests.test_api import error
from tests.test_stats import case, example  # noqa: F401  case 是 fixture


def read(content):
    """:return: 灰度、标签"""
    return np.frombuffer(content, np.uint8).reshape(2, -1, 240, 240)


def test_voxels_keep_places():
    volume, labels = example()
    volume[100, 95, 150] = 32000  # 一个特别亮的点不影响其他地方
    gray = scan.to_gray(volume)
    assert gray[100, 95, 150] == gray[50, 100, 100] == 255 and gray[0, 0, 0] == 0
    volume[30:60] = 150
    assert scan.to_gray(volume)[50, 100, 100] == 127  # 各层用同一个标准，暗的层不会被调亮
    assert not scan.to_gray(np.zeros_like(volume)).any()


def test_thumbnail_shows_the_widest_layer():
    volume, labels = example()
    labels[66, 100:131, 50:60] = 2
    assert scan.widest_layer(volume, labels) == 66
    assert scan.widest_layer(volume, np.zeros_like(labels)) == 80  # 没有肿瘤时是脑的中间
    assert scan.widest_layer(np.zeros_like(volume), np.zeros_like(labels)) == 77


def test_old_case_is_converted_once(client, case, monkeypatch):  # noqa: F811
    slices, folder, url = case
    slices.rmdir()  # 从 MinIO 升级的病例没有这个文件夹
    url = url.replace("stats", "")
    volume, labels = example()
    small = client.get(url + "thumbnail")
    assert small.headers["content-encoding"] == "gzip" and small.headers["cache-control"] == "private, max-age=3600"
    gray, marks = read(small.content)
    layer = scan.widest_layer(volume, labels)
    assert (marks[0] == labels[layer]).all() and gray.shape == (1, 240, 240)
    monkeypatch.setattr(scan, "load_result", None)
    whole = client.get(url + "scan").content
    gray, marks = read(whole)
    assert (marks == labels).all() and (gray == scan.to_gray(volume)).all()
    assert sorted(file.name for file in slices.iterdir()) == [scan.SCAN_FILE, scan.THUMBNAIL_FILE]
    assert gzip.decompress((slices / scan.SCAN_FILE).read_bytes()) == whole


@pytest.mark.parametrize("name", ["scan", "thumbnail"])
def test_scan_explains_failures(client, case, monkeypatch, name):  # noqa: F811
    slices, folder, url = case
    url = url.replace("stats", name)
    monkeypatch.setattr(storage.os, "replace", lambda *_: (_ for _ in ()).throw(OSError("full")))
    assert "没有保存成功" in error(client.get(url))
    assert not list(slices.iterdir())  # 不留下写了一半的文件
    (folder / "result.mha").unlink()
    assert "没有 result.mha" in error(client.get(url))
    with db.Session.begin() as session:
        session.query(db.BrainFile).delete()
    assert "找不到影像文件夹" in error(client.get(url))
