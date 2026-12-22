"""真的启动子进程，检查结果、失败和意外退出"""
import os

import numpy as np
import pytest

from app import storage
from app.worker import SegmentationFailed, Worker


def fake_serve(connection):
    while True:
        task = connection.recv()
        if task == "crash":
            os._exit(9)
        connection.send(("progress", ("predicting", 1, 2)))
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
        assert seen == [("predicting", 1, 2)]
    finally:
        worker.stop()


def test_slices_have_fixed_colours_and_head_up():
    volume, labels = np.zeros((155, 240, 240), np.int16), np.zeros((155, 240, 240), np.uint8)
    volume[100, 95, 150], labels[100, 95, 150] = 500, 1
    names = {}
    for name, content in storage.render_slices(volume, labels):
        names[name] = content
    assert len(names) == 2 * sum(storage.SLICE_COUNTS.values())

    from io import BytesIO
    from PIL import Image
    pixels = {view: np.asarray(Image.open(BytesIO(names[f"{view}/image_{i}.png"]))) for view, i in (("se", 100), ("seFont", 95), ("seSide", 150))}
    row = 239 - (100 + 42)  # 上方补零后上下翻转
    assert tuple(pixels["se"][95, 150]) == tuple(pixels["seFont"][row, 150]) == tuple(pixels["seSide"][row, 95]) == (255, 69, 0)
    assert all((image.reshape(-1, 3).sum(1) > 0).sum() == 1 for image in pixels.values())
