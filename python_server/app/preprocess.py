"""
把医院导出的 DICOM 变成分割要用的四个 mha，在推理子进程里运行。步骤和 BraTS 数据的处理方法一致：
T1、T2、Flair 对齐到 T1c，T1c 对齐到 SRI24 标准脑，一次重采样成 240 * 240 * 155、1 毫米，再去掉颅骨。
全程只旋转和平移，不缩放，所以肿瘤体积不变。
"""
import json
import logging
import os
import shutil
import subprocess
import tempfile
from importlib.util import find_spec
from pathlib import Path

import numpy as np
import SimpleITK as sitk
from PIL import Image, ImageDraw

from app import hdbet
from app.config import ROOT
from app.storage import DICOM_DIR, NATIVE_DIR
from data_loader.volumes import MODALS, VOLUME_SHAPE, InputError

ATLAS = ROOT / "models/sri24/spgr_unstrip.nii.gz"  # 没有去颅骨的标准脑，来源和许可见同一文件夹的 README.md
REFERENCE = "T1c"  # 其他模态都对齐到它
OTHERS = tuple(modal for modal in MODALS if modal != REFERENCE)

# 每一级：缩小几倍、平滑几毫米、用多少体素计算
COARSE = ((8, 4, 1.),)
FINE = ((4, 2, 1.), (2, 1, .5))

BRAIN_ML = (700, 2200)  # 成人脑约 1000 到 1700 毫升，超出很多说明去颅骨失败
MIN_COVERED = .9  # 每种影像至少要扫到脑的多少
MIN_OVERLAP = .93  # 每种影像各自找出的脑，和 T1c 的重合度
THICK = 5.5  # 毫米

logger = logging.getLogger("brainu.preprocess")


def is_needed(folder):
    """有原片说明还没有处理，或者上次没有处理完"""
    return Path(folder, DICOM_DIR).is_dir()


def check_installed():
    """处理要几分钟，缺东西时一开始就说明"""
    missing = [name for name in ("dcm2niix", "nnunetv2", "pydicom") if find_spec(name) is None]
    if missing:
        raise InputError("服务器没有安装处理 DICOM 的组件，请管理员运行 pip install -r requirements-dicom.txt")
    if not hdbet.is_ready():
        raise InputError("服务器还没有下载去颅骨模型，请管理员运行 python -m app.hdbet")


def check_device(device):
    if device.type == "cpu":
        # 在 16 GB 内存的电脑上实测，内存不够用，七分多钟没有算完，会拖住排在后面的病例
        raise InputError("处理 DICOM 需要 GPU，这台服务器只有 CPU。可以先在别处处理成四个 mha 再导入")


def convert(source, modal):
    """
    :param source: 只有一个序列的 DICOM 文件夹
    :return: 三维影像，位置和方向与扫描时一致
    """
    import dcm2niix
    with tempfile.TemporaryDirectory() as target:
        try:
            done = subprocess.run([dcm2niix.bin, "-z", "n", "-b", "n", "-f", "out", "-o", target, str(source)],
                                  capture_output=True, text=True, errors="replace", timeout=300)
        except subprocess.TimeoutExpired as error:
            raise InputError(f"{modal} 的 DICOM 转换超时，请检查这个序列") from error
        # 层间距不均匀时会多写一份调整好的，名字以 _Eq_1 结尾，用它
        files = sorted(Path(target).glob("*.nii"))
        files = [file for file in files if "_Eq" in file.name] or files
        images = [image for image in map(sitk.ReadImage, map(str, files)) if image.GetDimension() == 3 and min(image.GetSize()) > 1]
    if len(images) != 1:
        logger.warning("dcm2niix 退出码 %s，得到 %s 个影像：%s", done.returncode, len(images), done.stdout[-2000:])
        raise InputError(f"{modal} 的 DICOM 拼不成一个完整的影像，可能缺了几张，或者混进了别的序列")
    image = sitk.Cast(images[0], sitk.sitkFloat32)
    for key in image.GetMetaDataKeys():  # 文件头的说明里可能带有患者信息
        image.EraseMetaData(key)
    return image


def _even(image):
    """层厚的影像上下方向只有二三十层，缩小以后没法配准，先补成 1 毫米"""
    if max(image.GetSpacing()) <= 1.5:
        return image
    size = [max(1, round(count * step)) for count, step in zip(image.GetSize(), image.GetSpacing())]
    return sitk.Resample(image, size, sitk.Transform(), sitk.sitkLinear, image.GetOrigin(), [1.] * 3, image.GetDirection(), 0.)


