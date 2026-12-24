"""密码和登录凭证"""
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import bcrypt
import jwt

from app.config import get_settings

ALGORITHM = "HS256"
TOKEN_LIFETIME = timedelta(hours=1)


def is_hashed(stored):
    return stored.startswith(("$2a$", "$2b$", "$2y$"))


def _bytes(password):
    return password.encode()[:72]  # bcrypt 只使用前 72 字节


def hash_password(password):
    return bcrypt.hashpw(_bytes(password), bcrypt.gensalt()).decode()


def verify_password(password, stored):
    if is_hashed(stored):
        return bcrypt.checkpw(_bytes(password), stored.encode())
    return hmac.compare_digest(password.encode(), stored.encode())  # 旧数据是明文，登录成功后会改成哈希


@lru_cache
def _secret():
    settings = get_settings()
    if settings.brainu_demo:  # 演示账号是公开的，它的凭证不能在用同一个密钥的正式环境里生效
        return secrets.token_hex(32)
    return settings.brainu_jwt_secret or secrets.token_hex(32)


def create_token(doctor_id):
    expires = datetime.now(timezone.utc) + TOKEN_LIFETIME
    return jwt.encode({"sub": str(doctor_id), "exp": expires}, _secret(), ALGORITHM)


def read_token(header):
    """:return: 工号，凭证无效或过期时为 None"""
    try:
        return jwt.decode(header.removeprefix("Bearer "), _secret(), [ALGORITHM], options={"require": ["sub", "exp"]})["sub"]
    except jwt.InvalidTokenError:
        return None
