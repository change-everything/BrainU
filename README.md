<p align="center"><img src="designSystem/BrainU-frontend/public/favicon.svg" width="72" alt=""></p>
<h1 align="center">BrainU</h1>
<p align="center">脑肿瘤 MRI 分割与三维阅片平台</p>

导入一位患者的四种核磁共振影像，用 GPU 约 5 秒分割出强化肿瘤、坏死和水肿，直接在浏览器里看切片、3D 影像和肿瘤体积。

![3D 影像](docs/images/ui-3d.jpg)

> [!WARNING]
> 本项目用于教学、科研和工程验证，未经过医疗器械认证，不能用于临床诊断或治疗决策。

## 功能

- **一次分割整个影像**：模型随代码提供，不需要另外下载或配置。支持 NVIDIA GPU、Apple 芯片的 GPU 和 CPU。
- **四个画面同步**：轴位、矢状位、冠状位和 3D 影像同时显示，点一处，其他方向跳到同一位置。
- **四种序列对照**：T1、T1c、T2、FLAIR 的同一层并排看，窗宽和窗位可以调。
- **流畅翻层**：整个影像约 1.3 MB，一次读进浏览器，翻层时不再请求服务器。
- **3D 影像**：用影像的灰度直接画出立体的脑，可以切到当前层，也可以把脑变淡，看里面的肿瘤。
- **定量结果**：给出每个肿瘤区域的体积和每一层的面积，打开病例时停在肿瘤最大的一层。
- **导出**：mha 分割结果、当前层的图片、GLB 格式的 3D 模型。
- **导入 DICOM**：直接选医院导出的 DICOM 文件夹，自动识别四种序列，核对后对齐、去颅骨再分割。需要 GPU，见[部署文档](docs/deploy.md#导入医院导出的-dicom)。
- **演示模式**：改一项配置就能给别人试用，自带账号和病例，访客只能查看和分割，页面有水印，数据和正式环境分开。
- **病例管理**：导入、查找、修改和删除病例，手机和电脑上都能用。

## 先看效果

不需要后端、数据库和显卡，装好 Node.js 22 就能用一例真实的公开影像打开完整界面：

```bash
git clone https://github.com/change-everything/BrainU.git
cd BrainU/designSystem/BrainU-frontend
npm install
npm run mock
```

打开 http://localhost:28088 ，工号 `100001`，密码随意填。

想连真正的分割也一起试，用[演示模式](docs/deploy.md#演示模式)启动后端：不需要 MySQL，账号和病例都是内置的。

只想放一个网址给别人看，可以把静态演示[部署到 Cloudflare](docs/deploy.md#部署到-cloudflare)，不需要服务器。

要长期使用，见[搭建与部署](docs/deploy.md)。

## 界面

影像来自公开数据集 [UPENN-GBM](https://doi.org/10.7937/TCIA.709X-DN49)（病例 UPENN-GBM-00002，CC BY 4.0），经过对齐、去颅骨和裁剪，肿瘤由内置模型分割。

| 病例 | 阅片 |
| --- | --- |
| ![病例页](docs/images/ui-cases.jpg) | ![阅片页](docs/images/ui-viewer.jpg) |

![导入页](docs/images/ui-import.jpg)

## 实现

```text
浏览器  Vue 3、Three.js
  │
FastAPI ── MySQL        医生、病例、通知
  │    └── 影像目录      MRI、分割结果、切片和 3D 数据
  │
推理子进程  PyTorch      3D SegResNet，一次分割一个病例
```

| 部分 | 技术 |
| --- | --- |
| 前端 | Vue 3、Vite、Reka UI、Tailwind CSS、Three.js |
| 后端 | FastAPI、SQLAlchemy、MySQL |
| 分割 | PyTorch、SimpleITK、NumPy |

分割用的是 MONAI 发布的[预训练权重](https://huggingface.co/MONAI/brats_mri_segmentation)，不是本项目训练的。训练代码不在这个仓库里，见[训练模块](#训练模块)。MONAI 公布的验证集 Dice 是整个肿瘤 0.90、肿瘤核心 0.86、强化肿瘤 0.79。

| 位置 | 内容 |
| --- | --- |
| [designSystem/BrainU-frontend](designSystem/BrainU-frontend/README.md) | 前端 |
| `python_server/app` | 后端接口、分割任务，以及切片、体积和 3D 数据的生成 |
| `python_server/unet` | 网络结构。平台使用 `segresnet.py`，`unet2d.py` 是基础的 2D U-Net，供学习参考 |
| [python_server/models](python_server/models/monai-brats/README.md) | 内置的模型和它的来源、许可 |
| [docs/deploy.md](docs/deploy.md) | 环境搭建、生产部署、升级和常见问题 |

## 训练模块

这个仓库负责推理和阅片，用的是现成的模型。如果你要做研究或毕业设计，**训练才是真正属于你的那部分工作**：数据怎么处理和划分，网络和损失函数怎么选，改动到底有没有用，结果可不可信。只调用现成的模型，很难回答“你做了什么”。

作者另外写了一套和 BrainU 配套的训练模块，没有公开：

- **数据**：识别 BraTS 2015、2018–2021 和 2023 的文件和标签，按患者划分，避免同一位患者同时出现在训练集和测试集。
- **训练**：3D U-Net、Attention U-Net 和 SegResNet，三种损失函数，中断后可以接着训练。每个实验一个配置文件，方便做消融实验。
- **评估**：分区域计算 Dice、HD95、灵敏度和精确率，测试缺少模态时的表现，用配对检验比较两个实验。
- **接回平台**：训练好的 SegResNet 权重可以直接放进 BrainU，在浏览器里看自己模型的结果。
- **课题手册**：选题方向、实验规则、时间安排和答辩常问的问题。

它不包含 BraTS 数据和训练好的权重，实验要你自己做。需要训练模块，请[提交 Issue](https://github.com/change-everything/BrainU/issues/new) 联系作者获取。

## 毕业设计辅导

BrainU 最初是作者自己的毕业设计，后来重写成了现在的平台。如果你的课题是医学影像、深度学习或前后端系统，作者提供付费的一对一辅导，帮你把自己的课题做出来：

- 讲解原理：MRI 模态、分割网络、评价指标、三维显示。
- 环境搭建、部署，带着你排查问题。
- 点评你写的代码和设计的实验。
- 模拟答辩提问。

下面是作者当年论文里的部分图表。它们对应旧版系统和当时训练的 U-Net，不代表现在的平台和模型。需要高清图可以联系作者获取，仅供学习参考，请不要直接用进自己的论文。

![毕业设计论文图表预览，高清图请联系作者获取](docs/images/thesis-preview.jpg)

不代写论文，不代做程序和实验，不提供可以直接提交的成品，也不承诺成绩。开始前请先确认学校和导师允许校外辅导。

咨询、获取训练模块或高清图，请[提交 Issue](https://github.com/change-everything/BrainU/issues/new)，写明课题方向，以及卡在哪里或需要哪张图。Issue 是公开的，不要写姓名、学校和联系方式。

## 许可与引用

代码以 [PolyForm Noncommercial 1.0.0](LICENSE.md) 发布：学习、研究和教学可以免费使用和修改，不能用于商业用途，包括转卖。商业使用请先提交 Issue 联系作者。

`python_server/models/monai-brats` 里的模型属于 MONAI Consortium，以 Apache 2.0 发布；`python_server/models/sri24` 里的标准脑以 CC BY-SA 3.0 发布。它们不受上述限制，见 [NOTICE](NOTICE)。

在论文或课程作业里使用了本项目，请注明来源，并说明哪些部分是你自己完成的。使用内置模型时，还要按[模型说明](python_server/models/monai-brats/README.md)引用 BraTS 数据和 SegResNet 的论文。仓库不提供 BraTS 数据，请到官方渠道申请。
