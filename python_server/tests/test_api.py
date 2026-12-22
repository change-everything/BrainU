import json
import shutil
import time
from pathlib import Path
from threading import Event

import pytest

from app import db, storage
from app.config import get_settings
from app.main import app
from app.security import create_token, is_hashed
from tests.conftest import BIG_ID, SegmentationFailed

S = "/api/tumor/segment"


def data(response):
    body = response.json()
    assert (response.status_code, body["code"]) == (200, 0), body
    return body["data"]


def error(response):
    body = response.json()
    assert response.status_code == 200 and body["code"] != 0, body
    return body["msg"]


def patients(client, handled=0, **query):
    return data(client.post(f"/api/user/patient/list/1/10/{handled}", json=query))


def upload(client, name="Case_T1.mha", **patient):
    info = {"patientName": "新病例", "patientGender": None, "patientPhone": "", **patient}
    return client.post(S + "/upload", files=[("files", (name, b"scan"))], data={"patientInfo": json.dumps(info)})


def wait(client, job):
    for _ in range(100):
        if job["status"] != "running":
            return job
        time.sleep(.02)
        job = data(client.get(f"{S}/jobs/{job['id']}"))
    raise AssertionError("任务没有结束")


# ---------- 登录 ----------

def test_every_route_needs_login(client):
    client.headers.pop("Authorization")
    checked = 0
    for path, methods in app.openapi()["paths"].items():
        if path in ("/api/auth/login", "/api/health"):
            continue
        for method in methods:
            response = client.request(method, path.replace("{", "").replace("}", ""))
            assert response.json()["code"] == 40001, (method, path)
            checked += 1
    assert checked >= 16


@pytest.mark.parametrize("header", ["", "Bearer ", "Bearer a.b.c", create_token(10001)[:-3] + "abc"])
def test_bad_token(client, header):
    assert client.get("/api/tumor/notify-info", headers={"Authorization": header}).json()["code"] == 40001


def test_login_replaces_plain_password(client):
    for _ in range(2):  # 第一次用明文核对，第二次用哈希核对
        body = data(client.post("/api/auth/login", json={"username": "10001", "password": "plain-old"}))
        assert body["doctorId"] == 10001
        with db.Session() as session:
            stored = {row.doctor_id: row.password for row in session.query(db.Doctor)}
        assert is_hashed(stored[10001]) and stored[10002] == "plain-old"
    data(client.get("/api/tumor/notify-info", headers={"Authorization": "Bearer " + body["token"]}))
    assert error(client.post("/api/auth/login", json={"username": "10001", "password": stored[10001]})) == "登录失败"


@pytest.mark.parametrize("username, password", [("10001", "wrong"), ("4", "plain-old"), ("abc", "x"), ("１０００１", "plain-old"), ("", "")])
def test_login_failure(client, username, password):
    assert error(client.post("/api/auth/login", json={"username": username, "password": password})) == "登录失败"


# ---------- 医生、模型 ----------

def test_doctors_never_include_password(client):
    listed = client.post("/api/user/doctor-info/list")
    paged = client.post("/api/user/doctor-info/list/1/10", json={"doctorName": "", "doctorId": "10002", "doctorOffice": ""})
    assert "password" not in listed.text + paged.text
    assert len(data(listed)) == 2 and [d["doctorName"] for d in data(paged)["records"]] == ["林医生"]


def test_models(client):
    url = "/api/model/modelInfo"
    data(client.post(url, json={"modelName": "新", "modelPath": "/a.pth", "modelDescribe": ""}))
    model = data(client.get(url + "/list"))[-1]
    data(client.post(url, json={**model, "modelName": "改名"}))
    assert data(client.get(url + "/list/1/10"))["records"][-1] == {**model, "modelName": "改名"}
    data(client.delete(f"{url}/{model['id']}"))
    assert len(data(client.get(url + "/list"))) == 2
    assert "已被删除" in error(client.post(url, json=model))
    assert "modelPath" in error(client.post(url, json={"modelName": "缺路径"}))


# ---------- 病例 ----------

