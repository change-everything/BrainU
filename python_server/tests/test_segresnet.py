"""内置模型的加载，以及影像和标签的转换"""
import numpy as np
import pytest
import torch

from app import segmentation
from app.segmentation import Segmenter
from data_loader.volumes import MODALS, InputError
from unet.segresnet import SegResNet, to_input, to_labels


@pytest.fixture
def segmenter():
    result = Segmenter()
    result.device = torch.device("cpu")
    return result


def test_built_in_model_loads_once(segmenter):
    net = segmenter.load()
    assert isinstance(net, SegResNet) and not net.training
    assert segmenter.load() is net


def test_missing_or_damaged_model_is_explained(segmenter, tmp_path, monkeypatch):
    file = tmp_path / "model.pt"
    monkeypatch.setattr(segmentation, "WEIGHTS", file)
    with pytest.raises(InputError, match="重新部署"):
        segmenter.load()
    file.write_bytes(segmentation.ROOT.joinpath("models/monai-brats/model.pt").read_bytes()[:1000])
    with pytest.raises(InputError, match="重新部署"):
        segmenter.load()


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
    assert labels.shape == (155, 240, 240) and labels.dtype == np.uint8 and labels.flags.c_contiguous
    assert labels[10, 20, 29:35].tolist() == [0, 2, 1, 4, 2, 0]
    assert np.count_nonzero(labels) == 4


def test_predict_returns_labels_in_image_axes(segmenter):
    def net(x):
        out = torch.full((1, 3, *x.shape[2:]), -5.0)
        out[0, 2, 30, 20, 12] = 5
        return out

    labels = segmenter.predict(net, np.ones((4, 155, 240, 240), np.int16))
    assert np.argwhere(labels).tolist() == [[10, 20, 30]] and labels[10, 20, 30] == 4
