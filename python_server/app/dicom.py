"""读取医院导出的 DICOM 文件夹：按序列分组，根据扫描参数猜出每个序列是哪种模态。只读文件头"""
import os
import re
from collections import defaultdict
from dataclasses import dataclass, field

import pydicom
from pydicom.errors import InvalidDicomError

from data_loader.volumes import MODALS, InputError

MIN_IMAGES = 10  # 比这还少的是定位像或截图，拼不成整个脑

TAGS = ["SpecificCharacterSet", "Modality", "ImageType", "SOPInstanceUID", "SeriesInstanceUID", "SeriesNumber", "SeriesDescription",
        "ProtocolName", "StudyDate", "RepetitionTime", "EchoTime", "InversionTime", "ContrastBolusAgent", "SliceThickness",
        "ImageOrientationPatient", "NumberOfFrames", "Rows", "PatientID", "PatientName", "PatientSex", "PatientAge"]

# 不是普通结构像的序列：定位、弥散、磁敏感、灌注、血管、波谱、功能，以及投影和减影后的图
OTHER = re.compile(r"\bloc\b|localizer|scout|survey|dwi|diff|\badc|_adc|trace|dti|mddw|swi|swan|t2\*|t2star|hemo|\bgre\b|perf|pwi|dsc|\bdce|\basl|pcasl"
                   r"|tof|mra\b|mrv|angio|mrs|spectr|bold|fmri|\bmip|_mip|minip|\bsub\b|subtract|定位|弥散|扩散|灌注|血管|波谱|减影")
PLAIN = re.compile(r"\bpre|_pre|without|w/o|non[- ]?con|平扫")
ENHANCED = re.compile(r"\+ ?c\b|\bc ?\+|gd|gad|post(?!erior)|contrast|(?<![a-z])ce(?![a-z])|t1c|增强|强化")
T1_NAMES = re.compile(r"t1|mp-?rage|bravo|spgr|vibe")


@dataclass
class Series:
    files: list = field(default_factory=list)
    images: int = 0
    number: str = ""
    name: str = ""
    words: str = ""  # 序列名和协议名，用来识别模态
    date: str = ""
    tr: float | None = None
    te: float | None = None
    ti: float | None = None
    thickness: float | None = None
    axial: bool = False
    contrast: str = ""  # 造影剂的名称。增强后扫的 T2、Flair 也会有，不能只凭它认定 T1c
    kind: str = ""  # ImageType
    patient_id: str = ""
    patient: dict = field(default_factory=dict)  # 可以自动填写的姓名、年龄、性别

    @property
    def modal(self):
        return modal_of(self)


def modal_of(series):
    """:return: Flair、T1、T1c 或 T2，认不出来时为 None。优先看序列名，名字里没写时看扫描参数"""
    name, tr, te, ti = (series.words or series.name).lower(), series.tr or 0, series.te or 0, series.ti or 0
    if OTHER.search(name) or re.search(r"PROJECTION|MIP|ADC|DIFFUSION|SUBTRACT", series.kind.upper()) or series.images < MIN_IMAGES:
        return None
    # T1 Flair 名字里也有 flair，但反转时间短、回波时间短，看起来是 T1
    dark_fluid = "flair" in name or "dark" in name or not re.search(r"t[12]", name) and ti >= 1700 and te >= 70
    if dark_fluid and not ("t1" in name or 0 < ti < 1400 and te < 40):
        return "Flair"
    if T1_NAMES.search(name) or dark_fluid or "t2" not in name and 0 < te <= 20 and (0 < tr <= 1000 or 400 <= ti <= 1400):
        if PLAIN.search(name):
            return "T1"
        return "T1c" if ENHANCED.search(name) or series.contrast else "T1"
    if "t2" in name or tr >= 2000 and te >= 70 and not ti:
        return "T2"
    return None


def _number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _text(value):
    """很多国内设备用 GBK 写中文，但没有注明，读出来是乱码。能还原成汉字时还原"""
    value = str(value or "").strip()
    if value.isascii() or re.search(r"[\u4e00-\u9fff]", value):
        return value
    for encoding in ("utf-8", "gb18030"):
        try:
            fixed = value.encode("latin1").decode(encoding)
        except UnicodeError:
            continue
        if re.search(r"[\u4e00-\u9fff]", fixed):
            return fixed
    return value


def _patient(header):
    name = header.get("PatientName")
    age = re.fullmatch(r"(\d+)([YMWD])", str(header.get("PatientAge") or "").strip().upper())
    return {"patient_name": (_text(name.ideographic or name.alphabetic).replace("^", " ").strip() if name else ""),
            "patient_age": (int(age[1]) if age[2] == "Y" else 0) if age else None,
            "patient_gender": {"M": 1, "F": 0}.get(str(header.get("PatientSex") or "").strip().upper())}


