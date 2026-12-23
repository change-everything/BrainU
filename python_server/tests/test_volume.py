"""3D 影像：裁剪的范围、各区域的位置，以及读取接口"""
import gzip

import numpy as np
import pytest

from app import db, storage, volume
from src.utils import save_array_as_mha
from tests.test_api import error
from tests.test_surfaces import ball, case  # noqa: F401  case 是 fixture


def read(content):
    """:return: 影像、坏死、肿瘤、水肿、脑，都放回 155 * 240 * 240 的原位，0 到 255"""
    x, y, z, left, front, bottom = np.frombuffer(content, "<i2", 6)
    count = int(x) * int(y) * int(z)
    assert len(content) == 12 + 5 * count
    image = np.frombuffer(content, np.uint8, count, 12).reshape(z, y, x, 1)
    fields = np.frombuffer(content, np.uint8, 4 * count, 12 + count).reshape(z, y, x, 4)
    whole = np.zeros((165, 250, 250, 5), np.uint8)  # 四周多留 5 层，裁剪的范围可以超出原来的影像
    whole[bottom + 5:bottom + 5 + z, front + 5:front + 5 + y, left + 5:left + 5 + x] = np.concatenate([image, fields], axis=-1)
    assert not whole[[0, -1]].any() and not whole[:, [0, -1]].any() and not whole[:, :, [0, -1]].any()
    return np.moveaxis(whole[5:-5, 5:-5, 5:-5], -1, 0)


def test_build_keeps_places():
    brain = ball((70, 110, 130), 50)
    labels = np.zeros((155, 240, 240), np.uint8)
    labels[ball((80, 100, 150), 12)], labels[ball((80, 100, 150), 8)], labels[ball((80, 100, 150), 4)] = 2, 4, 1
    labels[60, 120, 100] = 3  # 只有一个体素的病灶也要能看到
    scan = 400 * brain.astype(np.int16)
    scan[ball((70, 110, 120), 8)] = 20  # 脑室是暗的
    scan[labels == 1] = 5  # 坏死区域是暗的，仍然算在脑里
    scan[5:8, 5:8, 5:8] = 400  # 脑外的亮点不算
    image, necrosis, tumor, edema, shape = read(volume.build(scan, labels))
    for field, expected in ((necrosis, labels == 1), (tumor, np.isin(labels, (3, 4))), (edema, labels == 2),
                            (shape, brain & ~ball((70, 110, 120), 8))):
        assert (field > 127).sum() == pytest.approx(expected.sum(), rel=.04)
        assert (expected[field > 127]).mean() > .97
    assert tumor[60, 120, 100] > 127
    assert image[70, 110, 160] == round(255 / 1.6) and image[70, 110, 120] == round(20 / 400 * 255 / 1.6)
    assert shape[6, 6, 6] == 0


def test_brain_touching_the_edge_stays_closed():
    scan = np.zeros((155, 240, 240), np.int16)
    scan[:60, 100:140, 100:140] = 300  # 最下面一层就有脑
    shape = read(volume.build(scan, np.zeros(scan.shape, np.uint8)))[4]
    assert shape[0, 120, 120] > 127


def test_volume_is_built_once(client, case, monkeypatch):  # noqa: F811
    slices, folder, url = case
    save_array_as_mha(500 * ball((60, 120, 120), 30).astype(np.int16), str(folder / "Case_T1c.mha"))
    url = url.replace("surfaces", "volume")
    response = client.get(url + "/T1c")
    assert response.headers["content-encoding"] == "gzip" and response.headers["content-type"] == "application/octet-stream"
    whole = read(response.content)
    assert whole[0][60, 120, 145] > 100 and whole[0][60, 120, 155] == 0  # 读的是 T1c，不是 Flair
    assert read(client.get(url + "/Flair").content)[0][60, 120, 155] > 100
    assert sorted(file.name for file in slices.iterdir()) == ["volume-Flair.gz", "volume-T1c.gz"]
    assert gzip.decompress((slices / "volume-T1c.gz").read_bytes()) == response.content
    monkeypatch.setattr(volume, "build", None)
    assert client.get(url + "/T1c").content == response.content


def test_volume_explains_failures(client, case, monkeypatch):  # noqa: F811
    slices, folder, url = case
    url = url.replace("surfaces", "volume")
    assert "modal" in error(client.get(url + "/OT"))
    assert "没有这个病例的切片" in error(client.get("/api/tumor/segment/slices/12/13/volume/T1c"))
    (folder / "Case_T1c.mha").write_bytes(b"broken")
    assert "T1c 文件读不出来" in error(client.get(url + "/T1c"))
    with pytest.raises(volume.InputError, match="空白"):
        volume.build(np.zeros((155, 240, 240)), np.zeros((155, 240, 240), np.uint8))
    monkeypatch.setattr(storage.os, "replace", lambda *_: (_ for _ in ()).throw(OSError("full")))
    assert "没有保存成功" in error(client.get(url + "/T2"))
    assert not list(slices.iterdir())  # 不留下写了一半的文件
    with db.Session.begin() as session:
        session.query(db.BrainFile).delete()
    assert "找不到影像文件夹" in error(client.get(url + "/T2"))
