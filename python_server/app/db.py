"""数据表。沿用 Java 版的表结构，建表语句在 README 里"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import String, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

# 表里的时间都是北京时间，不带时区
BEIJING = timezone(timedelta(hours=8))

Session = sessionmaker()


def connect(url):
    # MySQL 会断开闲置的连接，取用前先检查
    engine = create_engine(url, pool_pre_ping=True, pool_recycle=3600)
    Session.configure(bind=engine)
    return engine


def now():
    return datetime.now(BEIJING).replace(tzinfo=None, microsecond=0)


class Base(DeclarativeBase):
    pass


class Doctor(Base):
    __tablename__ = "doctor_info"

    id: Mapped[int] = mapped_column(primary_key=True)
    doctor_name: Mapped[str] = mapped_column(String(100))
    doctor_id: Mapped[int] = mapped_column(unique=True)
    doctor_phone: Mapped[str | None] = mapped_column(String(32))
    doctor_email: Mapped[str | None] = mapped_column(String(128))
    doctor_office: Mapped[str | None] = mapped_column(String(100))
    password: Mapped[str] = mapped_column(String(255))
    status: Mapped[int] = mapped_column(default=1)


class Patient(Base):
    __tablename__ = "patient_info"

    id: Mapped[int] = mapped_column(primary_key=True)
    patient_name: Mapped[str] = mapped_column(String(100))
    patient_age: Mapped[int | None]
    patient_gender: Mapped[int | None]
    patient_phone: Mapped[str | None] = mapped_column(String(32))
    patient_idcard: Mapped[str | None] = mapped_column(String(32))
    handle_by: Mapped[str | None] = mapped_column(String(64))
    create_time: Mapped[datetime | None]
    update_time: Mapped[datetime | None]
    img_path: Mapped[str | None] = mapped_column(String(512))  # 切片文件夹，相对于影像保存目录
    is_handle: Mapped[int] = mapped_column(default=0)


class BrainFile(Base):
    __tablename__ = "brain_file"

    id: Mapped[int] = mapped_column(primary_key=True)
    file_id: Mapped[str] = mapped_column(String(64))
    upload_path: Mapped[str] = mapped_column(String(512))
    create_time: Mapped[datetime | None]
    patient_id: Mapped[int] = mapped_column(unique=True)


class Model(Base):
    __tablename__ = "model_info"

    id: Mapped[int] = mapped_column(primary_key=True)
    model_name: Mapped[str] = mapped_column(String(100))
    model_path: Mapped[str] = mapped_column(String(512))
    model_describe: Mapped[str | None] = mapped_column(String(1000))


class Notice(Base):
    __tablename__ = "notify_info"

    id: Mapped[int] = mapped_column(primary_key=True)
    context: Mapped[str] = mapped_column(String(500))
    create_time: Mapped[datetime | None]
    is_handle: Mapped[int] = mapped_column(default=0)
    patient_id: Mapped[int]
