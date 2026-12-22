# -*- coding:utf-8 -*-
# @description: 把影像和分割结果切成三个方向的图片，上传到 MinIO
# @author: peiYP
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from urllib.parse import urlsplit

import numpy as np
from minio import Minio
from PIL import Image

# 与 Java 端 Constants.BUCKET_NAME 一致
BUCKET = "brainu"

# 分割标签的颜色：0 背景，1 坏死 红，2 水肿 绿，3 非增强肿瘤 黄，4 增强肿瘤 黄
LABEL_COLORS = np.array([[0, 0, 0], [255, 69, 0], [127, 255, 0], [240, 230, 140], [240, 230, 140]], dtype=np.uint8)

# 冠状位和矢状位上下补零，把 155 层补成 240 行
PADDING = ((42, 43), (0, 0), (0, 0))


class StorageError(Exception):
    """对象存储不可用，message 会显示给医生"""


def to_gray(plane):
    peak = plane.max()
    if peak <= 0:
        return np.zeros(plane.shape, dtype=np.uint8)
    return np.clip(plane / peak * 255, 0, 255).astype(np.uint8)


def to_png(pixels):
    stream = BytesIO()
    Image.fromarray(pixels).save(stream, format="PNG")
    return stream.getvalue()


def render_slices(volume, labels):
    """
    逐张生成切片
    :param volume: 155 * 240 * 240 影像
    :param labels: 155 * 240 * 240 分割结果，取值 0-4
    :return: (相对路径, PNG 内容)
    """
    tall_volume, tall_labels = np.pad(volume, PADDING), np.pad(labels, PADDING)
    views = (
        ("se", volume, labels, 0),  # 轴位
        ("seFont", tall_volume, tall_labels, 1),  # 冠状位
        ("seSide", tall_volume, tall_labels, 2),  # 矢状位
    )
    for name, images, masks, axis in views:
        for i in range(images.shape[axis]):
            gray, mask = to_gray(np.take(images, i, axis)), np.take(masks, i, axis)
            if axis > 0:  # 头顶朝上
                gray, mask = gray[::-1], mask[::-1]
            color = np.stack([gray] * 3, axis=-1)
            color[mask > 0] = LABEL_COLORS[mask[mask > 0]]
            yield f"original/{name}/image_{i}.png", to_png(gray)
            yield f"{name}/image_{i}.png", to_png(color)


class SaveOssUtil:

    def __init__(self):
        """
        读取的环境变量与 Spring Boot 覆盖 minio 配置时用的同名，两个服务可以共用一份配置
        """
        names = ("MINIO_ENDPOINT", "MINIO_USER_NAME", "MINIO_PASSWORD")
        missing = [name for name in names if not os.getenv(name)]
        if missing:
            raise StorageError("推理服务没有配置 MinIO，请设置环境变量 " + "、".join(missing))
        endpoint, user_name, password = (os.getenv(name) for name in names)
        url = urlsplit(endpoint)
        if url.scheme not in ("http", "https") or not url.netloc or url.path.strip("/"):
            raise StorageError("MINIO_ENDPOINT 要写成 http://主机:端口 的形式，不能带路径")
        self.client = Minio(url.netloc, access_key=user_name, secret_key=password, secure=url.scheme == "https")

    def check(self):
        """推理前先确认存储可用，避免算完才发现传不上去"""
        try:
            exists = self.client.bucket_exists(BUCKET)
        except Exception as error:
            raise StorageError("推理服务连不上 MinIO，请检查地址和账号") from error
        if not exists:
            raise StorageError(f"MinIO 里没有 {BUCKET} 桶，请先创建")

    def save(self, volume, labels):
        """
        :return: 切片的根路径，Java 据此生成访问地址
        """
        root = "resultEnv/" + uuid.uuid4().hex

        def upload(item):
            name, content = item
            self.client.put_object(BUCKET, f"{root}/{name}", BytesIO(content), len(content), content_type="image/png")

        try:
            with ThreadPoolExecutor(max_workers=8) as pool:
                list(pool.map(upload, render_slices(volume, labels)))
        except Exception as error:
            raise StorageError("切片没有上传到 MinIO，请检查存储空间和账号权限") from error
        return root