def _register(fixed, moving, start, levels):
    """:return: 从 fixed 到 moving 的刚性变换，以及不相似的程度，越小越像"""
    method = sitk.ImageRegistrationMethod()
    method.SetMetricAsMattesMutualInformation(50)
    method.SetMetricSamplingStrategy(method.REGULAR)
    method.SetMetricSamplingPercentagePerLevel([level[2] for level in levels])
    method.SetInterpolator(sitk.sitkLinear)
    method.SetOptimizerAsRegularStepGradientDescent(1., 1e-4, 200, relaxationFactor=.7)
    method.SetOptimizerScalesFromPhysicalShift()
    method.SetShrinkFactorsPerLevel([level[0] for level in levels])
    method.SetSmoothingSigmasPerLevel([level[1] for level in levels])
    method.SmoothingSigmasAreSpecifiedInPhysicalUnitsOn()
    method.SetInitialTransform(sitk.Euler3DTransform(start), inPlace=False)
    found = method.Execute(fixed, moving)
    if found.GetName() == "CompositeTransform":
        found = sitk.CompositeTransform(found).GetNthTransform(0)
    return sitk.Euler3DTransform(found), method.GetMetricValue()


def _align(fixed, moving, starts, what):
    """从几个位置起步做粗配准，选最像的再细配准。只从一个位置起步时，头位偏得多会停在错误的地方"""
    tries = []
    for start in starts:
        try:
            tries.append(_register(fixed, moving, start, COARSE))
        except RuntimeError:  # 两个影像完全没有重叠
            continue
    if not tries:
        raise InputError(f"{what}没有对齐成功，请检查它们是不是同一个人的头部影像")
    return _register(fixed, moving, min(tries, key=lambda one: one[1])[0], FINE)[0]


def _centred(fixed, moving):
    """两个影像的重心对在一起"""
    return sitk.Euler3DTransform(sitk.CenteredTransformInitializer(
        fixed, moving, sitk.Euler3DTransform(), sitk.CenteredTransformInitializerFilter.MOMENTS))


def align_to_reference(reference, moving, modal):
    """同一次检查的序列共用扫描仪的坐标，通常不动就差不多对齐；不是同一次的，从重心对齐开始"""
    still = _centred(reference, moving)
    still.SetTranslation([0.] * 3)
    return _align(reference, moving, (still, _centred(reference, moving)), f"{modal} 和 {REFERENCE} ")


def align_to_atlas(atlas, reference):
    starts = []
    for nod in (-20, 0, 20):  # 低头、抬头和歪头，单位是度
        for tilt in (-20, 0, 20):
            start = _centred(atlas, reference)
            start.SetRotation(np.radians(nod), 0., np.radians(tilt))
            starts.append(start)
    return _align(atlas, reference, starts, f"{REFERENCE} 和标准脑")


def standard_grid():
    """BraTS 数据统一的大小和位置"""
    grid = sitk.Image(*reversed(VOLUME_SHAPE), sitk.sitkFloat32)
    grid.SetOrigin((0., -239., 0.))
    return grid


def check(images, natives, transforms, brains):
    """
    明显不对时停下，不把错误的影像交给模型
    :param images: {模态: 对齐到标准脑、没有去颅骨的影像}
    :param brains: {模态: 各自找出的脑}
    :return: 写进记录的数值
    """
    brain = sitk.GetArrayViewFromImage(brains[REFERENCE]) > 0
    volume = float(brain.sum()) / 1000
    if not BRAIN_ML[0] <= volume <= BRAIN_ML[1]:
        raise InputError(f"去颅骨没有成功：找到的脑有 {volume:.0f} 毫升，正常成人约 1000 到 1700 毫升。请检查 {REFERENCE} 是不是完整的头部影像")
    if any(brain.take(edge, axis).any() for axis, edge in ((0, -1), (1, 0), (1, -1), (2, 0), (2, -1))):
        raise InputError("和标准脑没有对齐，有一部分脑在范围外面。请检查影像是不是头部")
    result = {"brainMl": round(volume)}
    for modal in MODALS:
        inside = sitk.Image(natives[modal].GetSize(), sitk.sitkUInt8) + 1
        inside.CopyInformation(natives[modal])
        inside = sitk.GetArrayFromImage(sitk.Resample(inside, images[modal], transforms[modal], sitk.sitkNearestNeighbor, 0)) > 0
        covered = float((inside & brain).sum() / brain.sum())
        # 只比较扫到的范围，少扫了几层不算没有对齐
        found, expected = (sitk.GetArrayViewFromImage(brains[modal]) > 0) & inside, brain & inside
        overlap = 2 * float((found & expected).sum()) / max(1, int(found.sum()) + int(expected.sum()))
        if covered < MIN_COVERED:
            raise InputError(f"{modal} 只扫到了 {covered:.0%} 的脑，不能用来分割")
        if overlap < MIN_OVERLAP:
            raise InputError(f"{modal} 和 {REFERENCE} 没有对齐，请检查它们是不是同一位患者、时间相近的影像")
        result[modal] = {"size": natives[modal].GetSize(), "spacing": [round(x, 3) for x in natives[modal].GetSpacing()],
                         "covered": round(covered, 3), "overlap": round(overlap, 3)}
        if covered < .98:
            logger.warning("%s 只扫到了 %.0f%% 的脑，没扫到的地方结果不可靠", modal, covered * 100)
        if max(natives[modal].GetSpacing()) > THICK:
            logger.warning("%s 每 %.1f 毫米才有一层，小病灶可能看不到", modal, max(natives[modal].GetSpacing()))
    return result


