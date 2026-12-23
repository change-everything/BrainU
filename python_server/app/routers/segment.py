import shutil
import uuid
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Form, Request, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select

from app import stats, storage, surfaces
from app.api import ApiError, ok
from app.config import get_settings
from app.db import BrainFile, Model, Notice, Patient, Session, now
from app.jobs import Job
from app.routers.patients import PatientIn
from data_loader.volumes import InputError

router = APIRouter(prefix="/tumor/segment", tags=["影像"])


def _base_name(filename):
    """选择文件夹上传时，文件名可能带有目录"""
    name = (filename or "").replace("\\", "/").rsplit("/", 1)[-1]
    if name in ("", ".", ".."):
        raise ApiError("有文件缺少文件名，请重新选择文件夹")
    return name


@router.post("/upload")
def upload(files: list[UploadFile], patient_info: Annotated[str, Form(alias="patientInfo")]):
    patient = PatientIn.model_validate_json(patient_info)
    names = [_base_name(file.filename) for file in files]
    file_id = uuid.uuid4().hex
    folder = get_settings().brainu_upload_dir / file_id
    try:
        folder.mkdir(parents=True)
        for name, file in zip(names, files):
            with open(folder / name, "wb") as target:
                shutil.copyfileobj(file.file, target, 1024 * 1024)
    except OSError as error:
        shutil.rmtree(folder, ignore_errors=True)
        raise ApiError("影像文件没有保存成功，请检查服务器影像目录的权限和剩余空间") from error

    try:
        with Session.begin() as session:
            row = Patient(**patient.model_dump(), is_handle=0, create_time=now())
            session.add(row)
            session.flush()
            session.add(BrainFile(file_id=file_id, upload_path=str(folder), patient_id=row.id, create_time=now()))
            session.add(Notice(context=f"您有新患者等待处理:【{row.patient_name}】", patient_id=row.id, is_handle=0, create_time=now()))
    except Exception:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    return ok(str(folder))


@router.get("/jobs/current")
def current_job(request: Request):
    """正在进行的任务，没有时为 null。页面刷新后用它接着显示进度"""
    job = request.app.state.jobs.current()
    return ok(job and job.view())


@router.get("/jobs/{job_id}")
def get_job(job_id: str, request: Request):
    job = request.app.state.jobs.get(job_id)
    if job is None:
        raise ApiError("后端重启过，这次分割已中断，请重新开始")
    return ok(job.view())


@router.post("/{model_id}/{patient_id}")
def start_segment(model_id: int, patient_id: int, request: Request):
    with Session() as session:
        patient = session.get(Patient, patient_id)
        file = session.scalar(select(BrainFile).where(BrainFile.patient_id == patient_id))
        model = session.get(Model, model_id)
    if patient is None or file is None:
        raise ApiError("没有找到这个病例的影像文件，请重新导入")
    if model is None:
        raise ApiError("没有找到所选的模型，请刷新后重新选择")
    if not Path(model.model_path).is_file():
        raise ApiError("服务器上找不到权重文件，请在“模型”页检查路径")
    if not Path(file.upload_path).is_dir():
        raise ApiError("服务器上找不到这个病例的影像文件夹，请重新导入")
    job = Job(patient_id, patient.patient_name, model_id, request.state.doctor_id, file.upload_path)
    request.app.state.jobs.start(job, model.model_path, model.model_name)
    return ok(job.view())


@router.get("/slices/{patient_id}/{version}/{layer}/{view}/{index}", response_class=FileResponse)
def get_slice(patient_id: int, version: str, layer: Literal["result", "original"], view: Literal["se", "seFont", "seSide"], index: int):
    """一张切片。layer 是 result（叠加分割结果）或 original，view 是 se（轴位）、seFont（冠状位）或 seSide（矢状位）"""
    # 地址不带 .png：Nginx 常把图片后缀当成静态文件处理，不会转到后端
    with Session() as session:
        root = session.scalar(select(Patient.img_path).where(Patient.id == patient_id))
    # 只用数据库里的路径，地址里的 version 仅用来核对
    file = storage.slice_file(root, layer, view, index) if root and root.rsplit("/", 1)[-1] == version else None
    if file is None or not file.is_file():
        raise ApiError("服务器上没有这张切片，请刷新后重试。仍然没有时，请联系管理员重新生成切片")
    return FileResponse(file, media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})


def _find_case(patient_id, version):
    """:return: 切片文件夹、病例文件夹"""
    with Session() as session:
        root, upload_path = session.execute(
            select(Patient.img_path, BrainFile.upload_path).join(BrainFile, BrainFile.patient_id == Patient.id, isouter=True)
            .where(Patient.id == patient_id)).one_or_none() or (None, None)
    if not root or root.rsplit("/", 1)[-1] != version or not storage.folder_of(root).is_dir():
        raise ApiError("服务器上没有这个病例的切片，请刷新后重试")
    return root, upload_path


@router.get("/slices/{patient_id}/{version}/stats")
def get_stats(patient_id: int, version: str, response: Response):
    """肿瘤各区域的体积（毫升）和三个方向上每一层的面积（平方厘米）。第一次读取时计算"""
    root, upload_path = _find_case(patient_id, version)
    try:
        result = stats.find_or_measure(root, upload_path)
    except InputError as error:
        raise ApiError(str(error)) from error
    response.headers["Cache-Control"] = "private, max-age=3600"
    return ok(result)


@router.get("/slices/{patient_id}/{version}/surfaces", response_class=FileResponse)
def get_surfaces(patient_id: int, version: str):
    """脑和肿瘤的 3D 模型，GLB 格式。第一次读取时生成，需要几秒"""
    root, upload_path = _find_case(patient_id, version)
    try:
        file = surfaces.find_or_build(root, upload_path)
    except (InputError, storage.StorageError) as error:
        raise ApiError(str(error)) from error
    return FileResponse(file, media_type="model/gltf-binary", headers={"Cache-Control": "private, max-age=3600"})


@router.get("/downloadTumor")
def download_result(patientId: int):
    with Session() as session:
        file = session.scalar(select(BrainFile).where(BrainFile.patient_id == patientId))
    result = file and Path(file.upload_path) / storage.RESULT_FILE
    if not result or not result.is_file():
        raise ApiError("服务器上没有这个病例的分割文件，请重新分割")
    return FileResponse(result, media_type="application/octet-stream", filename=storage.RESULT_FILE)
