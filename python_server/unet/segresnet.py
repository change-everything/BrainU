"""
MONAI 的 SegResNet，一次处理整个 3D 影像。只实现 brats_mri_segmentation 用到的部分，
层的名称与 MONAI 一致，可以直接加载它发布的 model.pt：https://huggingface.co/MONAI/brats_mri_segmentation
"""
import numpy as np
import torch
import torch.nn as nn

# 输入通道 T1c、T1、T2、Flair 在 MODALS（Flair、T1、T1c、T2）里的位置
CHANNELS = (2, 1, 3, 0)

# 三次下采样，边长要能被 8 整除：155 层前后补零到 160，与 MONAI 的滑动窗口补法一致
PAD_BEFORE, PAD_AFTER = 2, 3


class Conv(nn.Module):
    """多包一层，参数名才和 MONAI 一样是 xxx.conv.weight"""

    def __init__(self, in_ch, out_ch, kernel_size=3, stride=1, bias=False):
        super().__init__()
        self.conv = nn.Conv3d(in_ch, out_ch, kernel_size, stride, padding=kernel_size // 2, bias=bias)

    def forward(self, x):
        return self.conv(x)


class ResBlock(nn.Module):
    def __init__(self, ch):
        super().__init__()
        self.norm1, self.norm2 = nn.GroupNorm(8, ch), nn.GroupNorm(8, ch)
        self.conv1, self.conv2 = Conv(ch, ch), Conv(ch, ch)
        self.act = nn.ReLU(inplace=True)

    def forward(self, x):
        out = self.conv1(self.act(self.norm1(x)))
        return self.conv2(self.act(self.norm2(out))) + x


class SegResNet(nn.Module):
    def __init__(self, in_ch=4, out_ch=3, degree=16):
        super().__init__()
        chs = [degree * 2 ** i for i in range(4)]
        self.convInit = Conv(in_ch, chs[0])
        self.down_layers = nn.ModuleList(
            nn.Sequential(Conv(chs[i - 1], chs[i], stride=2) if i else nn.Identity(), *(ResBlock(chs[i]) for _ in range(blocks)))
            for i, blocks in enumerate((1, 2, 2, 4)))
        self.up_samples = nn.ModuleList(
            nn.Sequential(Conv(chs[i + 1], chs[i], kernel_size=1), nn.Upsample(scale_factor=2, mode="trilinear", align_corners=False))
            for i in (2, 1, 0))
        self.up_layers = nn.ModuleList(nn.Sequential(ResBlock(chs[i])) for i in (2, 1, 0))
        self.conv_final = nn.Sequential(nn.GroupNorm(8, chs[0]), nn.ReLU(inplace=True), Conv(chs[0], out_ch, kernel_size=1, bias=True))

    def forward(self, x):
        x = self.convInit(x)
        skips = []
        for down in self.down_layers:
            x = down(x)
            skips.append(x)
        skips.pop()
        for up_sample, up_layer in zip(self.up_samples, self.up_layers):
            x = up_layer(up_sample(x) + skips.pop())
        return self.conv_final(x)


def is_segresnet(state):
    """按层的名称识别权重，不依赖模型名称"""
    return "convInit.conv.weight" in state


def to_input(volume):
    """
    每个模态按自己的非零体素标准化，背景保持 0
    :param volume: 4D numpy    4 * 155 * 240 * 240，模态顺序与 MODALS 一致
    :return: 5D tensor    1 * 4 * 240 * 240 * 160，空间轴是 x、y、z
    """
    out = np.zeros((4, 240, 240, PAD_BEFORE + volume.shape[1] + PAD_AFTER), dtype=np.float32)
    for target, source in zip(out, CHANNELS):
        image = volume[source].astype(np.float32)
        mask = image != 0
        if mask.any():
            pixels = image[mask]
            image[mask] = (pixels - pixels.mean()) / (pixels.std() or 1)
        target[..., PAD_BEFORE:-PAD_AFTER] = image.transpose(2, 1, 0)
    return torch.from_numpy(out)[None]


def to_labels(logits):
    """
    三个输出互相包含：肿瘤核心、整个肿瘤、增强肿瘤。转成互不重叠的标签
    :param logits: 5D tensor    1 * 3 * 240 * 240 * 160
    :return: 3D numpy    155 * 240 * 240。1 坏死和非增强肿瘤，2 水肿，4 增强肿瘤，没有 3
    """
    core, whole, enhancing = (logits[0, ..., PAD_BEFORE:-PAD_AFTER] > 0).cpu().numpy()  # 大于 0 相当于 sigmoid 后大于 0.5
    return np.select([enhancing, core, whole], [4, 1, 2], 0).astype(np.uint8).transpose(2, 1, 0)
