"""病例文件夹：影像和分割结果放在一起，页面显示用的文件放在里面的 slices"""
import os
import shutil
import uuid
from pathlib import Path

import numpy as np

from app.config import get_settings

RESULT_FILE = "result.mha"  # 分割结果，和影像放在一起
DICOM_DIR = "dicom"  # 从 DICOM 导入的病例，原片放在这里，每种模态一个文件夹。预处理完成后删除
NATIVE_DIR = "native"  # 预处理留下的原片影像、变换和检查图。没有去颅骨，能看出面部，要按患者资料保管

# 分割标签的颜色，和页面一致：0 背景，1 坏死 紫，2 水肿 青，3 非强化肿瘤 红，4 强化肿瘤 红。内置的模型没有 3，非强化肿瘤算在 1 里
LABEL_COLORS = np.array([[0, 0, 0], [154, 116, 255], [31, 176, 194], [255, 77, 66], [255, 77, 66]], dtype=np.uint8)

SAVE_FAILED = "切片没有保存成功，请检查服务器影像目录的权限和剩余空间"


class StorageError(Exception):
    """文件存不下来，message 会显示给医生"""


def new_root(upload_path, version):
    """
    :param upload_path: 病例文件夹
    :param version: 每次分割都不同，地址随之改变，浏览器不会显示上一次的缓存
    :return: 切片文件夹，相对于影像保存目录。保存目录整体搬走后，数据库里的记录仍然有效
    """
    return f"{Path(upload_path).name}/slices/{version}"


def folder_of(root):
    return get_settings().brainu_upload_dir / root


def create_folder(folder):
    """推理前先建好文件夹，避免算完才发现不能写入"""
    try:
        Path(folder).mkdir(parents=True, exist_ok=True)
    except OSError as error:
        raise StorageError(SAVE_FAILED) from error


def save_whole(file, content, reason):
    """
    写完整了才换成正式的名字，中途失败不会留下半个文件
    :param reason: 存不下来时显示给医生的说明
    """
    unfinished = file.with_name(f"{uuid.uuid4().hex}.part")
    try:
        file.parent.mkdir(parents=True, exist_ok=True)  # 从 MinIO 升级的旧病例还没有这个文件夹
        unfinished.write_bytes(content)
        os.replace(unfinished, file)
    except OSError as error:
        unfinished.unlink(missing_ok=True)
        raise StorageError(reason) from error


def discard(root):
    """删掉没有用上的切片"""
    shutil.rmtree(folder_of(root), ignore_errors=True)


def discard_older(root):
    """删掉同一个病例以前生成的切片"""
    current = folder_of(root)
    for folder in current.parent.glob("*"):
        if folder != current:
            shutil.rmtree(folder, ignore_errors=True)
