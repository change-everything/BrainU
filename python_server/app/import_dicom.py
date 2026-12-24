"""
从命令行导入医院导出的 DICOM：
    python -m app.import_dicom 文件夹 --list     只列出里面的序列，不导入
    python -m app.import_dicom 文件夹            确认后导入，病例出现在“待分割”里
"""
import argparse
import shutil
import sys
import unicodedata
from pathlib import Path

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app import cases, db, preprocess
from app.config import get_settings
from app.routers.patients import PatientIn
from app.storage import DICOM_DIR, StorageError
from data_loader.volumes import MODALS, InputError

COLUMNS = ("序号", "序列名", "张数", "层厚", "TR", "TE", "TI", "造影剂", "识别为")
FIELDS = {"patient_name": "姓名", "patient_age": "年龄", "patient_gender": "性别", "patient_phone": "电话", "patient_idcard": "身份证号"}


def _width(text):
    """中文在终端里占两格"""
    return sum(2 if unicodedata.east_asian_width(char) in "WF" else 1 for char in text)


def show(series):
    rows = [COLUMNS] + [(str(i), one.name[:40], str(one.images), *("" if x is None else f"{x:g}" for x in (one.thickness, one.tr, one.te, one.ti)),
                         one.contrast, one.modal or "") for i, one in enumerate(series, 1)]
    widths = [max(_width(row[column]) for row in rows) for column in range(len(COLUMNS))]
    for row in rows:
        print("  ".join(cell + " " * (width - _width(cell)) for cell, width in zip(row, widths)).rstrip())


def copy(chosen, folder):
    """复制到病例文件夹，每种模态一个文件夹。换成编号当文件名，原来的名字里可能带有患者信息"""
    for modal, one in chosen.items():
        target = folder / DICOM_DIR / modal
        target.mkdir(parents=True)
        for i, file in enumerate(one.files):
            shutil.copyfile(file, target / f"{i:05d}.dcm")


def read_patient(args, chosen):
    """没有指定的内容从 DICOM 里读"""
    info = dict(chosen[preprocess.REFERENCE].patient)
    given = {"patient_name": args.name, "patient_age": args.age, "patient_phone": args.phone, "patient_idcard": args.idcard,
             "patient_gender": args.gender and {"男": 1, "女": 0}[args.gender]}
    info.update({key: value for key, value in given.items() if value is not None})
    if not info["patient_name"]:
        raise InputError("DICOM 里没有患者姓名，请用 --name 填写")
    try:
        return PatientIn(**info)
    except ValidationError as error:
        names = dict.fromkeys(FIELDS.get(str(item["loc"][-1]), str(item["loc"][-1])) for item in error.errors())
        raise InputError("这些内容格式不对：" + "、".join(names)) from error


def parse(argv):
    parser = argparse.ArgumentParser(prog="python -m app.import_dicom", description="导入医院导出的 DICOM 文件夹")
    parser.add_argument("folder", type=Path, help="DICOM 文件夹，可以有任意层子文件夹")
    parser.add_argument("--list", action="store_true", help="只列出序列，不导入")
    parser.add_argument("-y", "--yes", action="store_true", help="不询问，直接导入。有多个序列都像同一种模态时仍要指定")
    for modal in MODALS:
        parser.add_argument(f"--{modal.lower()}", type=int, metavar="序号", dest=modal, help=f"哪个序列是 {modal}，不填时自动识别")
    parser.add_argument("--name", help="患者姓名，不填时从 DICOM 读取")
    parser.add_argument("--age", type=int, help="年龄")
    parser.add_argument("--gender", choices=("男", "女"), help="性别")
    parser.add_argument("--phone", help="电话")
    parser.add_argument("--idcard", help="身份证号")
    return parser.parse_args(argv)


def run(args):
    from app import dicom

    if not args.folder.is_dir():
        raise InputError(f"找不到文件夹 {args.folder}")
    series = dicom.read_folder(args.folder)
    show(series)
    if args.list:
        return None
    chosen, others = dicom.choose(series, {modal: getattr(args, modal) for modal in MODALS})
    patient = read_patient(args, chosen)

    print("\n将要导入：")
    for modal, one in chosen.items():
        more = "，".join(map(str, others.get(modal, ())))
        print(f"  {modal:<5} 序号 {series.index(one) + 1}，{one.name}" + (f"（{more} 也像 {modal}）" if more else ""))
    gender = {1: "男", 0: "女"}.get(patient.patient_gender, "性别未填")
    print(f"  患者  {patient.patient_name}，{gender}，" + ("年龄未填" if patient.patient_age is None else f"{patient.patient_age} 岁"))
    dates = {one.date for one in chosen.values()}
    if len(dates) > 1:
        print("  注意：这四个序列不是同一天扫描的")
    if args.yes and others:
        raise InputError("有多个序列都像 " + "、".join(others) + "，用了 --yes 时请明确指定，例如 " + " ".join(
            f"--{modal.lower()} {series.index(chosen[modal]) + 1}" for modal in others))
    if not args.yes and input("\n确认导入？输入 y 继续：").strip().lower() != "y":
        print("没有导入")
        return None

    db.connect(get_settings().database_url)
    number, _ = cases.create(patient, lambda folder: copy(chosen, folder))
    print(f"已导入，病例号 {number}。在页面的“待分割”里开始分割，第一次要多花一两分钟处理 DICOM")
    try:
        preprocess.check_installed()
    except InputError as problem:
        print(f"注意：现在还不能分割。{problem}")
    return number


def main(argv=None):
    args = parse(argv)
    try:
        run(args)
    except (InputError, StorageError) as error:
        sys.exit(f"没有导入：{error}")
    except SQLAlchemyError as error:
        sys.exit(f"没有导入：数据库连接或写入失败，请检查 MySQL 和 .env（{type(error).__name__}）")
    except ModuleNotFoundError as error:
        if error.name != "pydicom":
            raise
        sys.exit("没有安装处理 DICOM 的组件，请先运行 pip install -r requirements-dicom.txt")
    except (KeyboardInterrupt, EOFError):
        sys.exit("\n没有导入")


if __name__ == "__main__":
    main()
