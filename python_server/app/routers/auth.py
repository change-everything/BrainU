from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import select

from app.api import ApiError, ok
from app.db import Doctor, Session
from app.security import create_token, hash_password, is_hashed, verify_password

router = APIRouter(prefix="/auth", tags=["登录"])


class Login(BaseModel):
    username: str
    password: str


@router.post("/login")
def login(body: Login):
    with Session.begin() as session:
        doctor = None
        if body.username.isascii() and body.username.isdigit():
            doctor = session.scalar(select(Doctor).where(Doctor.doctor_id == int(body.username)))
        if doctor is None or not verify_password(body.password, doctor.password):
            raise ApiError("登录失败", code=10001)
        if not is_hashed(doctor.password):
            doctor.password = hash_password(body.password)
        return ok({"doctorId": doctor.doctor_id, "token": create_token(doctor.doctor_id)}, "登录成功")
