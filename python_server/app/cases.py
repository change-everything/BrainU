"""新建病例：页面上传和命令行导入共用"""
import shutil
import uuid

from app.config import get_settings
from app.db import BrainFile, Notice, Patient, Session, now
from app.storage import StorageError


def create(patient, save):
    """
    保存影像并登记病例，出现在“待分割”里。中途失败时不留下文件
    :param patient: PatientIn
    :param save: 把影像写进病例文件夹的函数，参数是这个文件夹
    :return: 病例号、病例文件夹
    """
    folder = get_settings().brainu_upload_dir / uuid.uuid4().hex  # 名字不含患者信息
    try:
        folder.mkdir(parents=True)
        save(folder)
        return _register(patient, folder), folder
    except BaseException as error:  # 包括命令行里中途按 Ctrl+C
        shutil.rmtree(folder, ignore_errors=True)
        if isinstance(error, OSError):
            raise StorageError("影像文件没有保存成功，请检查服务器影像目录的权限和剩余空间") from error
        raise


def _register(patient, folder):
    with Session.begin() as session:
        row = Patient(**patient.model_dump(), is_handle=0, create_time=now())
        session.add(row)
        session.flush()
        session.add(BrainFile(file_id=folder.name, upload_path=str(folder), patient_id=row.id, create_time=now()))
        session.add(Notice(context=f"您有新患者等待处理:【{row.patient_name}】", patient_id=row.id, is_handle=0, create_time=now()))
        return row.id
