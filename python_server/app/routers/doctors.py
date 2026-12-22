from fastapi import APIRouter
from sqlalchemy import select

from app.api import Id, OptionalInt, PageNum, PageSize, Schema, ok, paginate
from app.db import Doctor, Session

router = APIRouter(prefix="/user/doctor-info", tags=["医生"])


class DoctorOut(Schema):
    """不包含密码"""
    id: Id
    doctor_name: str
    doctor_id: int
    doctor_phone: str | None
    doctor_email: str | None
    doctor_office: str | None
    status: int


class DoctorQuery(Schema):
    doctor_name: str | None = None
    doctor_id: OptionalInt = None
    doctor_office: str | None = None


@router.post("/list")
def list_doctors():
    with Session() as session:
        return ok([DoctorOut.model_validate(row) for row in session.scalars(select(Doctor).order_by(Doctor.id))])


@router.post("/list/{page_num}/{page_size}")
def page_doctors(page_num: PageNum, page_size: PageSize, body: DoctorQuery):
    query = select(Doctor).order_by(Doctor.id)
    if body.doctor_name:
        query = query.where(Doctor.doctor_name.contains(body.doctor_name, autoescape=True))
    if body.doctor_id is not None:
        query = query.where(Doctor.doctor_id == body.doctor_id)
    if body.doctor_office:
        query = query.where(Doctor.doctor_office == body.doctor_office)
    with Session() as session:
        rows, page = paginate(session, query, page_num, page_size)
        return ok({"records": [DoctorOut.model_validate(row) for row in rows], **page})
