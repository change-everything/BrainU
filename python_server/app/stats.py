"""肿瘤的体积和各层的面积：从分割结果数出来，存成 JSON，和切片放在一起"""
import json
import os
import uuid
from threading import Lock

import numpy as np

from app import storage
from data_loader.volumes import load_result, voxel_size

STATS_FILE = "stats.json"

# 区域名称和包含的标签，与 surfaces.py 一致
REGIONS = {"edema": (2,), "tumor": (3, 4), "necrosis": (1,)}

# 方向和它垂直的数组轴
AXES = {"se": 0, "seFont": 1, "seSide": 2}

_counting = Lock()


def measure(volume, labels, voxel):
    """
    :param volume: 155 * 240 * 240 Flair 影像
    :param labels: 155 * 240 * 240 分割结果，取值 0-4
    :param voxel: 一个体素在 z、y、x 方向的大小，单位毫米
    :return: volumes 是各区域的体积，单位毫升；planes 是三个方向上每一层的面积，单位平方厘米，序号与切片一致。
             brain 是影像里亮于平均值的部分，只用来看脑从哪一层开始、到哪一层结束，不是脑的准确面积
    """
    masks = {name: np.isin(labels, values) for name, values in REGIONS.items()}
    planes = {}
    for view, axis in AXES.items():
        others = tuple(i for i in range(3) if i != axis)
        pixel = voxel[others[0]] * voxel[others[1]] / 100
        planes[view] = {name: [round(float(n) * pixel, 3) for n in mask.sum(others)]
                        for name, mask in {"brain": volume > volume.mean(), **masks}.items()}
    return {"volumes": {name: round(float(mask.sum()) * float(np.prod(voxel)) / 1000, 3) for name, mask in masks.items()}, "planes": planes}


def find_or_measure(root, upload_path):
    """
    第一次查看时计算，之后直接读取，所以以前分割的病例也有。重新分割会换新的切片文件夹，旧结果随之删除
    :param root: 切片文件夹，相对于影像保存目录
    :param upload_path: 病例文件夹
    """
    file = storage.folder_of(root) / STATS_FILE
    if file.is_file():
        return json.loads(file.read_bytes())
    with _counting:  # 列表会同时要好几个病例，一次只读一个，避免占用太多内存
        if file.is_file():
            return json.loads(file.read_bytes())
        result = measure(*load_result(upload_path, storage.RESULT_FILE), voxel_size(upload_path))
        unfinished = file.with_name(f"{uuid.uuid4().hex}.part")
        try:
            unfinished.write_text(json.dumps(result, separators=(",", ":")))
            os.replace(unfinished, file)  # 写完整了才换成正式的名字
        except OSError:
            unfinished.unlink(missing_ok=True)  # 存不下来也能显示，只是下次要重新计算
        return result
