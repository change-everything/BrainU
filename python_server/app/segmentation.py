"""分割一个病例。只在推理子进程里导入，这样接口进程不用加载 PyTorch"""
import logging
import os
import pickle
from pathlib import Path

import numpy as np
import torch

from app import preprocess, scan, storage
from app.config import ROOT, get_settings
from data_loader.data_loader_self import DataLoaderSelf
from data_loader.volumes import InputError, find_files
from src.utils import cal_subject_dice_whole_tumor, save_array_as_mha
from unet.segresnet import SegResNet, to_input, to_labels

# 随代码一起发布的模型，来源和许可见同一文件夹的 README.md
WEIGHTS = ROOT / "models/monai-brats/model.pt"

logger = logging.getLogger("brainu.segmentation")


def choose_device(name):
    if name != "auto":
        return torch.device(name)
    if torch.cuda.is_available():
        return torch.device("cuda")
    return torch.device("mps" if torch.backends.mps.is_available() else "cpu")


class Segmenter:
    """常驻在子进程里，模型只在第一次分割时加载"""

    def __init__(self):
        self.device = choose_device(get_settings().brainu_device)
        self.net = None
        logger.info("推理设备：%s", self.device)

    def load(self):
        if self.net is None:
            try:
                # weights_only 只读取张量，不执行权重文件里夹带的代码
                state = torch.load(WEIGHTS, map_location="cpu", weights_only=True)
                net = SegResNet()
                net.load_state_dict(state)
            except (OSError, pickle.UnpicklingError, RuntimeError, EOFError) as error:
                raise InputError("内置的模型文件缺失或损坏，请联系管理员重新部署后端") from error
            self.net = net.to(self.device).eval()
        return self.net

    def free_cache(self):
        """去颅骨和分割是两个模型，把前一个占用的显存还回去"""
        if self.device.type == "cuda":
            torch.cuda.empty_cache()
        elif self.device.type == "mps":
            torch.mps.empty_cache()

    def predict(self, net, volume):
        """
        :param volume: 4D numpy    4 * 155 * 240 * 240
        :return: 3D numpy    155 * 240 * 240，取值 0、1、2、4
        """
        with torch.inference_mode():
            return to_labels(net(to_input(volume).to(self.device)))

    def run(self, folder, target, on_progress):
        """
        :param folder: 病例文件夹，分割结果也写在这里
        :param target: 切片保存到哪个文件夹
        :param on_progress: 参数是阶段：loading、predicting。模型一次算完整个影像，没有更细的进度。
                            从 DICOM 导入的病例第一次分割时，前面还有 preprocess.run 的几个阶段
        """
        if preprocess.is_needed(folder):
            preprocess.run(folder, self.device, on_progress)
            self.free_cache()
        on_progress("loading")
        storage.create_folder(target)
        files = find_files(folder)
        volume, truth = DataLoaderSelf.get_subject(folder)
        net = self.load()

        on_progress("predicting")
        labels = self.predict(net, volume)
        save_array_as_mha(labels, os.path.join(folder, storage.RESULT_FILE), reference=files["Flair"])

        # 有医生标注时顺便评估，没有也不影响分割
        if truth is not None:
            dice = cal_subject_dice_whole_tumor(torch.from_numpy(labels), torch.from_numpy(truth.astype(np.int64)))
            logger.info("整个肿瘤区域的 Dice：%.4f", dice)

        scan.save(Path(target), volume[0], labels)
