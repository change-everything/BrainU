"""切片用的影像：整个 Flair 影像和分割结果压缩成一个文件交给前端，由浏览器切出三个方向的每一层"""
import gzip
from threading import Lock

import numpy as np

from app import storage
from data_loader.volumes import load_result

SCAN_FILE = "scan.gz"
THUMBNAIL_FILE = "thumbnail.gz"  # 只有肿瘤最大的一层，给病例列表用

_building = Lock()


def to_gray(volume):
    """整个影像用同一个标准，翻层时不会忽明忽暗。用 99.9% 处当最亮，个别特别亮的点不会让其他地方变暗"""
    tissue = volume[volume > volume.mean()]
    peak = np.percentile(tissue, 99.9) if tissue.size else volume.max()
    if peak <= 0:
        return np.zeros(volume.shape, np.uint8)
    return np.clip(volume / peak * 255, 0, 255).astype(np.uint8)


def widest_layer(volume, labels):
    """肿瘤最大的轴位层，没有肿瘤时是脑的中间一层"""
    areas = (labels > 0).sum((1, 2))
    if areas.any():
        return int(areas.argmax())
    brain = (volume > volume.mean()).sum((1, 2))
    layers = np.flatnonzero(brain > brain.max() * .02)
    return int(layers[0] + layers[-1] + 1) // 2 if layers.size else len(volume) // 2


def save(folder, volume, labels):
    """
    存下整个影像和列表里的一层。两个文件的格式相同：先是每个体素 1 字节的灰度，接着每个体素 1 字节的标签，依次按 z、y、x 排列
    :param volume: 155 * 240 * 240 Flair 影像
    :param labels: 155 * 240 * 240 分割结果，取值 0-4
    """
    gray, layer = to_gray(volume), widest_layer(volume, labels)
    for name, part in ((THUMBNAIL_FILE, slice(layer, layer + 1)), (SCAN_FILE, slice(None))):
        content = gzip.compress(gray[part].tobytes() + labels[part].astype(np.uint8).tobytes(), 6)
        storage.save_whole(folder / name, content, storage.SAVE_FAILED)


def find_or_build(root, upload_path, name):
    """
    分割时已经生成。以前分割的病例没有，第一次查看时从影像和 result.mha 生成
    :param root: 切片文件夹，相对于影像保存目录
    :param upload_path: 病例文件夹
    :param name: SCAN_FILE 或 THUMBNAIL_FILE
    :return: gzip 压缩过的文件的路径
    """
    file = storage.folder_of(root) / name
    if not file.is_file():
        with _building:  # 列表会同时要好几个病例，一次只读一个，避免占用太多内存
            if not file.is_file():
                save(file.parent, *load_result(upload_path, storage.RESULT_FILE))
    return file
