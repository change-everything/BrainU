"""BrainU 后端。启动：uvicorn app.main:app --port 8000"""
import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app import db
from app.api import AUTH_EXPIRED, BAD_REQUEST, ApiError, fail
from app.config import get_settings
from app.jobs import Jobs
from app.routers import auth, doctors, models, patients, segment
from app.security import read_token

MAX_UPLOAD = 1024 ** 3
PUBLIC = {"/api/auth/login", "/api/health"}
SLICES = "/api/tumor/segment/slices/"

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("brainu")
settings = get_settings()  # 配置不完整时在启动阶段就报错


@asynccontextmanager
async def lifespan(app):
    if not settings.brainu_jwt_secret:
        logger.warning("没有设置 BRAINU_JWT_SECRET，这次使用随机密钥，重启后需要重新登录")
    engine = db.connect(settings.database_url)
    app.state.jobs = Jobs()
    yield
    app.state.jobs.worker.stop()
    engine.dispose()


app = FastAPI(title="BrainU", lifespan=lifespan)


@app.middleware("http")
async def require_login(request: Request, call_next):
    """除了 PUBLIC，/api 下的接口都要登录，新增接口默认受保护"""
    path = request.url.path
    if path.startswith("/api/") and path not in PUBLIC:
        token = request.headers.get("Authorization", "")
        # <img> 不能带请求头，读取切片时改看页面保存的 cookie。其他接口不认 cookie，避免跨站伪造请求
        if not token and request.method == "GET" and path.startswith(SLICES):
            token = request.cookies.get("UserToken", "")
        request.state.doctor_id = read_token(token)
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
for module in (auth, doctors, models, patients, segment):
    api.include_router(module.router)


@api.get("/health", tags=["运行状态"])
def health(request: Request):
    return {"status": "ok", "busy": request.app.state.jobs.current() is not None}


app.include_router(api)
