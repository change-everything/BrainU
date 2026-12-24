"""配置：先读环境变量，再读 python_server/.env，写法见 .env.example"""
from functools import lru_cache
from pathlib import Path

from pydantic import ValidationError, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore", hide_input_in_errors=True)

    mysql_host: str = "127.0.0.1"
    mysql_port: int = 3306
    mysql_database: str = "brainu_db"
    mysql_user: str
    mysql_password: str

    # 影像、分割结果和切片都存在这里
    brainu_upload_dir: Path = Path("uploads")
    # 登录凭证的签名密钥，至少 32 个字符。不设置时每次启动随机生成，重启后需要重新登录
    brainu_jwt_secret: str = ""
    # auto 依次尝试 NVIDIA GPU（cuda）、Apple GPU（mps）和 CPU
    brainu_device: str = "auto"
    # 去颅骨模型的文件夹，只有导入 DICOM 时用到，用 python -m app.hdbet 下载
    brainu_hdbet_dir: Path = Path("models/hd-bet")

    @field_validator("brainu_jwt_secret")
    @classmethod
    def secret_long_enough(cls, value):
        if value and len(value) < 32:
            raise ValueError("至少要 32 个字符")
        return value

    @field_validator("brainu_upload_dir", "brainu_hdbet_dir")
    @classmethod
    def absolute(cls, value):
        return value if value.is_absolute() else ROOT / value

    @property
    def database_url(self):
        return URL.create("mysql+pymysql", self.mysql_user, self.mysql_password, self.mysql_host, self.mysql_port,
                          self.mysql_database, {"charset": "utf8mb4"})


@lru_cache
def get_settings():
    try:
        return Settings()
    except ValidationError as error:
        lines = [f"  {'.'.join(map(str, item['loc'])).upper()}：{'没有设置' if item['type'] == 'missing' else item['msg']}"
                 for item in error.errors()]
        raise SystemExit("配置不完整，请设置环境变量或填写 python_server/.env：\n" + "\n".join(lines)) from None
