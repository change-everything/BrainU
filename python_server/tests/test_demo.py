import re

import pytest
from fastapi.testclient import TestClient

from app import demo, security
from app.config import Settings, get_settings
from app.main import app
from app.security import create_token
from tests.conftest import FakeWorker
from tests.test_api import S, data, error, patients, upload, wait


@pytest.fixture
def visitor(tmp_path, monkeypatch):
    normal = create_token(100001)
    monkeypatch.setattr(get_settings(), "brainu_demo", True)
    monkeypatch.setattr(get_settings(), "brainu_upload_dir", tmp_path)
    security._secret.cache_clear()
    try:
        with TestClient(app) as client:
            client.normal_token = normal
            account = data(client.get("/api/config"))["demo"]
            client.headers["Authorization"] = "Bearer " + data(client.post("/api/auth/login", json=account))["token"]
            yield client
    finally:
        security._secret.cache_clear()


def test_built_in_cases(visitor):
    done, = patients(visitor, 1)["records"]
    assert (done["patientName"], done["handleByName"]) == ("UPENN-GBM-00002", "周明远")
    assert data(visitor.get(done["slices"] + "/stats"))["volumes"]["tumor"] > 1
    assert visitor.get(done["slices"] + "/scan").headers["content-type"] == "application/octet-stream"
    waiting, = patients(visitor, 0)["records"]
    assert [notice["patientId"] for notice in data(visitor.get("/api/tumor/notify-info"))] == [waiting["id"]]
    assert len(data(visitor.post("/api/user/doctor-info/list"))) == len(demo.DOCTORS)


def test_visitors_can_only_read_and_segment(visitor):
    allowed = {("post", "/api/auth/login"), ("post", "/api/user/doctor-info/list"), ("post", "/api/user/doctor-info/list/{page_num}/{page_size}"),
               ("post", "/api/user/patient/list/{page_num}/{page_size}/{is_handle}"), ("post", "/api/tumor/segment/{patient_id}")}
    refused = 0
    for path, methods in app.openapi()["paths"].items():
        for method in set(methods) - {"get"}:
            if (method, path) not in allowed:
                assert error(visitor.request(method, re.sub("{.*?}", "1", path))) == "演示模式只能查看和分割", (method, path)
                refused += 1
    assert refused >= 5
    assert error(upload(visitor)) == "演示模式只能查看和分割"
    assert patients(visitor, 0)["total"] == patients(visitor, 1)["total"] == 1


def test_practice_case_comes_back(visitor, tmp_path):
    visitor.app.state.jobs.worker = FakeWorker()
    for _ in range(demo.KEEP + 2):
        case, = patients(visitor, 0)["records"]
        assert case["patientName"] == demo.PRACTICE
        assert wait(visitor, data(visitor.post(f"{S}/{case['id']}")))["status"] == "done"
    done = patients(visitor, 1)["records"]
    assert [row["patientName"] for row in done].count(demo.PRACTICE) == demo.KEEP
    assert case["id"] in [row["id"] for row in done]  # 刚完成的一定还在
    assert "UPENN-GBM-00002" in [row["patientName"] for row in done]
    folders = [path for path in next(tmp_path.iterdir()).iterdir() if path.is_dir()]
    assert len(folders) == demo.KEEP + 2  # 加上内置的和新补的


def test_normal_token_is_useless_in_demo(visitor):
    response = visitor.get("/api/tumor/notify-info", headers={"Authorization": "Bearer " + visitor.normal_token})
    assert response.json()["code"] == 40001


def test_everything_is_removed_on_exit(tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "brainu_demo", True)
    monkeypatch.setattr(get_settings(), "brainu_upload_dir", tmp_path)
    (tmp_path / "real-case").mkdir()
    with TestClient(app):
        assert len(list(tmp_path.iterdir())) == 2
    assert [folder.name for folder in tmp_path.iterdir()] == ["real-case"]
    assert get_settings().brainu_upload_dir == tmp_path


def test_off_by_default(client):
    assert data(client.get("/api/config")) == {"demo": None}
    assert error(client.post("/api/auth/login", json=demo.ACCOUNT)) == "登录失败"


def test_mysql_is_only_needed_without_demo(monkeypatch):
    for name in ("MYSQL_USER", "MYSQL_PASSWORD"):
        monkeypatch.delenv(name, raising=False)
    settings = Settings(_env_file=None, brainu_demo=True)
    with pytest.raises(SystemExit):
        settings.database_url
    with pytest.raises(ValueError) as problem:
        Settings(_env_file=None)
    assert [(item["loc"], item["type"]) for item in problem.value.errors()] == [(("mysql_user",), "missing"), (("mysql_password",), "missing")]
