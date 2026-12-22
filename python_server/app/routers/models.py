from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import delete, select

from app.api import ApiError, Id, PageNum, PageSize, Schema, ok, paginate
from app.db import Model, Session

router = APIRouter(prefix="/model/modelInfo", tags=["模型"])


class ModelOut(Schema):
    id: Id
    model_name: str
    model_path: str
    model_describe: str | None


class ModelIn(Schema):
    id: int | None = None
    model_name: str = Field(min_length=1, max_length=100)
    model_path: str = Field(min_length=1, max_length=512)
    model_describe: str | None = Field(None, max_length=1000)


@router.get("/list")
def list_models():
    with Session() as session:
        return ok([ModelOut.model_validate(row) for row in session.scalars(select(Model).order_by(Model.id))])


@router.get("/list/{page_num}/{page_size}")
def page_models(page_num: PageNum, page_size: PageSize):
    with Session() as session:
        rows, page = paginate(session, select(Model).order_by(Model.id), page_num, page_size)
        return ok({"records": [ModelOut.model_validate(row) for row in rows], **page})


@router.post("")
def save_model(body: ModelIn):
    with Session.begin() as session:
        model = Model() if body.id is None else session.get(Model, body.id)
        if model is None:
            raise ApiError("这个模型已被删除，请刷新后重试")
        for name, value in body.model_dump(exclude={"id"}, exclude_unset=True).items():
            setattr(model, name, value)
        session.add(model)
    return ok()


@router.delete("/{model_id}")
def delete_model(model_id: int):
    with Session.begin() as session:
        session.execute(delete(Model).where(Model.id == model_id))
    return ok()
