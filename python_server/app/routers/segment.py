import shutil
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Form, Request, Response, UploadFile
from fastapi.responses import FileResponse
from pydantic import Field, PositiveInt, TypeAdapter
from sqlalchemy import select

from app import cases, preprocess, scan, stats, storage, surfaces, volume
from app.api import ApiError, Schema, ok
from app.db import BrainFile, Patient, Session
from app.jobs import Job
from app.routers.patients import PatientIn
from data_loader.volumes import MODALS, InputError

router = APIRouter(prefix="/tumor/segment", tags=["影像"])

BLOCK = 1024 * 1024
LAYOUT = TypeAdapter(dict[str, Annotated[list[PositiveInt], Field(min_length=1, max_length=20000)]])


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

    def save(folder):
        for name, file in zip(names, files):
            with open(folder / name, "wb") as target:
                shutil.copyfileobj(file.file, target, BLOCK)

    return ok(str(_create(patient, save)[1]))


def _create(patient, save):
    try:
        return cases.create(patient, save)
    except (InputError, storage.StorageError) as error:
        raise ApiError(str(error)) from error


class SeriesIn(Schema):
    """一个 DICOM 序列的扫描参数，不含患者信息"""
    name: str = ""
    words: str = ""
    images: int
    tr: float | None = None
    te: float | None = None
    ti: float | None = None
    thickness: float | None = None
    axial: bool = False
    contrast: str = ""
    kind: str = ""


@router.post("/dicom/identify")
def identify_series(body: Annotated[list[SeriesIn], Field(max_length=2000)]):
    """每种模态该用哪个序列，值是 body 里的位置。others 是也像这种模态的其他序列"""
    dicom = _dicom()
    series = [dicom.Series(**one.model_dump()) for one in body]
    where = {id(one): i for i, one in enumerate(series)}
    chosen, others = dicom.suggest(series)
    return ok({"chosen": {modal: where[id(one)] for modal, one in chosen.items()},
               "others": {modal: [where[id(one)] for one in alike] for modal, alike in others.items() if alike}})


@router.post("/dicom")
def upload_dicom(files: list[UploadFile], layout: Annotated[str, Form()], patient_info: Annotated[str, Form(alias="patientInfo")]):
    """
    一个序列有几百张，逐个上传很慢，也会超过表单的文件数限制，所以页面把每个序列首尾相接合成一个文件
    :param files: 四个文件，文件名是模态
    :param layout: {模态: [每一张的字节数]}
    """
    dicom = _dicom()
    patient = PatientIn.model_validate_json(patient_info)
    sizes = LAYOUT.validate_json(layout)
    packed = {file.filename: file for file in files}
    if set(packed) != set(MODALS) or set(sizes) != set(MODALS) or any(packed[modal].size != sum(sizes[modal]) for modal in MODALS):
        raise ApiError("DICOM 没有上传完整，请重新导入")

    def save(folder):
        for modal in MODALS:
            target = folder / storage.DICOM_DIR / modal
            target.mkdir(parents=True)
            for i, size in enumerate(sizes[modal]):
                (target / f"{i:05d}.dcm").write_bytes(packed[modal].file.read(size))
        dicom.check_saved(folder / storage.DICOM_DIR)

    return ok(str(_create(patient, save)[1]))


def _dicom():
    """处理 DICOM 的组件是可选的，没有装好时在导入前就说明"""
    try:
        preprocess.check_installed()
    except InputError as error:
        raise ApiError(str(error)) from error
    from app import dicom
    return dicom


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


@router.post("/{patient_id}")
def start_segment(patient_id: int, request: Request):
    with Session() as session:
        patient = session.get(Patient, patient_id)
        file = session.scalar(select(BrainFile).where(BrainFile.patient_id == patient_id))
    if patient is None or file is None:
        raise ApiError("没有找到这个病例的影像文件，请重新导入")
    if not Path(file.upload_path).is_dir():
        raise ApiError("服务器上找不到这个病例的影像文件夹，请重新导入")
    job = Job(patient_id, patient.patient_name, request.state.doctor_id, file.upload_path, dicom=preprocess.is_needed(file.upload_path))
    request.app.state.jobs.start(job)
    return ok(job.view())


# 内容已经用 gzip 压缩，浏览器收到后自动解开
PACKED = {"Content-Encoding": "gzip", "Cache-Control": "private, max-age=3600"}


def _find_case(patient_id, version):
    """:return: 切片文件夹、病例文件夹"""
    with Session() as session:
        root, upload_path = session.execute(
            select(Patient.img_path, BrainFile.upload_path).join(BrainFile, BrainFile.patient_id == Patient.id, isouter=True)
            .where(Patient.id == patient_id)).one_or_none() or (None, None)
    # 只用数据库里的路径，地址里的 version 仅用来核对
    if not root or root.rsplit("/", 1)[-1] != version:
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


@router.get("/slices/{patient_id}/{version}/volume/{modal}", response_class=FileResponse)
def get_volume(patient_id: int, version: str, modal: Literal["Flair", "T1", "T1c", "T2"]):
    """画立体的脑用的影像和分割结果，格式见 volume.build。第一次读取时生成，需要几秒"""
    root, upload_path = _find_case(patient_id, version)
    try:
        file = volume.find_or_build(root, upload_path, modal)
    except (InputError, storage.StorageError) as error:
        raise ApiError(str(error)) from error
    return FileResponse(file, media_type="application/octet-stream", headers=PACKED)


@router.get("/slices/{patient_id}/{version}/{name}", response_class=FileResponse)
def get_scan(patient_id: int, version: str, name: Literal["scan", "thumbnail"]):
    """切片用的整个影像和分割结果，或者列表里的一层，格式见 scan.save"""
    root, upload_path = _find_case(patient_id, version)
    try:
        file = scan.find_or_build(root, upload_path, {"scan": scan.SCAN_FILE, "thumbnail": scan.THUMBNAIL_FILE}[name])
    except (InputError, storage.StorageError) as error:
        raise ApiError(str(error)) from error
    return FileResponse(file, media_type="application/octet-stream", headers=PACKED)


@router.get("/downloadTumor")
def download_result(patientId: int):
    with Session() as session:
        file = session.scalar(select(BrainFile).where(BrainFile.patient_id == patientId))
    result = file and Path(file.upload_path) / storage.RESULT_FILE
    if not result or not result.is_file():
        raise ApiError("服务器上没有这个病例的分割文件，请重新分割")
    return FileResponse(result, media_type="application/octet-stream", filename=storage.RESULT_FILE)
