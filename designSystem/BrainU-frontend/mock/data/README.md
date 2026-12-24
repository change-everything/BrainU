# 预览和静态演示用的影像

来自一位真实患者的脑部核磁共振：UPENN-GBM-00002，61 岁，女，胶质母细胞瘤。公开数据，已去除身份信息。

来源：Bakas, S., Sako, C., Akbari, H., et al. (2021). *Multi-parametric magnetic resonance imaging (mpMRI) scans for de novo Glioblastoma (GBM) patients from the University of Pennsylvania Health System (UPENN-GBM)* (Version 2). The Cancer Imaging Archive. https://doi.org/10.7937/TCIA.709X-DN49

许可：[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。

和原始数据的区别：四种序列已对齐到标准脑、去掉颅骨、裁剪，亮度换算成 8 位。肿瘤区域由 BrainU 内置的模型分割，不是医生的标注。

| 文件 | 内容 |
| --- | --- |
| `scan.gz` | 四种序列的每一层和肿瘤区域 |
| `volume-T1c.gz`、`image-T1.gz`、`image-T2.gz` | 3D 影像 |
| `stats.json` | 肿瘤体积和每一层的面积 |
| `result.mha` | 分割结果 |
