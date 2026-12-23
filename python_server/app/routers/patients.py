from typing import Annotated

from fastapi import APIRouter
from pydantic import BeforeValidator, Field
from sqlalchemy import delete, select

from app.api import ApiError, Id, Millis, OptionalInt, PageNum, PageSize, Schema, ok, paginate
from app.db import Doctor, Notice, Patient, Session

router = APIRouter(tags=["病例"])


class PatientOut(Schema):
    id: Id
    patient_name: str
    patient_age: int | None
    patient_gender: int | None
    patient_phone: str | None
    patient_idcard: str | None
    handle_by: str | None
    create_time: Millis
    update_time: Millis
    is_handle: int
    handle_by_name: str | None = None
    slices: str | None = None  # 切片地址的开头，后面接 /{layer}/{view}/{index}，体积和面积接 /stats，3D 模型接 /surfaces


class PatientIn(Schema):
    """医生能填写的字段。处理状态和影像路径只由分割流程修改"""
    patient_name: str = Field(min_length=1, max_length=100)
    patient_age: OptionalInt = Field(None, ge=0, le=150)
    patient_gender: OptionalInt = Field(None, ge=0, le=1)
    patient_phone: str | None = Field(None, max_length=32)
    patient_idcard: str | None = Field(None, max_length=32)


class PatientEdit(PatientIn):
    id: int


class PatientQuery(Schema):
    patient_name: str | None = None
    patient_age: OptionalInt = None
    patient_gender: OptionalInt = None
    handle_by: Annotated[str | None, BeforeValidator(lambda value: str(value) if value else None)] = None


@router.post("/user/patient/list/{page_num}/{page_size}/{is_handle}")
def page_patients(page_num: PageNum, page_size: PageSize, is_handle: int, body: PatientQuery):
    query = select(Patient).where(Patient.is_handle == is_handle)
    if body.patient_name:
        query = query.where(Patient.patient_name.contains(body.patient_name, autoescape=True))
    if body.patient_age is not None:
        query = query.where(Patient.patient_age == body.patient_age)
    if body.patient_gender is not None:
        query = query.where(Patient.patient_gender == body.patient_gender)
    if body.handle_by:
        query = query.where(Patient.handle_by == body.handle_by)
    # 最近分割或导入的排在最前，刚完成的病例总在第一页
    if is_handle == 1:
        query = query.order_by(Patient.update_time.desc())
    query = query.order_by(Patient.create_time.desc(), Patient.id.desc())

    with Session() as session:
        rows, page = paginate(session, query, page_num, page_size)
        doctor_ids = {int(row.handle_by) for row in rows if row.handle_by and row.handle_by.isdigit()}
        names = {str(number): name for number, name in session.execute(
            select(Doctor.doctor_id, Doctor.doctor_name).where(Doctor.doctor_id.in_(doctor_ids)))}
        records = []
        for row in rows:
            record = PatientOut.model_validate(row)
            record.handle_by_name = names.get(row.handle_by, row.handle_by)
            if row.img_path:
                record.slices = f"/api/tumor/segment/slices/{row.id}/{row.img_path.rsplit('/', 1)[-1]}"
            records.append(record)
        return ok({"records": records, **page})


@router.post("/user/patient")
def edit_patient(body: PatientEdit):
    with Session.begin() as session:
        patient = session.get(Patient, body.id)
        if patient is None:
            raise ApiError("这个病例已被删除，请刷新后重试")
        for name, value in body.model_dump(exclude={"id"}, exclude_unset=True).items():
            setattr(patient, name, value)
    return ok()


@router.delete("/user/patient/{patient_id}")
def delete_patient(patient_id: int):
    with Session.begin() as session:
        session.execute(delete(Patient).where(Patient.id == patient_id))
        session.execute(delete(Notice).where(Notice.patient_id == patient_id))
    return ok()


@router.get("/tumor/notify-info", tags=["通知"])
def list_notices():
    with Session() as session:
        rows = session.scalars(select(Notice).where(Notice.is_handle == 0).order_by(Notice.id))
        return ok([{"id": row.id, "context": row.context, "createTime": row.create_time and f"{row.create_time:%Y-%m-%d}",
                    "isHandle": row.is_handle, "patientId": str(row.patient_id)} for row in rows])
