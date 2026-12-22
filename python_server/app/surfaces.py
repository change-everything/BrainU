"""3D 模型：从 Flair 影像和分割结果提取脑和肿瘤的表面，存成 GLB，和切片放在一起"""
import json
import os
import struct
import uuid
from threading import Lock

import numpy as np
import SimpleITK as sitk

from app import storage
from data_loader.volumes import InputError, load_result

SURFACE_FILE = "surfaces.glb"

# 名称、颜色、不透明度、包含的标签。颜色与切片一致
REGIONS = (
    ("necrosis", storage.LABEL_COLORS[1], 1, (1,)),
    ("tumor", storage.LABEL_COLORS[4], .35, (3, 4)),
    ("edema", storage.LABEL_COLORS[2], .2, (2,)),
)
BRAIN_COLOR = (205, 211, 217)

# 每次平滑先收一步再放一步（Taubin 平滑）。只收不放会让小病灶明显变小
SMOOTHING = (.5, -.53) * 15

_building = Lock()


def surface(mask, reach=.5):
    """
    提取表面（surface nets）。跨过边界的每个 2 * 2 * 2 小格里放一个顶点，再参照相邻顶点移动来去掉锯齿。
    :param mask: 155 * 240 * 240，bool
    :param reach: 顶点在每个方向最多移动多少个体素。0.5 表示不离开自己的小格，只有一个体素的病灶也会保留
    :return: 顶点 n * 3，单位毫米；三角形 m * 3，从外面看是逆时针
    """
    found = [np.flatnonzero(mask.any(axis=others)) for others in ((1, 2), (0, 2), (0, 1))]
    if not found[0].size:
        return np.zeros((0, 3), np.float32), np.zeros((0, 3), np.uint32)
    # 只处理有内容的范围，外面补一圈空的，保证表面封闭
    solid = np.pad(mask[tuple(slice(index[0], index[-1] + 1) for index in found)], 1)
    origin = np.array([index[0] - 1 for index in found])

    corners = np.zeros([size - 1 for size in solid.shape], np.uint8)
    for z in (0, 1):
        for y in (0, 1):
            for x in (0, 1):
                corners += solid[z:z + corners.shape[0], y:y + corners.shape[1], x:x + corners.shape[2]]
    crossed = (corners > 0) & (corners < 8)
    cells = np.argwhere(crossed)
    number = np.zeros(crossed.shape, np.int64)
    number[crossed] = np.arange(len(cells))

    # 相邻两个体素一里一外时，它们之间有一个面，四角是周围的四个小格
    quads = []
    for axis in range(3):
        u, v = np.eye(3, dtype=np.int64)[[(axis + 1) % 3, (axis + 2) % 3]]
        here, there = np.delete(solid, -1, axis), np.delete(solid, 0, axis)
        for inner, order in ((here & ~there, (0, 1, 2, 3)), (there & ~here, (3, 2, 1, 0))):
            at = np.argwhere(inner)
            around = [number[tuple((at - offset).T)] for offset in (u + v, v, 0 * u, u)]
            quads.append(np.stack([around[i] for i in order], axis=1))
    quads = np.concatenate(quads)

    shift = np.zeros((len(cells), 3))  # 离小格中心的距离
    corner = quads.ravel()
    before, after = np.roll(quads, 1, axis=1).ravel(), np.roll(quads, -1, axis=1).ravel()
    neighbours = 2 * np.bincount(corner, minlength=len(cells))
    for step in SMOOTHING:
        points = cells + shift
        for axis in range(3):
            values = points[:, axis]
            middle = np.bincount(corner, values[before] + values[after], len(cells)) / neighbours
            shift[:, axis] = np.clip(shift[:, axis] + step * (middle - values), -reach, reach)

    z, y, x = (cells + shift + .5 + origin).T
    depth, height, width = mask.shape
    # x 向左、y 向上、z 向前，与前端 geometry.js 一致。三个方向必须成右手系，否则左右会颠倒
    vertices = np.stack([x - (width - 1) / 2, z - (depth - 1) / 2, (height - 1) / 2 - y], axis=1).astype(np.float32)
    # 从数组的 z、y、x 换到这个坐标系相当于照一次镜子，顶点顺序要反过来
    return vertices, np.concatenate([quads[:, [0, 2, 1]], quads[:, [0, 3, 2]]]).astype(np.uint32)


