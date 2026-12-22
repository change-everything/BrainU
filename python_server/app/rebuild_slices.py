"""
给已分割、但服务器上缺少切片的病例重新生成切片，用于切片以前存在 MinIO 里的旧病例，也可以在切片误删后使用。
只读取 Flair 影像和 result.mha，不重新推理。在 python_server 目录运行：python -m app.rebuild_slices
"""
import uuid
from pathlib import Path

import numpy as np
from sqlalchemy import select, update

from app import db, storage
from app.config import get_settings
from data_loader.data_loader_self import InputError, find_files, load_volume


def rebuild(patient_id, upload_path):
    if not upload_path or not Path(upload_path).is_dir():
        raise InputError(f"找不到影像文件夹 {upload_path or ''}".strip())
    result = Path(upload_path) / storage.RESULT_FILE
    if not result.is_file():
        raise InputError(f"影像文件夹里没有 {storage.RESULT_FILE}")
    volume, labels = load_volume("Flair", find_files(upload_path)["Flair"]), load_volume("分割结果", str(result))
    if not np.isin(labels, range(5)).all():
        raise InputError("分割结果里有 0 到 4 以外的标签")

    root = storage.new_root(upload_path, uuid.uuid4().hex)
    try:
        storage.create_folders(storage.folder_of(root))
        storage.save_slices(storage.folder_of(root), volume, labels.astype(np.uint8), lambda done, total: None)
        with db.Session.begin() as session:
            session.execute(update(db.Patient).where(db.Patient.id == patient_id).values(img_path=root))
    except BaseException:  # 按 Ctrl+C 中断时也不留下半套切片
        storage.discard(root)
        raise
    storage.discard_older(root)


def main():
    """:return: 没能生成的病例数"""
    with db.Session() as session:
        rows = session.execute(select(db.Patient.id, db.Patient.img_path, db.BrainFile.upload_path)
                               .join(db.BrainFile, db.BrainFile.patient_id == db.Patient.id, isouter=True)
                               .where(db.Patient.is_handle == 1).order_by(db.Patient.id)).all()
    missing = [row for row in rows if not row.img_path or not storage.is_complete(row.img_path)]
    print(f"已分割 {len(rows)} 个病例，其中 {len(missing)} 个缺少切片")
    failed = 0
    for number, row in enumerate(missing, 1):
        try:
            rebuild(row.id, row.upload_path)
            outcome = "已生成"
        except (InputError, storage.StorageError) as error:
            failed += 1
            outcome = f"没有生成：{error}"
        print(f"[{number}/{len(missing)}] 病例号 {row.id} {outcome}", flush=True)
    return failed


if __name__ == "__main__":
    db.connect(get_settings().database_url)
    raise SystemExit(1 if main() else 0)
