"""演示模式：不连 MySQL，用临时的数据库和影像目录，启动时放进内置的病例，停止后全部删除，不会碰到真实的病例。
访客只能查看和分割，不能导入、修改和删除"""
import re
import shutil
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from sqlalchemy import delete, select

from app import cases, db
from app.config import ROOT
from app.jobs import Job, save_result
from app.routers.patients import PatientIn
from app.security import hash_password
from app.storage import RESULT_FILE
from data_loader.volumes import MODALS

CASE = ROOT / "demo"  # 一位真实患者的公开影像，出处见里面的 README.md

PRACTICE = "UPENN-GBM-00002 练习"  # 留给访客分割的病例
KEEP = 3  # 练习病例的分割结果保留最近几个

# 除了读取，只开放登录、列表和分割。其余的接口都拒绝，包括以后新增的
OPEN = re.compile(r"/api/(auth/login|user/doctor-info/list(/.*)?|user/patient/list/.*|tumor/segment/\d+)")

# 页面会自动填好，访客共用
ACCOUNT = {"username": "100001", "password": "brainu-demo"}

DOCTORS = (
    {"doctor_id": 100001, "doctor_name": "周明远", "doctor_phone": "13800000001", "doctor_email": "zhou@example.com", "doctor_office": "影像科", "status": 1},
    {"doctor_id": 100002, "doctor_name": "林知夏", "doctor_phone": "13800000002", "doctor_email": "lin@example.com", "doctor_office": "影像科", "status": 1},
    {"doctor_id": 100003, "doctor_name": "陈立", "doctor_phone": "13800000003", "doctor_email": "chen@example.com", "doctor_office": "神经外科", "status": 0},
)


@contextmanager
def sandbox(settings):
    """
    临时文件夹放在影像目录里，而不是系统的临时目录：那里可能很小，也可能被系统定期清理
    :return: 演示用的数据库地址
    """
    settings.brainu_upload_dir.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="demo-", dir=settings.brainu_upload_dir, ignore_cleanup_errors=True) as folder:
        original, settings.brainu_upload_dir = settings.brainu_upload_dir, Path(folder)
        try:
            yield f"sqlite:///{folder}/demo.db"
        finally:
            settings.brainu_upload_dir = original


def allows(method, path):
    return method in ("GET", "HEAD", "OPTIONS") or OPEN.fullmatch(path) is not None


def fill(engine):
    """一个分割好的病例，直接能看；一个待分割的，可以试着分割"""
    db.Base.metadata.create_all(engine)
    password = hash_password(ACCOUNT["password"])
    with db.Session.begin() as session:
        session.add_all(db.Doctor(**doctor, password=password) for doctor in DOCTORS)
    _add(PRACTICE, MODALS)
    number, folder = _add("UPENN-GBM-00002", (*MODALS, Path(RESULT_FILE).stem))
    # 切片和 3D 影像在第一次查看时从 result.mha 生成
    save_result(Job(number, "UPENN-GBM-00002", ACCOUNT["username"], str(folder)))


def refill():
    """练习病例分割完后换一个新的，下一位访客还能分割。旧的结果只留几个，不会一直占用磁盘"""
    with db.Session() as session:
        waiting = session.scalar(select(db.Patient.id).where(db.Patient.patient_name == PRACTICE, db.Patient.is_handle == 0))
        old = session.scalars(select(db.Patient.id).where(db.Patient.patient_name == PRACTICE, db.Patient.is_handle == 1)
                              .order_by(db.Patient.update_time.desc(), db.Patient.id.desc()).offset(KEEP).limit(100)).all()
        folders = session.scalars(select(db.BrainFile.upload_path).where(db.BrainFile.patient_id.in_(old))).all()
    if waiting is None:
        _add(PRACTICE, MODALS)
    with db.Session.begin() as session:
        session.execute(delete(db.Patient).where(db.Patient.id.in_(old)))
        for table in (db.BrainFile, db.Notice):
            session.execute(delete(table).where(table.patient_id.in_(old)))
    for folder in folders:
        shutil.rmtree(folder, ignore_errors=True)


def _add(name, files):
    def save(folder):
        for file in files:
            shutil.copyfile(CASE / f"{file}.mha", folder / f"{file}.mha")

    return cases.create(PatientIn(patient_name=name, patient_age=61, patient_gender=0), save)