def draw(images, brain):
    """检查图：四种影像在同一位置的三个切面，青色是找出的脑的边缘。四列的边缘都贴合，才算对齐"""
    outline = sitk.GetArrayFromImage(sitk.BinaryContour(brain, fullyConnected=True)) > 0
    middle = [int(round(float(index.mean()))) for index in np.nonzero(sitk.GetArrayViewFromImage(brain))]
    depth, height, width = VOLUME_SHAPE
    sheet = Image.new("RGB", (width * len(MODALS), height + depth * 2))
    pen = ImageDraw.Draw(sheet)
    for column, modal in enumerate(MODALS):
        volume = sitk.GetArrayFromImage(images[modal])
        gray = (np.clip(volume / max(1e-6, np.percentile(volume, 99.7)), 0, 1) * 255).astype(np.uint8)
        top = 0
        for axis in range(3):  # 轴位、冠状位、矢状位。后两个上下翻转，头顶朝上
            view, edge = gray.take(middle[axis], axis), outline.take(middle[axis], axis)
            view, edge = (view, edge) if axis == 0 else (view[::-1], edge[::-1])
            picture = np.repeat(view[..., None], 3, -1)
            picture[edge] = (0, 220, 220)
            sheet.paste(Image.fromarray(picture), (width * column, top))
            top += view.shape[0]
        pen.text((width * column + 6, 4), modal, fill=(255, 255, 255))
    return sheet


def _compact(image, brain):
    """去掉脑以外的部分，存成和 BraTS 一样的 int16。数值太大或太小时先换算，分割时会重新标准化，不影响结果"""
    image = sitk.Mask(sitk.Clamp(image, lowerBound=0), brain)
    peak = float(sitk.GetArrayViewFromImage(image).max())
    if peak <= 0:
        raise InputError("影像是空白的，没有可以分割的内容")
    if not 255 <= peak <= 32767:
        image = image * (4000 / peak)
    return sitk.Cast(sitk.Round(image), sitk.sitkInt16)


def run(folder, device, on_progress):
    """
    处理一个病例。原片最后才删，中途失败或服务重启都可以重新开始
    :param folder: 病例文件夹，里面的 dicom 有四个文件夹，名字是 MODALS
    :param device: torch.device
    :param on_progress: 参数是阶段：converting、aligning、stripping
    """
    check_installed()
    check_device(device)
    folder = Path(folder)
    source, native = folder / DICOM_DIR, folder / NATIVE_DIR
    missing = [modal for modal in MODALS if not (source / modal).is_dir()]
    if missing:
        raise InputError("缺少 " + "、".join(missing) + " 的 DICOM，请重新导入")
    shutil.rmtree(native, ignore_errors=True)
    native.mkdir()

    on_progress("converting")
    natives = {modal: convert(source / modal, modal) for modal in MODALS}

    on_progress("aligning")
    reference, atlas = _even(natives[REFERENCE]), sitk.ReadImage(str(ATLAS), sitk.sitkFloat32)
    try:
        to_reference = {modal: align_to_reference(reference, _even(natives[modal]), modal) for modal in OTHERS}
        to_atlas = align_to_atlas(atlas, reference)
    except RuntimeError as error:
        raise InputError("四种影像没有对齐成功，请检查它们是不是同一个人的头部影像") from error
    # 后加入的先执行：标准脑 -> T1c -> 这种模态
    transforms = {modal: sitk.CompositeTransform([to_reference[modal], to_atlas] if modal in to_reference else [to_atlas]) for modal in MODALS}
    grid = standard_grid()
    images = {modal: sitk.Resample(natives[modal], grid, transforms[modal], sitk.sitkLinear, 0.) for modal in MODALS}

    on_progress("stripping")
    predictor = hdbet.load(device)
    brains = {modal: hdbet.brain_mask(predictor, images[modal], quick=modal != REFERENCE) for modal in MODALS}
    brain = brains[REFERENCE]
    draw(images, brain).save(native / "check.png")  # 检查不通过时，靠它看出问题在哪
    record = check(images, natives, transforms, brains)

    for modal in MODALS:
        sitk.WriteImage(natives[modal], str(native / f"{modal}.nii.gz"), useCompression=True)
        sitk.WriteTransform(transforms[modal], str(native / f"{modal}.tfm"))  # 从标准脑到原片
        sitk.WriteImage(_compact(images[modal], brain), str(native / f"{modal}.mha"), useCompression=True)
    (native / "record.json").write_text(json.dumps(record, ensure_ascii=False, indent=1), encoding="utf-8")
    for modal in MODALS:
        os.replace(native / f"{modal}.mha", folder / f"{modal}.mha")
    shutil.rmtree(source)
    logger.info("预处理完成：%s", record)
