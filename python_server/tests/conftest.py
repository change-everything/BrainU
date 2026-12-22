"""测试用内存里的 SQLite 代替 MySQL，用假的推理进程，不需要启动任何服务"""
import os
from datetime import datetime
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

os.environ.update(MYSQL_USER="test", MYSQL_PASSWORD="test", BRAINU_JWT_SECRET="test-only-" + "0" * 32)

from fastapi.testclient import TestClient  # noqa: E402

from app import db  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402
from app.security import create_token  # noqa: E402
from app.worker import SegmentationFailed  # noqa: E402

BIG_ID = 1870000000000000123  # 旧数据的病例号超出 JavaScript 的安全整数


class FakeWorker:
    """按 script 依次发出进度，存一张切片，再正常结束或失败"""

    def __init__(self):
        self.script = [("predicting", 87, 155)]
        self.error = None
        self.gate = None
        self.tasks = []

    def run(self, task, on_progress):
        self.tasks.append(task)
        for step in self.script:
            on_progress(*step)
        target = Path(task[3], "se", "image_80.png")
        target.parent.mkdir(parents=True)
        target.write_bytes(b"png of " + task[3].encode())
        if self.gate:
            self.gate.wait(5)
        if self.error:
            raise self.error

    def stop(self):
        pass


@pytest.fixture
def client(tmp_path, monkeypatch):
    def connect(url):
        engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        db.Base.metadata.create_all(engine)
        db.Session.configure(bind=engine)
        return engine

    monkeypatch.setattr(db, "connect", connect)
    monkeypatch.setattr(get_settings(), "brainu_upload_dir", tmp_path / "uploads")
    with TestClient(app) as test_client:
        weights = tmp_path / "weights.pth"
        weights.write_bytes(b"weights")
        with db.Session.begin() as session:
            session.add_all([
                db.Doctor(doctor_id=10001, doctor_name="测试医生", doctor_office="影像科", password="plain-old", status=1),
                db.Doctor(doctor_id=10002, doctor_name="林医生", doctor_office="神经外科", password="plain-old", status=0),
                db.Model(id=1, model_name="多模态", model_path=str(weights)),
                db.Model(id=2, model_name="路径不对", model_path=str(tmp_path / "none.pth")),
                db.Patient(id=BIG_ID, patient_name="待处理", patient_age=33, is_handle=0, create_time=datetime(2026, 1, 5, 9)),
                db.Notice(context="您有新患者等待处理:【待处理】", patient_id=BIG_ID, create_time=datetime(2026, 1, 5, 9)),
                *(db.Patient(id=i, patient_name=f"旧病例{i}", is_handle=1, handle_by="10001" if i % 2 else "10002", img_path=f"resultEnv/{i}",
                             create_time=datetime(2026, 1, 1, i), update_time=datetime(2026, 1, 2, i)) for i in range(1, 13)),
            ])
        test_client.app.state.jobs.worker = FakeWorker()
        test_client.headers["Authorization"] = "Bearer " + create_token(10001)
        yield test_client


@pytest.fixture
def worker(client):
    return client.app.state.jobs.worker


__all__ = ["BIG_ID", "SegmentationFailed"]