def test_patient_list(client):
    page = patients(client, 1)
    assert (page["total"], page["pages"], len(page["records"])) == (12, 2, 10)
    first = page["records"][0]
    assert first["patientName"] == "旧病例12" and first["handleByName"] == "林医生"
    assert first["updateTime"] == 1767326400000  # 2026-01-02 12:00 北京时间
    assert first["slices"] == S + "/slices/12/12" and "imgPath" not in first
    beyond = data(client.post("/api/user/patient/list/9/10/1", json={}))
    assert beyond["current"] == 1 and beyond["records"][0]["id"] == first["id"]
    assert patients(client, 1, handleBy=10001)["total"] == 6
    assert patients(client, 1, patientName="1")["total"] == 4
    assert patients(client, 1, patientName="%")["total"] == 0


def test_large_ids_stay_exact(client):
    assert patients(client)["records"][0]["id"] == str(BIG_ID)
    assert data(client.get("/api/tumor/notify-info"))[0]["patientId"] == str(BIG_ID)


def test_edit_patient(client):
    row = patients(client)["records"][0]
    data(client.post("/api/user/patient", json={**row, "patientName": "改名", "patientAge": "", "isHandle": 1, "imgPath": "x"}))
    after = patients(client)["records"][0]
    assert (after["patientName"], after["patientAge"], after["isHandle"], after["slices"]) == ("改名", None, 0, None)
    assert "patientAge" in error(client.post("/api/user/patient", json={**row, "patientAge": 999}))


def test_delete_patient_clears_notice(client):
    data(client.delete(f"/api/user/patient/{BIG_ID}"))
    assert patients(client)["total"] == 0 and data(client.get("/api/tumor/notify-info")) == []


# ---------- 影像 ----------

def test_upload(client, tmp_path):
    folder = data(upload(client, "../../dir/Case_T1.mha", patientAge=5))
    assert [p.relative_to(tmp_path / "uploads").as_posix().split("/")[1] for p in (tmp_path / "uploads").rglob("*.mha")] == ["Case_T1.mha"]
    assert folder.startswith(str(tmp_path / "uploads"))
    first = patients(client)["records"][0]
    assert (first["patientName"], first["patientAge"], first["isHandle"]) == ("新病例", 5, 0)
    assert "【新病例】" in data(client.get("/api/tumor/notify-info"))[-1]["context"]


def test_rejected_upload_leaves_nothing(client, tmp_path):
    assert "patientName" in error(upload(client, patientName=""))
    assert "文件名" in error(upload(client, "folder/.."))
    assert not (tmp_path / "uploads").exists() and patients(client)["total"] == 1


def test_oversized_upload(client):
    assert client.post(S + "/upload", content=b"x", headers={"Content-Length": str(2 * 1024 ** 3)}).status_code == 413


def test_segment(client, worker, monkeypatch):
    monkeypatch.setattr(storage, "discard_older", lambda root: time.sleep(.1))
    data(upload(client))
    case = patients(client)["records"][0]
    worker.gate = Event()
    job = data(client.post(f"{S}/1/{case['id']}"))
    time.sleep(.05)
    current = data(client.get(S + "/jobs/current"))
    assert (current["id"], current["patientId"], current["stage"], current["done"], current["total"]) == (job["id"], case["id"], "predicting", 87, 155)
    assert "正在分割新病例" in error(client.post(f"{S}/1/{case['id']}"))
    worker.gate.set()
    assert wait(client, job)["status"] == "done"
    assert data(client.get(S + "/jobs/current")) is None  # 结束后马上可以开始下一个
    done = patients(client, 1)["records"][0]
    assert (done["id"], done["slices"], done["handleByName"]) == (case["id"], f"{S}/slices/{case['id']}/{job['id']}", "测试医生")
    assert [n["patientId"] for n in data(client.get("/api/tumor/notify-info"))] == [str(BIG_ID)]
    assert len(worker.tasks) == 1


def test_segment_failure_keeps_case_pending(client, worker):
    folder = Path(data(upload(client)))
    case = patients(client)["records"][0]
    worker.error = SegmentationFailed("缺少 T2 影像，请补齐后重新导入")
    job = wait(client, data(client.post(f"{S}/1/{case['id']}")))
    assert (job["status"], job["error"]) == ("failed", "缺少 T2 影像，请补齐后重新导入")
    assert patients(client)["records"][0]["id"] == case["id"]
    assert not list((folder / "slices").iterdir())  # 没有用上的切片不留在硬盘上
    worker.error = None
    assert wait(client, data(client.post(f"{S}/1/{case['id']}")))["status"] == "done"


