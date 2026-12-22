"""各接口共用的返回格式、字段类型和分页"""
from datetime import datetime
from typing import Annotated

from fastapi import Path
from pydantic import BaseModel, BeforeValidator, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy import func, select

from app.db import BEIJING

AUTH_EXPIRED = 40001
BAD_REQUEST = 40000
FAILED = 50001


class ApiError(Exception):
    """业务失败。HTTP 状态仍是 200，页面按 code 判断并显示 message"""

    def __init__(self, message, code=FAILED):
        super().__init__(message)
        self.message = message
        self.code = code


def ok(data=None, msg="成功！"):
    return {"code": 0, "msg": msg, "data": data}


def fail(code, msg):
    return {"code": code, "msg": msg, "data": None}


class Schema(BaseModel):
    """接口用驼峰命名，代码和数据库用下划线"""
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


def _millis(value):
    return int(value.replace(tzinfo=BEIJING).timestamp() * 1000) if isinstance(value, datetime) else value


# 旧数据的病例号有 19 位，超出 JavaScript 能精确表示的整数，所以转成字符串
Id = Annotated[str, BeforeValidator(str)]
Millis = Annotated[int | None, BeforeValidator(_millis)]
# 表单里清空的数字框传来的是空字符串
OptionalInt = Annotated[int | None, BeforeValidator(lambda value: None if value == "" else value)]

PageNum = Annotated[int, Path(ge=1)]
PageSize = Annotated[int, Path(ge=1, le=100)]


def paginate(session, query, page_num, page_size):
    """:return: (这一页的记录, 除 records 外的分页信息)"""
    total = session.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
    pages = -(-total // page_size)
    if page_num > pages:  # 删掉最后一页仅有的一条后，回到第一页
        page_num = 1
    rows = session.scalars(query.offset((page_num - 1) * page_size).limit(page_size)).all()
    return rows, {"total": total, "size": page_size, "current": page_num, "pages": pages}
