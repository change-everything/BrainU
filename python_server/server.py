# -*- coding:utf-8 -*-
# @description: todo
# @author: peiYP


import logging
import os
from threading import Lock

import numpy as np
import torch
import torch.nn as nn
from flask import Flask, jsonify, request

from data_loader.data_loader_self import DataLoaderSelf, InputError, find_files
from src.utils import cal_subject_dice_whole_tumor, norm_vol, one_hot_reverse, save_array_as_mha
from test.saveoss import SaveOssUtil, StorageError
from unet.multi_unet2d import Multi_Unet
from unet.unet2d import UNet2D

# multi-GPU
cuda_available = torch.cuda.is_available()
device = torch.device("cuda:0" if cuda_available else "cpu")
device_ids = [0]  # multi-GPU


def load_model(modelPath, modelName):
    if (modelName == "U-Net模型"):
        net = UNet2D(4, 5, 64)
    else:
        net = Multi_Unet(1, 5, 32)

    state_dict = torch.load(modelPath, map_location=device)
    # 用 DataParallel 训练保存的权重带有 module. 前缀，去掉后在 GPU 和 CPU 上都能加载
    state_dict = {key[len("module."):] if key.startswith("module.") else key: value for key, value in state_dict.items()}
    try:
        net.load_state_dict(state_dict)
    except RuntimeError as error:
        raise InputError("权重文件和网络结构对不上。模型名称正好是“U-Net模型”时按 U-Net 加载，其他名称按多模态 U-Net 加载") from error

    net = net.to(device)
    if cuda_available:
        net = nn.DataParallel(net, device_ids=device_ids)
    return net.eval()


def predict(net, volume):
    """
    :param volume: 4D numpy    4 * 155 * 240 * 240
    :return: 3D numpy    155 * 240 * 240，取值 0-4
    """
    slices = torch.from_numpy(np.transpose(norm_vol(volume), (1, 0, 2, 3))).float()
    with torch.no_grad():
        return np.stack([
            one_hot_reverse(net(image.unsqueeze(0).to(device))).squeeze(0).cpu().numpy().astype(np.uint8)
            for image in slices
        ])


def segment(modelPath, filePath, modelName):
    storage = SaveOssUtil()
    storage.check()

    files = find_files(filePath)
    volume, label = DataLoaderSelf.get_subject(filePath)
    result = predict(load_model(modelPath, modelName), volume)
    save_array_as_mha(result, os.path.join(filePath, "result.mha"), reference=files["Flair"])

    # 有医生标注时顺便评估，没有也不影响分割
    if label is not None:
        dice = cal_subject_dice_whole_tumor(torch.from_numpy(result), torch.from_numpy(label.astype(np.int64)))
        logger.info("Dice for whole tumor: %.4f", dice)

    return storage.save(volume[0], result)


app = Flask(__name__)
inference_lock = Lock()
logging.basicConfig(level=os.getenv("BRAINU_AI_LOG_LEVEL", "INFO"))
logger = logging.getLogger("brainu-ai")


@app.get("/health")
def health():
    return jsonify({
        "status": "ok",
        "busy": inference_lock.locked(),
        "device": "cuda" if cuda_available else "cpu"
    })


@app.post("/segment")
def segment_api():
    payload = request.get_json(silent=True) or {}
    model_path = payload.get("modelPath")
    file_path = payload.get("filePath")
    model_name = payload.get("modelName")

    missing = [name for name, value in (
        ("modelPath", model_path),
        ("filePath", file_path),
        ("modelName", model_name)
    ) if not value]
    if missing:
        return jsonify({"message": "缺少参数 " + "、".join(missing)}), 400
    if not os.path.isfile(model_path):
        return jsonify({"message": "推理服务器上找不到权重文件，请在“模型”页检查路径"}), 400
    if not os.path.isdir(file_path):
        return jsonify({"message": "推理服务器上找不到这个病例的影像文件夹，请确认它能访问 Java 的上传目录"}), 400
    if not inference_lock.acquire(blocking=False):
        return jsonify({"message": "推理服务正在处理另一个病例，请稍后再试"}), 409

    try:
        logger.info("Starting segmentation with model %s", model_name)
        image_path = segment(model_path, file_path, model_name)
        logger.info("Segmentation completed")
        return jsonify({"imagePath": image_path})
    except InputError as error:
        logger.exception("Invalid input")
        return jsonify({"message": str(error)}), 400
    except StorageError as error:
        logger.exception("Storage unavailable")
        return jsonify({"message": str(error)}), 503
    except Exception:
        logger.exception("Segmentation failed")
        return jsonify({"message": "分割过程出错，请查看 Python 日志"}), 500
    finally:
        inference_lock.release()


if __name__ == "__main__":
    host = os.getenv("BRAINU_AI_HOST", "127.0.0.1")
    port = int(os.getenv("BRAINU_AI_PORT", "50007"))
    app.run(host=host, port=port, threaded=True, use_reloader=False)
