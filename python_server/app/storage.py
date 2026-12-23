"""切片图片：把影像和分割结果切成三个方向的 PNG，和影像存在同一个病例文件夹里"""
import shutil
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

from app.config import get_settings

RESULT_FILE = "result.mha"  # 分割结果，和影像放在一起

# 每个方向的切片数：轴位、冠状位、矢状位
SLICE_COUNTS = {"se": 155, "seFont": 240, "seSide": 240}

# 叠加了分割结果的切片和原始切片各在哪个子文件夹
LAYERS = {"result": "", "original": "original"}

# 分割标签的颜色：0 背景，1 坏死 红，2 水肿 绿，3 非增强肿瘤 黄，4 增强肿瘤 黄。MONAI 的模型没有 3，非增强肿瘤算在 1 里
LABEL_COLORS = np.array([[0, 0, 0], [255, 69, 0], [127, 255, 0], [240, 230, 140], [240, 230, 140]], dtype=np.uint8)

# 冠状位和矢状位上下补零，把 155 层补成 240 行
PADDING = ((42, 43), (0, 0), (0, 0))

SAVE_FAILED = "切片没有保存成功，请检查服务器影像目录的权限和剩余空间"


class StorageError(Exception):
    """切片存不下来，message 会显示给医生"""


def new_root(upload_path, version):
    """
    :param upload_path: 病例文件夹
    :param version: 每次生成都不同，图片地址随之改变，浏览器不会显示上一次的缓存
    :return: 切片文件夹，相对于影像保存目录。保存目录整体搬走后，数据库里的记录仍然有效
    """
    return f"{Path(upload_path).name}/slices/{version}"


def folder_of(root):
    return get_settings().brainu_upload_dir / root


def slice_file(root, layer, view, index):
    return folder_of(root) / LAYERS[layer] / view / f"image_{index}.png"


def is_complete(root):
    return all(slice_file(root, layer, view, index).is_file()
               for layer in LAYERS for view, count in SLICE_COUNTS.items() for index in range(count))


def discard(root):
    """删掉没有用上的切片"""
    shutil.rmtree(folder_of(root), ignore_errors=True)


def discard_older(root):
    """删掉同一个病例以前生成的切片"""
    current = folder_of(root)
    for folder in current.parent.glob("*"):
        if folder != current:
            shutil.rmtree(folder, ignore_errors=True)


def to_gray(plane):
    peak = plane.max()
    if peak <= 0:
        return np.zeros(plane.shape, dtype=np.uint8)
    return np.clip(plane / peak * 255, 0, 255).astype(np.uint8)


def to_png(pixels):
    stream = BytesIO()
    Image.fromarray(pixels).save(stream, format="PNG")
    return stream.getvalue()


def render_slices(volume, labels):
    """
    逐张生成切片
    :param volume: 155 * 240 * 240 影像
    :param labels: 155 * 240 * 240 分割结果，取值 0-4
    :return: (相对路径, PNG 内容)
    """
    tall_volume, tall_labels = np.pad(volume, PADDING), np.pad(labels, PADDING)
    views = (
        ("se", volume, labels, 0),  # 轴位
        ("seFont", tall_volume, tall_labels, 1),  # 冠状位
        ("seSide", tall_volume, tall_labels, 2),  # 矢状位
    )
    for name, images, masks, axis in views:
        for i in range(images.shape[axis]):
            gray, mask = to_gray(np.take(images, i, axis)), np.take(masks, i, axis)
            if axis > 0:  # 头顶朝上
                gray, mask = gray[::-1], mask[::-1]
            color = np.stack([gray] * 3, axis=-1)
            color[mask > 0] = LABEL_COLORS[mask[mask > 0]]
            yield f"original/{name}/image_{i}.png", to_png(gray)
            yield f"{name}/image_{i}.png", to_png(color)


def create_folders(target):
    """推理前先建好文件夹，避免算完才发现不能写入"""
    try:
        for layer in LAYERS.values():
            for view in SLICE_COUNTS:
                (Path(target) / layer / view).mkdir(parents=True, exist_ok=True)
    except OSError as error:
        raise StorageError(SAVE_FAILED) from error


def save_slices(target, volume, labels, on_progress):
    """
    :param target: 用 create_folders 建好的文件夹
    :param on_progress: 每保存一张调用一次，参数是已完成的张数和总张数
    """
    total = len(LAYERS) * sum(SLICE_COUNTS.values())
    for done, (name, content) in enumerate(render_slices(volume, labels), 1):
        try:
            (Path(target) / name).write_bytes(content)
        except OSError as error:
            raise StorageError(SAVE_FAILED) from error
        on_progress(done, total)