def brain_mask(volume, labels):
    """
    脑的范围：用大津法把 Flair 影像分成亮、暗两部分，取亮的部分里最大的一块。脑脊液在 Flair 上是暗的，所以能看出脑沟。
    影像没有去掉颅骨时，得到的是头部的外形
    """
    image = sitk.GetImageFromArray(volume.astype(np.float32))
    bright = sitk.OtsuThreshold(sitk.SmoothingRecursiveGaussian(image, .6), 0, 1)
    whole = bright | sitk.GetImageFromArray((labels > 0).astype(np.uint8))  # 坏死区域可能是暗的，也属于脑
    largest = sitk.RelabelComponent(sitk.ConnectedComponent(whole)) == 1
    return sitk.GetArrayFromImage(sitk.BinaryFillhole(largest)).astype(bool)


def to_glb(parts):
    """
    :param parts: [(名称, 颜色, 不透明度, 顶点, 三角形)]
    :return: glTF 2.0 二进制文件。顶点单位是毫米，节点上的缩放把它换成 glTF 规定的米
    """
    buffers, views, accessors, materials, meshes, nodes = [], [], [], [], [], []

    def add(array, target, **accessor):
        views.append({"buffer": 0, "byteOffset": sum(map(len, buffers)), "byteLength": array.nbytes, "target": target})
        accessors.append({"bufferView": len(views) - 1, **accessor})
        buffers.append(array.tobytes())
        return len(accessors) - 1

    for name, color, opacity, vertices, triangles in parts:
        srgb = np.asarray(color) / 255
        linear = np.where(srgb <= .04045, srgb / 12.92, ((srgb + .055) / 1.055) ** 2.4)
        materials.append({"name": name, "alphaMode": "OPAQUE" if opacity == 1 else "BLEND", "pbrMetallicRoughness": {
            "baseColorFactor": [*linear.round(4).tolist(), opacity], "metallicFactor": 0, "roughnessFactor": .8}})
        position = add(vertices, 34962, componentType=5126, count=len(vertices), type="VEC3",
                       min=vertices.min(0).tolist(), max=vertices.max(0).tolist())
        indices = add(triangles, 34963, componentType=5125, count=triangles.size, type="SCALAR")
        meshes.append({"name": name, "primitives": [{"attributes": {"POSITION": position}, "indices": indices, "material": len(materials) - 1}]})
        nodes.append({"name": name, "mesh": len(meshes) - 1, "scale": [.001] * 3})

    body = b"".join(buffers)  # 顶点和序号都是 4 字节一个，天然对齐
    header = json.dumps({"asset": {"version": "2.0", "generator": "BrainU"}, "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}],
                         "nodes": nodes, "meshes": meshes, "materials": materials, "accessors": accessors, "bufferViews": views,
                         "buffers": [{"byteLength": len(body)}]}, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    chunks = struct.pack("<II", len(header), 0x4E4F534A) + header + struct.pack("<II", len(body), 0x004E4942) + body
    return struct.pack("<III", 0x46546C67, 2, 12 + len(chunks)) + chunks


def build(volume, labels):
    """
    :param volume: 155 * 240 * 240 Flair 影像
    :param labels: 155 * 240 * 240 分割结果，取值 0-4
    :return: GLB 文件内容，没有出现的肿瘤区域不包含在内
    """
    if volume.max() <= volume.min():
        raise InputError("Flair 影像是空白的，提取不出脑的表面")
    parts = [(name, color, opacity, *surface(np.isin(labels, values))) for name, color, opacity, values in REGIONS]
    # 脑只用来看外形，多移动一些，层与层之间的台阶更不明显
    parts.append(("brain", BRAIN_COLOR, .15, *surface(brain_mask(volume, labels), 1)))
    return to_glb([part for part in parts if len(part[-1])])


def find_or_build(root, upload_path):
    """
    第一次查看时生成，之后直接读取，所以以前分割的病例也能看。重新分割会换新的切片文件夹，旧模型随之删除
    :param root: 切片文件夹，相对于影像保存目录
    :param upload_path: 病例文件夹
    :return: GLB 文件的路径
    """
    file = storage.folder_of(root) / SURFACE_FILE
    if file.is_file():
        return file
    with _building:  # 生成时约占几百 MB 内存，一次只生成一个
        if not file.is_file():
            content = build(*load_result(upload_path, storage.RESULT_FILE))
            unfinished = file.with_name(f"{uuid.uuid4().hex}.part")
            try:
                unfinished.write_bytes(content)
                os.replace(unfinished, file)  # 写完整了才换成正式的名字
            except OSError as error:
                unfinished.unlink(missing_ok=True)
                raise storage.StorageError("3D 模型没有保存成功，请检查服务器影像目录的权限和剩余空间") from error
    return file
