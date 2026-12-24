"""BrainU 后端。启动：uvicorn app.main:app --port 8000"""
import logging
from contextlib import asynccontextmanager, nullcontext

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app import db, demo
from app.api import AUTH_EXPIRED, BAD_REQUEST, FAILED, ApiError, fail, ok
from app.config import get_settings
from app.jobs import Jobs
from app.routers import auth, doctors, patients, segment
from app.security import read_token

MAX_UPLOAD = 1024 ** 3
PUBLIC = {"/api/auth/login", "/api/health", "/api/config"}

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("brainu")
settings = get_settings()  # 配置不完整时在启动阶段就报错


@asynccontextmanager
async def lifespan(app):
    if settings.brainu_demo:
        logger.warning("演示模式：不连接 MySQL，任何人都能用默认账号登录，停止后数据全部删除")
    elif not settings.brainu_jwt_secret:
        logger.warning("没有设置 BRAINU_JWT_SECRET，这次使用随机密钥，重启后需要重新登录")
    with demo.sandbox(settings) if settings.brainu_demo else nullcontext(settings.database_url) as url:
        engine = db.connect(url)
        if settings.brainu_demo:
            demo.fill(engine)
        app.state.jobs = Jobs(on_done=demo.refill if settings.brainu_demo else None)
        yield
        app.state.jobs.worker.stop()
        engine.dispose()


app = FastAPI(title="BrainU", lifespan=lifespan)


@app.middleware("http")
async def require_login(request: Request, call_next):
    """除了 PUBLIC，/api 下的接口都要登录，新增接口默认受保护"""
    path = request.url.path
    # 在读取上传的内容之前就拒绝，不会占用磁盘
    if settings.brainu_demo and path.startswith("/api/") and not demo.allows(request.method, path):
        return JSONResponse(fail(FAILED, "演示模式只能查看和分割"))
    if path.startswith("/api/") and path not in PUBLIC:
        # 只认请求头，不认 cookie，避免跨站伪造请求
        request.state.doctor_id = read_token(request.headers.get("Authorization", ""))
        if request.state.doctor_id is None:
            return JSONResponse(fail(AUTH_EXPIRED, "认证已过期"))
    length = request.headers.get("Content-Length", "0")
    if length.isdigit() and int(length) > MAX_UPLOAD:
        return JSONResponse(fail(BAD_REQUEST, "文件超过 1 GB"), status_code=413)
    return await call_next(request)


@app.exception_handler(ApiError)
async def show_reason(request, error):
    return JSONResponse(fail(error.code, error.message))


@app.exception_handler(RequestValidationError)
@app.exception_handler(ValidationError)
async def show_bad_fields(request, error):
    names = {str(item["loc"][-1]) for item in error.errors() if item["loc"]}
    return JSONResponse(fail(BAD_REQUEST, "这些内容格式不对：" + "、".join(sorted(names))))


api = APIRouter(prefix="/api")
for module in (auth, doctors, patients, segment):
    api.include_router(module.router)


@api.get("/health", tags=["运行状态"])
def health(request: Request):
    return {"status": "ok", "busy": request.app.state.jobs.current() is not None}


@api.get("/config", tags=["运行状态"])
def config():
    """页面打开时读取，不需要登录。demo 是演示模式的默认账号，没有开启时为 null"""
    return ok({"demo": demo.ACCOUNT if settings.brainu_demo else None})


app.include_router(api)
