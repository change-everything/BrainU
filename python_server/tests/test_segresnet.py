"""MONAI 权重的识别，以及影像和标签的转换。用随机权重，不需要下载 model.pt"""
import numpy as np
import pytest
import torch

from app.segmentation import Segmenter
from data_loader.volumes import MODALS, InputError
from unet.segresnet import SegResNet, to_input, to_labels


@pytest.fixture
def segmenter():
    result = Segmenter()
    result.device = torch.device("cpu")
    return result


def test_weights_are_recognised_by_layer_names(segmenter, tmp_path):
    state = SegResNet().state_dict()
    assert len(state) == 83  # 与 MONAI 发布的 model.pt 一致
    path = tmp_path / "model.pt"
    torch.save(state, path)
    for name in ("MONAI", "U-Net模型"):
        assert isinstance(segmenter.load(str(path), name), SegResNet)

    state.pop("conv_final.2.conv.bias")
    broken = tmp_path / "broken.pt"
    torch.save(state, broken)
    with pytest.raises(InputError, match="对不上"):
        segmenter.load(str(broken), "MONAI")


def test_input_has_monai_channel_order_axes_and_normalisation():
    volume = np.zeros((4, 155, 240, 240), np.int16)
    for i in range(4):
        volume[i, 10, 20, 30 + i], volume[i, 11, 20, 30 + i] = 100, 300  # 每个模态亮在不同的 x
    x = to_input(volume)
    assert x.shape == (1, 4, 240, 240, 160) and x.dtype == torch.float32
    for channel, modal in enumerate(("T1c", "T1", "T2", "Flair")):
        column = 30 + MODALS.index(modal)
        assert x[0, channel, column, 20, 12:14].tolist() == [-1, 1]  # z 前面补了两层
        assert x[0, channel].count_nonzero() == 2


def test_nested_outputs_become_separate_labels():
    logits = torch.full((1, 3, 240, 240, 160), -5.0)
    logits[0, 1, 30:34, 20, 12] = 5  # 整个肿瘤
    logits[0, 0, 31:33, 20, 12] = 5  # 肿瘤核心
    logits[0, 2, 32, 20, 12] = 5  # 增强肿瘤
    labels = to_labels(logits)
    assert labels.shape == (155, 240, 240) and labels.dtype == np.uint8
    assert labels[10, 20, 29:35].tolist() == [0, 2, 1, 4, 2, 0]
    assert np.count_nonzero(labels) == 4


def test_whole_volume_is_predicted_at_once(segmenter, monkeypatch):
    net, steps = SegResNet(), []
    monkeypatch.setattr(net, "forward", lambda x: torch.ones(1, 3, *x.shape[2:]))
    labels = segmenter.predict(net, np.ones((4, 155, 240, 240), np.int16), lambda *step: steps.append(step))
    assert labels.shape == (155, 240, 240) and (labels == 4).all()
    assert steps == [(0, 0)]
