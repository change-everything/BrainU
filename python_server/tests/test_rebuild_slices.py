"""旧病例没有切片时，用影像和分割结果重新生成"""
import numpy as np

from app import db, storage
from app.rebuild_slices import main
from src.utils import save_array_as_mha
from tests.test_api import patients


def test_rebuild(client, tmp_path, capsys):
    volume, labels = np.zeros((155, 240, 240), np.int16), np.zeros((155, 240, 240), np.float32)  # 旧版的分割结果是浮点数
    volume[80, 95, 150], volume[80, 10, 10], labels[80, 95, 150] = 500, 250, 2
    folders = [tmp_path / "elsewhere" / name for name in ("good", "no-result", "gone")]
    for folder in folders[:2]:
        folder.mkdir(parents=True)
        for modal in ("Flair", "T1", "T1c", "T2"):
            save_array_as_mha(volume, str(folder / f"Case_{modal}.mha"))
    save_array_as_mha(labels, str(folders[0] / "result.mha"))
    with db.Session.begin() as session:
        session.query(db.Patient).filter(db.Patient.id > 4, db.Patient.is_handle == 1).delete()
        session.add_all(db.BrainFile(id=i, file_id=folder.name, upload_path=str(folder), patient_id=i) for i, folder in enumerate(folders, 1))

    assert main() == 3
    lines = capsys.readouterr().out.splitlines()
    assert lines[0] == "已分割 4 个病例，其中 4 个缺少切片" and lines[1] == "[1/4] 病例号 1 已生成"
    assert ["没有 result.mha" in lines[2], "找不到影像文件夹" in lines[3], "找不到影像文件夹" in lines[4]] == [True] * 3

    from io import BytesIO
    from PIL import Image
    row = next(row for row in patients(client, 1)["records"] if row["id"] == "1")
    assert row["updateTime"] == 1767286800000  # 分割时间不变
    pixels = [np.asarray(Image.open(BytesIO(client.get(f"{row['slices']}/{layer}/se/80").content))) for layer in ("result", "original")]
    assert tuple(pixels[0][95, 150]) == (127, 255, 0) and pixels[1][95, 150] == 255 and pixels[1][10, 10] == 127
    root = f"good/slices/{row['slices'].rsplit('/', 1)[-1]}"
    assert storage.is_complete(root)

    # 切片齐全的病例不再处理，缺一张就重新生成
    assert main() == 3 and "其中 3 个缺少切片" in capsys.readouterr().out
    storage.slice_file(root, "original", "seFont", 0).unlink()
    assert main() == 3 and "[1/4] 病例号 1 已生成" in capsys.readouterr().out
    assert [folder.name != root.rsplit("/", 1)[-1] for folder in (tmp_path / "uploads/good/slices").iterdir()] == [True]

