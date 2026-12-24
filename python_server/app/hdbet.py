"""
去颅骨模型 HD-BET，只有导入 DICOM 时用到。权重 115 MB，不随代码发布，先运行 python -m app.hdbet 下载。
它是一个 nnU-Net 模型，这里直接用 nnU-Net 加载：HD-BET 自带的命令会再开子进程，推理子进程里不允许。
来源：https://github.com/MIC-DKFZ/HD-BET ，权重以 CC BY 4.0 发布：https://doi.org/10.5281/zenodo.14445620
"""
import contextlib
import hashlib
import os
import shutil
import sys
import tempfile
import zipfile

import numpy as np
import SimpleITK as sitk

from app.config import get_settings
from data_loader.volumes import InputError

URL = "https://zenodo.org/records/14445620/files/release_v1.5.0.zip?download=1"
SHA256 = "125c40e2a19acd8827a42a0e922c6140ed5518e20ff7ccfadc0ebdf32e17dfc8"
CHECKPOINT = "fold_all/checkpoint_final.pth"
FILES = ("dataset.json", "plans.json", CHECKPOINT)  # 最重要的放在最后，它在就说明下载完整


def is_ready():
    return (get_settings().brainu_hdbet_dir / CHECKPOINT).is_file()


def download():
    """下载后先核对校验值再解压。权重文件加载时能执行代码，不能用来历不明的"""
    import requests  # 自带根证书，macOS 上官方版的 Python 没有

    folder = get_settings().brainu_hdbet_dir
    with tempfile.TemporaryFile() as target:
        try:
            with requests.get(URL, stream=True, timeout=60) as response:
                response.raise_for_status()
                for block in response.iter_content(1024 * 1024):
                    target.write(block)
        except requests.RequestException as error:
            raise InputError(f"没有下载成功，请检查网络后重试（{type(error).__name__}）") from error
        target.seek(0)
        if hashlib.file_digest(target, "sha256").hexdigest() != SHA256:
            raise InputError("下载的文件和发布的不一致，可能没有下载完整，请重试")
        with zipfile.ZipFile(target) as archive:
            for name in FILES:
                file = folder / name
                file.parent.mkdir(parents=True, exist_ok=True)
                unfinished = file.with_name(file.name + ".part")
                with archive.open(name) as source, open(unfinished, "wb") as out:
                    shutil.copyfileobj(source, out, 1024 * 1024)
                os.replace(unfinished, file)
    return folder


def load(device):
    """:return: 可以交给 brain_mask 的模型，加载约需几秒"""
    os.environ["nnUNet_compile"] = "F"
    with open(os.devnull, "w") as quiet, contextlib.redirect_stdout(quiet):  # 不训练，不用理会它提示的环境变量
        from nnunetv2.inference.predict_from_raw_data import nnUNetPredictor
        predictor = nnUNetPredictor(use_mirroring=False, device=device, allow_tqdm=False)
        predictor.initialize_from_trained_model_folder(str(get_settings().brainu_hdbet_dir), "all")
    return predictor


def brain_mask(predictor, image, quick=False):
    """
    :param image: 对齐到标准脑、没有去颅骨的影像，T1、T1c、T2、Flair 都可以
    :param quick: 相邻的小块不重叠，快三分之一，边缘略粗，只用来核对有没有对齐
    :return: 同样大小的 0、1 影像，1 是脑
    """
    predictor.tile_step_size = 1. if quick else .5
    # 标准脑的 x、y 朝右、朝后，模型训练时用的是相反的方向
    volume = sitk.GetArrayFromImage(image).astype(np.float32)[:, ::-1, ::-1]
    with open(os.devnull, "w") as quiet, contextlib.redirect_stdout(quiet):
        found = predictor.predict_single_npy_array(volume[None].copy(), {"spacing": list(reversed(image.GetSpacing()))})
    mask = sitk.GetImageFromArray((np.asarray(found)[:, ::-1, ::-1] > 0).astype(np.uint8))
    # 只留最大的一块，再填上里面的洞
    mask = sitk.BinaryFillhole(sitk.RelabelComponent(sitk.ConnectedComponent(mask)) == 1)
    mask.CopyInformation(image)
    return mask


if __name__ == "__main__":
    if is_ready():
        print("去颅骨模型已经下载过：", get_settings().brainu_hdbet_dir)
    else:
        print("正在下载去颅骨模型，115 MB……", flush=True)
        try:
            print("已保存到", download())
        except InputError as problem:
            sys.exit(str(problem))
