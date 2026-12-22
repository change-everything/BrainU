"""把数据库里剩下的明文密码改成哈希。在 python_server 目录运行：python -m app.hash_passwords"""
from sqlalchemy import select

from app import db
from app.config import get_settings
from app.security import hash_password, is_hashed


def main():
    changed = 0
    with db.Session.begin() as session:
        for doctor in session.scalars(select(db.Doctor)):
            if not is_hashed(doctor.password):
                doctor.password = hash_password(doctor.password)
                changed += 1
    print(f"已处理 {changed} 个账号")


if __name__ == "__main__":
    db.connect(get_settings().database_url)
    main()
