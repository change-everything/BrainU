# -*- coding:utf-8 -*-
# @description: todo
# @author: peiYP

import torch
from torch.utils.data import Dataset
import numpy as np

from data_loader.volumes import MODALS, InputError, find_files, load_volume
from src.utils import *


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
