"""3D 模型：表面的形状、位置和左右方向，以及读取接口"""
import json
import struct

import numpy as np
import pytest

from app import db, storage, surfaces
from src.utils import save_array_as_mha
from tests.conftest import BIG_ID
from tests.test_api import error, patients


def ball(center, radius):
    z, y, x = np.ogrid[:155, :240, :240]
    return (z - center[0]) ** 2 + (y - center[1]) ** 2 + (x - center[2]) ** 2 <= radius ** 2


def enclosed(vertices, triangles):
    """表面围住的体积，三角形朝外时为正"""
    a, b, c = (vertices[triangles[:, i]].astype(float) for i in range(3))
    return (a * np.cross(b, c)).sum() / 6


def read_glb(content):
    """:return: {名称: (顶点, 三角形)}"""
    magic, version, length, header_length, kind = struct.unpack_from("<IIIII", content)
    assert (magic, version, length, kind) == (0x46546C67, 2, len(content), 0x4E4F534A) and header_length % 4 == 0
    header, body = json.loads(content[20:20 + header_length]), content[28 + header_length:]
    assert len(body) == header["buffers"][0]["byteLength"]

    def array(index, dtype):
        accessor = header["accessors"][index]
        view = header["bufferViews"][accessor["bufferView"]]
        return np.frombuffer(body, dtype, accessor["count"] * (3 if accessor["type"] == "VEC3" else 1), view["byteOffset"]).reshape(-1, 3)

    parts = {}
    for node in header["nodes"]:
        primitive = header["meshes"][node["mesh"]]["primitives"][0]
        parts[node["name"]] = array(primitive["attributes"]["POSITION"], "<f4"), array(primitive["indices"], "<u4")
    return parts


def test_surface_is_closed_and_accurate():
    mask = ball((70, 100, 150), 20)
    mask[70, 100, 150] = False  # 里面的空洞也有自己的表面
    mask[0, 0, 0] = mask[154, 239, 239] = True  # 贴着边缘的单个体素
    vertices, triangles = surfaces.surface(mask)
    edges = np.concatenate([triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]]).astype(np.int64)
    forward, backward = (np.sort(edges[:, i] * len(vertices) + edges[:, 1 - i]) for i in (0, 1))
    assert (forward == backward).all()  # 每条边两侧各有一个三角形，方向一致
    assert enclosed(vertices, triangles) == pytest.approx(mask.sum(), rel=.03)
    near = [np.abs(vertices - corner).max(1) < 1.01 for corner in ((-119.5, -77, 119.5), (119.5, 77, -119.5))]
    assert [part.sum() for part in near] == [8, 8]
    distance = np.linalg.norm(vertices - (150 - 119.5, 70 - 77, 119.5 - 100), axis=1)
    assert np.abs(distance[(distance > 5) & (distance < 50)] - 20.3).max() < 1


def test_axes_are_not_mirrored():
    """x 向左、y 向上、z 向前。左 × 上 = 前，成右手系，立体画面才不会左右颠倒"""
    centers = {name: surfaces.surface(ball(at, 5))[0].mean(0).round(1).tolist()
               for name, at in {"left": (77, 119.5, 200), "up": (140, 119.5, 119.5), "front": (77, 20, 119.5)}.items()}
    assert centers == {"left": [80.5, 0, 0], "up": [0, 63, 0], "front": [0, 0, 99.5]}
    assert np.cross(centers["left"], centers["up"])[2] > 0


def test_build():
    labels = np.zeros((155, 240, 240), np.uint8)
    labels[ball((80, 100, 150), 15)], labels[ball((80, 100, 150), 6)] = 2, 1
    volume = 300 * ball((77, 120, 120), 60).astype(np.int16)
    volume[labels == 1] = 1  # 坏死区域是暗的，仍然算在脑里
    volume[5, 5, 5] = 300  # 脑外的亮点不算
    parts = read_glb(surfaces.build(volume, labels))
    assert list(parts) == ["necrosis", "edema", "brain"]  # 没有出现的区域不列出
    for name, expected in (("necrosis", labels == 1), ("edema", labels == 2), ("brain", ball((77, 120, 120), 60))):
        assert enclosed(*parts[name]) == pytest.approx(expected.sum(), rel=.05), name


@pytest.fixture
def case(client, tmp_path):
    """一个已分割的病例：(切片文件夹, 病例文件夹, 接口地址)"""
    slices, folder = tmp_path / "uploads/resultEnv/12", tmp_path / "case"
    slices.mkdir(parents=True)
    folder.mkdir()
    brain, labels = ball((77, 120, 120), 40), 3 * ball((80, 110, 130), 5).astype(np.float32)  # 旧版的分割结果是浮点数
    for modal in ("Flair", "T1", "T1c", "T2"):
        save_array_as_mha(300 * brain.astype(np.int16), str(folder / f"Case_{modal}.mha"))
    save_array_as_mha(labels, str(folder / "result.mha"))
    with db.Session.begin() as session:
        session.add(db.BrainFile(id=1, file_id="case", upload_path=str(folder), patient_id=12))
    return slices, folder, patients(client, 1)["records"][0]["slices"] + "/surfaces"


def test_surfaces_are_built_once(client, case, monkeypatch):
    slices, folder, url = case
    response = client.get(url)
    assert response.headers["content-type"] == "model/gltf-binary" and list(read_glb(response.content)) == ["tumor", "brain"]
    assert [file.name for file in slices.iterdir()] == [surfaces.SURFACE_FILE]
    monkeypatch.setattr(surfaces, "build", None)
    assert client.get(url).content == response.content


def test_surfaces_explain_failures(client, case, monkeypatch):
    slices, folder, url = case
    for path in ("12/13", "13/12", f"{BIG_ID}/x"):
        assert "没有这个病例的切片" in error(client.get(f"/api/tumor/segment/slices/{path}/surfaces"))
    save_array_as_mha(np.full((155, 240, 240), 9, np.uint8), str(folder / "result.mha"))
    assert "0 到 4 以外的标签" in error(client.get(url))
    (folder / "result.mha").unlink()
    assert "没有 result.mha" in error(client.get(url))
    with pytest.raises(surfaces.InputError, match="空白"):
        surfaces.build(np.zeros((155, 240, 240)), np.zeros((155, 240, 240), np.uint8))
    with db.Session.begin() as session:  # 切片还在，但没有影像文件的记录
        session.query(db.BrainFile).delete()
    assert "找不到影像文件夹" in error(client.get(url))

    monkeypatch.setattr(surfaces, "load_result", lambda *_: ())
    monkeypatch.setattr(surfaces, "build", lambda: b"glb")
    monkeypatch.setattr(storage.os, "replace", lambda *_: (_ for _ in ()).throw(OSError("full")))
    assert "没有保存成功" in error(client.get(url))
    assert not list(slices.iterdir())  # 不留下写了一半的文件