def _is_axial(orientation):
    """层面的法线主要朝上下方向"""
    if not orientation or len(orientation) != 6:
        return False
    a, b = [float(x) for x in orientation[:3]], [float(x) for x in orientation[3:]]
    return abs(a[0] * b[1] - a[1] * b[0]) > .7


def read_folder(folder):
    """
    :param folder: 医院导出的文件夹，可以有任意层子文件夹，文件不需要后缀
    :return: Series 的列表，按序列号排列
    """
    found, seen = defaultdict(Series), set()
    for root, _, names in os.walk(folder):
        for name in sorted(names):
            path = os.path.join(root, name)
            try:
                header = pydicom.dcmread(path, stop_before_pixels=True, specific_tags=TAGS)
            except (InvalidDicomError, OSError, EOFError, ValueError):
                continue  # 光盘里常带有阅片程序和说明文件
            instance = header.get("SOPInstanceUID")
            if header.get("Modality") != "MR" or not header.get("Rows") or instance in seen:
                continue
            seen.add(instance)
            # 双回波序列把 T2 和质子像放在一起，按回波时间分开
            series = found[header.get("SeriesInstanceUID"), str(header.get("EchoTime"))]
            if not series.files:
                series.number = str(header.get("SeriesNumber") or "")
                words = [_text(header.get(tag)) for tag in ("SeriesDescription", "ProtocolName")]
                series.name, series.words = words[0] or words[1], " ".join(words)
                series.date = str(header.get("StudyDate") or "")
                series.tr, series.te, series.ti, series.thickness = (_number(header.get(tag)) for tag in (
                    "RepetitionTime", "EchoTime", "InversionTime", "SliceThickness"))
                series.axial = _is_axial(header.get("ImageOrientationPatient"))
                series.contrast = "" if str(header.get("ContrastBolusAgent") or "").strip().lower() in ("", "none", "no", "n") else "有"
                series.kind = "\\".join(header.get("ImageType") or [])
                series.patient_id, series.patient = str(header.get("PatientID") or ""), _patient(header)
            series.files.append(path)
            series.images += int(header.get("NumberOfFrames") or 1)
    if not found:
        raise InputError("这个文件夹里没有核磁共振的 DICOM 文件")
    return sorted(found.values(), key=lambda one: (one.date, _number(one.number) or 0, one.name))


def suggest(series):
    """
    :return: {模态: 最合适的 Series}，以及 {模态: [也像这种模态的其他 Series]}，认不出的模态不在里面
    """
    chosen, others = {}, {}
    for modal in MODALS:
        # 层越薄，重采样后越清楚；一样厚时优先轴位
        alike = sorted((one for one in series if one.modal == modal), key=lambda one: (one.thickness or 99, not one.axial, -one.images))
        if alike:
            chosen[modal], others[modal] = alike[0], alike[1:]
    return chosen, others


def choose(series, wanted=None):
    """
    :param series: read_folder 的结果
    :param wanted: {模态: 序号}，从 1 开始，由使用者指定，其余自动选择
    :return: {模态: Series}，以及 {模态: [也像这种模态的其他序号]}
    """
    chosen, others = suggest(series)
    for modal, number in (wanted or {}).items():
        if number is None:
            continue
        if not 1 <= number <= len(series):
            raise InputError(f"没有序号 {number}，{modal} 只能选 1 到 {len(series)}")
        chosen[modal], others[modal] = series[number - 1], []
    missing = [modal for modal in MODALS if modal not in chosen]
    if missing:
        raise InputError("没有认出 " + "、".join(missing) + "。四种影像都要有；如果列表里其实有，请指定它的序号")
    if len({id(one) for one in chosen.values()}) < len(MODALS):
        raise InputError("同一个序列不能当成两种模态")
    check_same_patient(chosen.values())
    return {modal: chosen[modal] for modal in MODALS}, {modal: [series.index(one) + 1 for one in others[modal]] for modal in MODALS if others[modal]}


def check_same_patient(series):
    if len({one.patient_id for one in series}) > 1:
        raise InputError("选中的序列不是同一位患者的，请检查文件夹")


def check_saved(folder):
    """
    页面上传以后再核对一遍，不依赖浏览器里的判断
    :param folder: 里面每种模态一个文件夹
    """
    saved = []
    for modal in MODALS:
        try:
            series = read_folder(folder / modal)
        except InputError:
            series = []
        if sum(len(one.files) for one in series) != len(os.listdir(folder / modal)):
            raise InputError(f"{modal} 里有重复的，或者不是核磁共振的 DICOM 文件，请重新选择文件夹")
        saved += series
    check_same_patient(saved)
