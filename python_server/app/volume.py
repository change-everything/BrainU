"""3D 影像：把一种影像和分割结果裁掉空白，交给前端直接画出立体的脑。压缩后和切片放在一起"""
import gzip
from threading import Lock

import numpy as np
import SimpleITK as sitk

from app import storage
from data_loader.volumes import InputError, load_result

# 依次是坏死、肿瘤、水肿包含的标签，与 surfaces.py 一致
REGIONS = ((1,), (3, 4), (2,))
SMOOTHING = .7  # 体素
MARGIN = 3  # 四周留几层空的，平滑以后边缘仍然完整

_building = Lock()


def smooth(field):
    return sitk.GetArrayFromImage(sitk.DiscreteGaussian(sitk.GetImageFromArray(field.astype(np.float32)), SMOOTHING ** 2))


def brain_shape(volume, labels, typical):
    """
    :param typical: 脑组织的典型亮度。比它暗得多的是背景和脑脊液，所以能看出脑沟和脑室
    :return: 每个体素属于脑的程度，0 到 1，表面在 0.5 处
    """
    shape = np.clip(volume / typical * 2 - .5, 0, 1)
    shape[labels > 0] = 1  # 坏死区域可能是暗的，也属于脑
    # 只留最大的一块。连同它外面一圈一起留下，边缘的过渡才完整
    parts = sitk.RelabelComponent(sitk.ConnectedComponent(sitk.GetImageFromArray((shape > .5).astype(np.uint8))))
    return smooth(shape * sitk.GetArrayFromImage(sitk.BinaryDilate(parts == 1, [1] * 3)))


def build(volume, labels):
    """
    :param volume: 155 * 240 * 240 影像
    :param labels: 155 * 240 * 240 分割结果，取值 0-4
    :return: 先是 6 个 int16：裁剪后 x、y、z 的大小，第一个体素在原来影像里的 x、y、z。
             接着每个体素 1 字节的影像，再接着每个体素 4 字节：坏死、肿瘤、水肿、脑的程度，0 到 255，表面在一半处
    """
    if volume.max() <= volume.min():
        raise InputError("影像是空白的，没有可以显示的内容")
    tissue = volume[volume > volume.mean()]
    typical = np.median(tissue)
    # 用 99.5% 处当最亮，个别特别亮的血管不会让其他地方变暗。T1 的亮度都很接近，再留出余量，整个脑才不会发白
    peak = max(np.percentile(tissue, 99.5), 1.6 * typical)

    # 先裁剪再计算，内存少用一半
    filled = (volume > typical / 4) | (labels > 0)
    found = [np.flatnonzero(filled.any(axis=others)) for others in ((1, 2), (0, 2), (0, 1))]
    box = tuple(slice(index[0], index[-1] + 1) for index in found)
    volume, labels = np.pad(volume[box], MARGIN).astype(np.float32), np.pad(labels[box], MARGIN)

    masks = [np.isin(labels, values) for values in REGIONS]
    # 平滑会让很小的病灶低于一半而消失，所以病灶内部至少保留到平整表面的程度
    fields = np.stack([*(np.maximum(smooth(mask), .76 * mask) for mask in masks), brain_shape(volume, labels, typical)], axis=-1)
    header = np.array([*reversed(volume.shape), *(index[0] - MARGIN for index in reversed(found))], "<i2")
    return header.tobytes() + b"".join((np.clip(part, 0, 1) * 255).round().astype(np.uint8).tobytes() for part in (volume / peak, fields))


def find_or_build(root, upload_path, modal):
    """
    第一次查看时生成，之后直接读取，所以以前分割的病例也能看。重新分割会换新的切片文件夹，旧文件随之删除
    :param root: 切片文件夹，相对于影像保存目录
    :param upload_path: 病例文件夹
    :param modal: 哪一种影像，见 MODALS
    :return: gzip 压缩过的文件的路径
    """
    file = storage.folder_of(root) / f"volume-{modal}.gz"
    with _building:  # 生成时约占几百 MB 内存，一次只生成一个
        if not file.is_file():
            content = gzip.compress(build(*load_result(upload_path, storage.RESULT_FILE, modal)), 4)
            storage.save_whole(file, content, "3D 影像没有保存成功，请检查服务器影像目录的权限和剩余空间")
    return file
