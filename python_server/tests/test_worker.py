"""真的启动子进程，检查结果、失败和意外退出"""
import os

import pytest

from app.worker import SegmentationFailed, Worker


def fake_serve(connection):
    while True:
        task = connection.recv()
        if task == "crash":
            os._exit(9)
        connection.send(("progress", ("predicting",)))
        connection.send(("failed", "缺少 T2 影像") if task == "fail" else ("done", f"{task}-{os.getpid()}"))


def test_worker_survives_failures_and_crashes():
    worker, seen = Worker(fake_serve), []
    try:
        first = worker.run("a", lambda *step: seen.append(step))
        with pytest.raises(SegmentationFailed, match="缺少 T2 影像"):
            worker.run("fail", lambda *step: None)
        assert worker.run("a", lambda *step: None) == first  # 普通失败不重启子进程
        with pytest.raises(SegmentationFailed, match="意外退出"):
            worker.run("crash", lambda *step: None)
        assert worker.run("a", lambda *step: None) not in (first, None)  # 崩溃后换了新的子进程
        assert seen == [("predicting",)]
    finally:
        worker.stop()
