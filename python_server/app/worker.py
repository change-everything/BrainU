"""
推理子进程。推理会占满一个进程，内存或显存不足时还可能整个退出，放在子进程里不影响其他接口。
"""
import logging
import multiprocessing
import signal
from threading import Lock

logger = logging.getLogger("brainu.worker")


class SegmentationFailed(Exception):
    """分割没有完成，message 会显示给医生"""


def _serve(connection):
    """子进程：依次执行收到的任务，用同一个管道发回进度和结果"""
    signal.signal(signal.SIGINT, signal.SIG_IGN)  # 按 Ctrl+C 时由主进程负责结束
    logging.basicConfig(level=logging.INFO)

    from app.segmentation import InputError, Segmenter
    from app.storage import StorageError

    segmenter = Segmenter()
    while True:
        try:
            task = connection.recv()
        except EOFError:  # 主进程已退出
            return
        try:
            segmenter.run(*task, on_progress=lambda *progress: connection.send(("progress", progress)))
            connection.send(("done", None))
        except (InputError, StorageError) as error:
            logger.warning("分割没有完成：%s", error)
            connection.send(("failed", str(error)))
        except BrokenPipeError:
            return
        except Exception as error:
            logger.exception("分割出错")
            full = "out of memory" in str(error).lower() or isinstance(error, MemoryError)
            connection.send(("failed", "内存或显存不足，请关闭其他程序后重试" if full else "分割过程出错，请查看后端日志"))


class Worker:
    """首次使用时启动子进程，意外退出后下次自动重新启动"""

    def __init__(self, target=_serve):
        self._target = target
        self._context = multiprocessing.get_context("spawn")  # CUDA 不支持 fork
        self._process = self._connection = None
        self._starting = Lock()

    def _connect(self):
        with self._starting:
            if self._process is None or not self._process.is_alive():
                self._connection, remote = self._context.Pipe()
                self._process = self._context.Process(target=self._target, args=(remote,), daemon=True, name="brainu-segmentation")
                self._process.start()
                remote.close()  # 只留子进程那一份，它退出时这边才能读到结束
            return self._connection

    def run(self, task, on_progress):
        """执行一个任务直到结束。同一时间只能有一个调用"""
        connection = self._connect()
        try:
            connection.send(task)
            while True:
                kind, value = connection.recv()
                if kind == "done":
                    return value
                if kind == "failed":
                    raise SegmentationFailed(value)
                on_progress(*value)
        except (EOFError, OSError) as error:
            self._process.join(5)
            logger.error("推理子进程意外退出，退出码 %s", self._process.exitcode)
            raise SegmentationFailed("推理进程意外退出，可能是内存不足，请重试") from error

    def stop(self):
        if self._process is not None and self._process.is_alive():
            self._process.terminate()
            self._process.join(5)
