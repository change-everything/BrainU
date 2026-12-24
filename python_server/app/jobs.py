"""
分割任务。同一时间只处理一个病例，进度保存在内存里：服务重启后任务消失，病例仍是待分割，重新开始即可。
因此后端只能用一个进程运行，不能给 uvicorn 加 --workers。
"""
import logging
import time
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from threading import Lock, Thread

from sqlalchemy import update

from app import storage
from app.api import ApiError
from app.db import Notice, Patient, Session, now
from app.worker import SegmentationFailed, Worker

KEEP = 50  # 保留最近的任务，供页面查询结果

logger = logging.getLogger("brainu.jobs")


@dataclass
class Job:
    patient_id: int
    patient_name: str
    doctor_id: str
    upload_path: str
    id: str = field(default_factory=lambda: uuid.uuid4().hex)
    status: str = "running"  # running、done、failed
    dicom: bool = False  # 要先处理 DICOM，比平时多几个阶段
    stage: str = ""  # loading、predicting，处理 DICOM 时前面还有 converting、aligning、stripping
    error: str = ""
    started: float = field(default_factory=time.monotonic)

    def __post_init__(self):
        self.stage = self.stage or ("converting" if self.dicom else "loading")

    @property
    def slices(self):
        return storage.new_root(self.upload_path, self.id)

    def view(self):
        return {"id": self.id, "patientId": str(self.patient_id), "patientName": self.patient_name,
                "status": self.status, "dicom": self.dicom, "stage": self.stage, "error": self.error,
                "elapsed": int((time.monotonic() - self.started) * 1000)}


class Jobs:
    def __init__(self, worker=None, on_done=None):
        """:param on_done: 每次分割成功后调用，在页面看到完成之前"""
        self.worker = worker or Worker()
        self._on_done = on_done
        self._jobs = OrderedDict()
        self._current = None
        self._lock = Lock()

    def start(self, job):
        with self._lock:
            if self._current is not None:
                raise ApiError(f"正在分割{self._current.patient_name}的影像，完成后才能开始下一个")
            self._current = self._jobs[job.id] = job
            while len(self._jobs) > KEEP:
                self._jobs.popitem(last=False)
        task = (job.upload_path, str(storage.folder_of(job.slices)))
        Thread(target=self._run, args=(job, task), daemon=True, name="brainu-job").start()

    def get(self, job_id):
        return self._jobs.get(job_id)

    def current(self):
        return self._current

    def _run(self, job, task):
        status = "failed"
        try:
            job.error = self._execute(job, task)
            status = "failed" if job.error else "done"
        finally:
            with self._lock:
                self._current = None
            job.status = status  # 放在最后：页面看到结束时，已经可以开始下一个

    def _execute(self, job, task):
        """:return: 失败原因，成功时为空字符串"""
        def on_progress(stage):
            job.stage = stage

        try:
            self.worker.run(task, on_progress)
            save_result(job)
        except Exception as error:
            storage.discard(job.slices)
            if isinstance(error, SegmentationFailed):
                return str(error)
            logger.exception("任务出错")
            return "分割结果没有保存，请查看后端日志"
        storage.discard_older(job.slices)
        if self._on_done:
            try:
                self._on_done()
            except Exception:
                logger.exception("分割已完成，后续处理出错")
        return ""


def save_result(job):
    # 只更新分割相关的字段，不覆盖推理期间对患者信息的修改
    with Session.begin() as session:
        updated = session.execute(update(Patient).where(Patient.id == job.patient_id).values(
            is_handle=1, handle_by=job.doctor_id, img_path=job.slices, update_time=now()))
        if not updated.rowcount:
            raise SegmentationFailed("分割完成了，但这个病例已被删除")
        session.execute(update(Notice).where(Notice.patient_id == job.patient_id).values(is_handle=1))