def test_segment_rejects_missing_things(client):
    data(upload(client))
    case = patients(client)["records"][0]["id"]
    assert "没有找到所选的模型" in error(client.post(f"{S}/99/{case}"))
    assert "没有找到这个病例" in error(client.post(f"{S}/1/424242"))
    assert "找不到权重文件" in error(client.post(f"{S}/2/{case}"))
    assert "重启过" in error(client.get(S + "/jobs/unknown"))


def test_slices(client, worker, tmp_path):
    folder = Path(data(upload(client)))
    case = patients(client)["records"][0]["id"]
    urls = []
    for _ in range(2):
        wait(client, data(client.post(f"{S}/1/{case}")))
        urls.append(patients(client, 1)["records"][0]["slices"] + "/result/se/80")
    shown = client.get(urls[1])
    assert shown.content == b"png of " + worker.tasks[1][3].encode()
    assert (shown.headers["content-type"], shown.headers["cache-control"]) == ("image/png", "private, max-age=3600")
    # 重新分割后地址改变，上一次的切片已删除，影像还在
    assert "没有这张切片" in error(client.get(urls[0]))
    assert len(list((folder / "slices").iterdir())) == 1 and (folder / "Case_T1.mha").is_file()
    # 影像保存目录搬走后，数据库不用改
    shutil.move(tmp_path / "uploads", tmp_path / "moved")
    assert "没有这张切片" in error(client.get(urls[1]))
    get_settings().brainu_upload_dir = tmp_path / "moved"
    assert client.get(urls[1]).content == shown.content


def test_slices_exported_from_minio(client, tmp_path):
    file = tmp_path / "uploads/resultEnv/12/original/seSide/image_239.png"
    file.parent.mkdir(parents=True)
    file.write_bytes(b"old png")
    base = patients(client, 1)["records"][0]["slices"]
    assert client.get(base + "/original/seSide/239").content == b"old png"


@pytest.mark.parametrize("path", ["12/13/result/se/80", "13/12/result/se/80", "12/12/result/se/81", "12/12/other/se/80",
                                  "12/12/result/xx/80", "12/12/result/se/-1", "12/12/result/se/a", f"{BIG_ID}/x/result/se/80"])
def test_wrong_slice_address(client, tmp_path, path):
    file = tmp_path / "uploads/resultEnv/12/se/image_80.png"
    file.parent.mkdir(parents=True)
    file.write_bytes(b"png")
    assert client.get(f"{S}/slices/12/12/result/se/80").content == b"png"
    error(client.get(f"{S}/slices/{path}"))


def test_cookie_only_opens_slices(client):
    """<img> 只能带 cookie。其他接口不认 cookie，别的网站就不能借用登录状态修改数据"""
    token = client.headers.pop("Authorization").removeprefix("Bearer ")
    client.cookies.set("UserToken", token)
    assert "没有这张切片" in error(client.get(S + "/slices/12/12/result/se/80"))
    others = [("GET", "/api/tumor/notify-info"), ("DELETE", "/api/user/patient/12"), ("GET", S + "/downloadTumor?patientId=12"),
              ("POST", S + "/slices/12"), ("GET", S + "/slicesx/12/12/result/se/80")]
    assert [client.request(*other).json()["code"] for other in others] == [40001] * len(others)
    client.cookies.clear()
    client.cookies.set("UserToken", token[:-3] + "abc")
    assert client.get(S + "/slices/12/12/result/se/80").json()["code"] == 40001


def test_download_result(client):
    folder = data(upload(client))
    case = patients(client)["records"][0]["id"]
    assert "没有这个病例的分割文件" in error(client.get(S + "/downloadTumor", params={"patientId": case}))
    open(folder + "/result.mha", "wb").write(b"mask")
    assert client.get(S + "/downloadTumor", params={"patientId": case}).content == b"mask"
