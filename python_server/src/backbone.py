import torch
import torch.nn as nn

# 卷积层
class ConvBlock2d(nn.Module):
    def __init__(self, in_ch, out_ch):
        super(ConvBlock2d, self).__init__()

        self.conv1 = nn.Sequential(
            # kernel_size : 卷积核大小
            # stride : 卷积的步幅。 默认值：1
            # padding : 填充添加到输入的所有四个边。 默认值：0
            nn.Conv2d(in_ch, out_ch, kernel_size=3, stride=1, padding=1),
            nn.BatchNorm2d(out_ch),
            nn.ReLU(inplace=True),
        )

        self.conv2 = nn.Sequential(
            nn.Conv2d(out_ch, out_ch, kernel_size=3, stride=1, padding=1),
            nn.BatchNorm2d(out_ch),
            nn.ReLU(inplace=True),
        )

    def forward(self, x):
        x = self.conv1(x)
        x = self.conv2(x)
        return x

# 转置卷积操作
class ConvTrans2d(nn.Module):
    def __init__(self, in_ch, out_ch):
        super(ConvTrans2d, self).__init__()
        self.conv1 = nn.Sequential(
            # kernel_size : 卷积核大小
            # stride : 卷积的步幅。 默认值：1
            # padding : 填充添加到输入的所有四个边。 默认值：0
            # output_padding：在进行卷积操作结束后对输出tensor进行再次padding，本次padding默认对最右侧以及最下方进行填充。
            # dilation：文档中描述的是控制卷积核元素之间的间距，默认值1。当dilation=1时，间距为0
            nn.ConvTranspose2d(in_ch, out_ch, kernel_size=3, stride=2, padding=1, output_padding=1, dilation=1),
            # 批量标准化操作
            nn.BatchNorm2d(out_ch),
            # 激活函数
            nn.ReLU(inplace=True),
        )

    def forward(self, x):
        x = self.conv1(x)
        return x

# 上卷积
class UpBlock2d(nn.Module):
    def __init__(self, in_ch, out_ch):
        super(UpBlock2d, self).__init__()
        self.up_conv = ConvTrans2d(in_ch, out_ch)
        self.conv = ConvBlock2d(2 * out_ch, out_ch)

    def forward(self, x, down_features):
        x = self.up_conv(x)
        # 将多个tensor类型矩阵的连接
        x = torch.cat([x, down_features], dim=1)
        x = self.conv(x)
        return x
