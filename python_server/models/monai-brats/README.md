# 内置的脑肿瘤分割模型

`model.pt` 是 MONAI 发布的 brats_mri_segmentation 0.5.5 的原始权重，没有修改。

- 来源：https://huggingface.co/MONAI/brats_mri_segmentation ，版本 `a2fa482971ad70df6077ce5ee4f9ed5ca2ee3dc4`
- SHA-256：`860ccb3f1c21c99d0410ad8a1ac4ef6b8fab60cec0a503b0ba42675741a750ae`
- 版权：Copyright (c) MONAI Consortium，以 Apache License 2.0 发布，全文见 `LICENSE`
- 官方注明这是示例模型，不能用于诊断

网络结构在 `python_server/unet/segresnet.py`。

## 引用

模型用 BraTS 2018 数据训练，用于研究时按数据的使用要求引用：

1. Menze BH, et al. The Multimodal Brain Tumor Image Segmentation Benchmark (BRATS). IEEE Transactions on Medical Imaging 34(10), 1993-2024 (2015). DOI: 10.1109/TMI.2014.2377694
2. Bakas S, et al. Advancing The Cancer Genome Atlas glioma MRI collections with expert segmentation labels and radiomic features. Nature Scientific Data 4:170117 (2017). DOI: 10.1038/sdata.2017.117

网络结构：Myronenko A. 3D MRI brain tumor segmentation using autoencoder regularization (2018). https://arxiv.org/abs/1810.11654
