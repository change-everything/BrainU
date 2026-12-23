"""读取病例文件夹里的 mha。不依赖 PyTorch，接口进程也能用"""
import os

import numpy as np
import SimpleITK as sitk

# 读入后的模态顺序，segresnet.py 的 CHANNELS 按它取通道，不能依赖文件的排列顺序
MODALS = ('Flair', 'T1', 'T1c', 'T2')
VOLUME_SHAPE = (155, 240, 240)


class InputError(Exception):
    """影像文件不符合要求，message 会显示给医生"""


def modal_of(name):
    """按文件名识别模态，区分大小写"""
    if 'Flair' in name:
        return 'Flair'
    if 'T1c' in name:
        return 'T1c'
    if 'T1' in name:
        return 'T1'
    if 'T2' in name:
        return 'T2'
    if 'OT.' in name:
        return 'OT'
    return None


def find_files(folder):
    """
    :param folder: 病例文件夹
    :return: {模态: 文件路径}，有标注时包含 OT
    """
    found = {}
    for name in sorted(os.listdir(folder)):
        modal = modal_of(name) if name.lower().endswith('.mha') else None
        if modal in found:
            raise InputError(f'有多个文件都像 {modal}，请只保留同一次扫描的文件后重新导入')
        if modal:
            found[modal] = os.path.join(folder, name)
    missing = [modal for modal in MODALS if modal not in found]
    if missing:
        raise InputError('缺少 ' + '、'.join(missing) + ' 影像，请补齐后重新导入')
    return found


def load_volume(modal, path):
    try:
        volume = sitk.GetArrayFromImage(sitk.ReadImage(path))
    except RuntimeError as error:
        raise InputError(f'{modal} 文件读不出来，可能已损坏') from error
    if volume.shape != VOLUME_SHAPE:
        size = ' × '.join(str(n) for n in reversed(volume.shape))
        raise InputError(f'{modal} 的尺寸是 {size}，目前只支持 240 × 240 × 155')
    return volume


def voxel_size(folder):
    """:return: 一个体素在 z、y、x 方向的大小，单位毫米，取自 Flair 影像"""
    reader = sitk.ImageFileReader()
    reader.SetFileName(find_files(folder)['Flair'])
    reader.ReadImageInformation()
    return tuple(reversed(reader.GetSpacing()))


def load_result(folder, name, modal="Flair"):
    """
    读取已经保存的分割结果和它对应的影像
    :param name: 分割结果的文件名
    :param modal: 哪一种影像
    :return: 影像、分割结果，都是 155 * 240 * 240，分割结果取值 0-4
    """
    if not folder or not os.path.isdir(folder):
        raise InputError(f"找不到影像文件夹 {folder or ''}".strip())
    result = os.path.join(folder, name)
    if not os.path.isfile(result):
        raise InputError(f"影像文件夹里没有 {name}")
    volume, labels = load_volume(modal, find_files(folder)[modal]), load_volume("分割结果", result)
    if not np.isin(labels, range(5)).all():
        raise InputError("分割结果里有 0 到 4 以外的标签")
    return volume, labels.astype(np.uint8)
