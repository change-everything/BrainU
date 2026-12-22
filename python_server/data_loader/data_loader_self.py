# -*- coding:utf-8 -*-
# @description: todo
# @author: peiYP

import os
import torch
from torch.utils.data import Dataset
import numpy as np

from src.utils import *


# 模态顺序，与训练时一致。Multi_Unet 的四个编码器依次对应它们，不能依赖文件的排列顺序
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
        volume = load_mha_as_array(path)
    except RuntimeError as error:
        raise InputError(f'{modal} 文件读不出来，可能已损坏') from error
    if volume.shape != VOLUME_SHAPE:
        size = ' × '.join(str(n) for n in reversed(volume.shape))
        raise InputError(f'{modal} 的尺寸是 {size}，目前只支持 240 × 240 × 155')
    return volume


class DataLoaderSelf(Dataset):
    def __init__(self, data_dir):

        print('\n' + '~' * 50)
        print('******** Loading data from disk ********')
        self.data = []
        # 生成一个五阶零方阵
        self.freq = np.zeros(5)
        # 生成一个4*240*240零矩阵
        self.zero_vol = np.zeros((4, 240, 240))
        volume, label = DataLoaderSelf.get_subject(data_dir)   # 4 * 155 * 240 * 240,  155 * 240 * 240
        # 图像归一化 移除相同部分 突出个体
        volume = norm_vol(volume)

        if label is None:
            raise InputError('评估需要标注文件 OT')
        self.freq += self.get_freq(label)

        volume = np.transpose(volume, (1, 0, 2, 3))
        self.data.append([volume, label, data_dir])

        self.freq = self.freq / np.sum(self.freq)
        self.weight = np.median(self.freq) / self.freq
        print('********  Finish loading data  ********')
        print('********  Weight for all classes  ********')
        print(self.weight)

        print('********  Total number of subject is ' + str(len(self.data)) + ' **********')

        print('~' * 50)

    def __len__(self):
        return len(self.data)

    def __getitem__(self, index):
        # ********** get file dir **********
        [image, label, name] = self.data[index]  # 获取单个数据、标签和文件名
        # ********** change data type from numpy to torch.Tensor **********
        image = torch.from_numpy(image).float()  # Float Tensor 4, 240, 240
        label = torch.from_numpy(label).float()    # Float Tensor 240, 240
        return image, label, name

    @staticmethod
    def get_subject(subject):
        """
        :param subject: absolute dir
        :return:
        volume  4D numpy    4 * 155 * 240 * 240
        label   3D numpy    155 * 240 * 240，没有标注文件时为 None
        """
        files = find_files(subject)
        volume = np.asarray([load_volume(modal, files[modal]) for modal in MODALS])
        label = load_volume('OT', files['OT']) if 'OT' in files else None
        return volume, label

    def get_freq(self, label):
        """
        :param label: numpy 155 * 240 * 240     val: 0,1,2,3,4
        :return:
        """
        class_count = np.zeros((5))
        for i in range(5):
            a = (label == i) + 0
            class_count[i] = np.sum(a)
        return class_count
