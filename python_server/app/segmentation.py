"""分割一个病例。只在推理子进程里导入，这样接口进程不用加载 PyTorch"""
import logging
import os
import pickle

import numpy as np
import torch

from app import storage
from app.config import get_settings
from data_loader.data_loader_self import DataLoaderSelf
from data_loader.volumes import InputError, find_files
from src.utils import cal_subject_dice_whole_tumor, norm_vol, one_hot_reverse, save_array_as_mha
from unet.multi_unet2d import Multi_Unet
from unet.segresnet import SegResNet, is_segresnet, to_input, to_labels
from unet.unet2d import UNet2D

BATCH_SIZE = 8

logger = logging.getLogger("brainu.segmentation")


def choose_device(name):
    if name != "auto":
        return torch.device(name)
    if torch.cuda.is_available():
        return torch.device("cuda")
    return torch.device("mps" if torch.backends.mps.is_available() else "cpu")


class Segmenter:
    """常驻在子进程里，连续使用同一个模型时不重复加载"""

    def __init__(self):
        self.device = choose_device(get_settings().brainu_device)
        self.loaded = None
        self.net = None
        logger.info("推理设备：%s", self.device)

    def load(self, path, name):
        key = (path, os.stat(path).st_mtime_ns, name == "U-Net模型")
        if key == self.loaded:
            return self.net
        self.loaded = self.net = None  # 先释放上一个模型占用的显存

        try:
            # weights_only 只读取张量，不执行权重文件里夹带的代码
            state = torch.load(path, map_location="cpu", weights_only=True)
        except (pickle.UnpicklingError, RuntimeError, EOFError) as error:
            raise InputError("权重文件读不出来，请确认它是用 torch.save(model.state_dict()) 保存的") from error
        # 用 DataParallel 训练保存的权重带有 module. 前缀
        state = {key.removeprefix("module."): value for key, value in state.items()}
        if is_segresnet(state):
            net = SegResNet()
        else:
            net = UNet2D(4, 5, 64) if name == "U-Net模型" else Multi_Unet(1, 5, 32)
        try:
            net.load_state_dict(state)
        except RuntimeError as error:
            raise InputError("权重文件和网络结构对不上。MONAI 的权重会自动识别；其他权重在模型名称正好是“U-Net模型”时按 U-Net 加载，否则按多模态 U-Net 加载") from error
        self.net = net.to(self.device).eval()
        self.loaded = key
        return self.net

    def predict(self, net, volume, on_progress):
        """
        :param volume: 4D numpy    4 * 155 * 240 * 240
        :return: 3D numpy    155 * 240 * 240，取值 0-4
        """
        if isinstance(net, SegResNet):
            on_progress(0, 0)  # 一次算完整个影像，没有逐层进度
            with torch.inference_mode():
                return to_labels(net(to_input(volume).to(self.device)))
        slices = torch.from_numpy(np.transpose(norm_vol(volume), (1, 0, 2, 3))).float()
        labels = []
        with torch.inference_mode():
            for start in range(0, len(slices), BATCH_SIZE):
                batch = slices[start:start + BATCH_SIZE].to(self.device)
                labels.append(one_hot_reverse(net(batch)).cpu().numpy().astype(np.uint8))
                on_progress(min(start + BATCH_SIZE, len(slices)), len(slices))
        return np.concatenate(labels)

    def run(self, model_path, model_name, folder, target, on_progress):
        """
        :param folder: 病例文件夹，分割结果也写在这里
        :param target: 切片保存到哪个文件夹
        :param on_progress: 参数是阶段（loading、predicting、saving）、已完成数和总数
        """
        on_progress("loading", 0, 0)
        storage.create_folders(target)
        files = find_files(folder)
        volume, truth = DataLoaderSelf.get_subject(folder)
        net = self.load(model_path, model_name)

        labels = self.predict(net, volume, lambda done, total: on_progress("predicting", done, total))
        save_array_as_mha(labels, os.path.join(folder, storage.RESULT_FILE), reference=files["Flair"])

        # 有医生标注时顺便评估，没有也不影响分割
        if truth is not None:
            dice = cal_subject_dice_whole_tumor(torch.from_numpy(labels), torch.from_numpy(truth.astype(np.int64)))
            logger.info("整个肿瘤区域的 Dice：%.4f", dice)

        storage.save_slices(target, volume[0], labels, lambda done, total: on_progress("saving", done, total))
