"""App-owned UTF-8 channel between the Python workspace and its Electron host."""
import json
import queue
from flask import has_request_context, request as flask_request
import threading
import uuid
from contextlib import contextmanager


class HostChannel:
    def __init__(self, reader, writer):
        self.reader = reader
        self.writer = writer
        self.pending = {}
        self.lock = threading.Lock()
        self.closed = False
        self.tasks = {}
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        try:
            for line in self.reader:
                reply = json.loads(line)
                with self.lock:
                    if "cancelTask" in reply:
                        event = self.tasks.get(reply["cancelTask"])
                        if event is not None:
                            event.set()
                        for owner, target in self.pending.values():
                            if owner == reply["cancelTask"]:
                                target.put({"error": "Analysis canceled"})
                        continue
                    pending = self.pending.get(reply["id"])
                if pending is not None:
                    pending[1].put(reply)
        finally:
            with self.lock:
                self.closed = True
                for _, target in self.pending.values():
                    target.put({"error": "Data Formulator host disconnected"})

    def send(self, packet):
        with self.lock:
            if self.closed:
                raise RuntimeError("Data Formulator host disconnected")
            self.writer.write(json.dumps(packet, ensure_ascii=False) + "\n")
            self.writer.flush()

    @contextmanager
    def task(self, task_id):
        if not task_id:
            yield
            return
        with self.lock:
            self.tasks[task_id] = threading.Event()
        try:
            yield
        finally:
            with self.lock:
                self.tasks.pop(task_id, None)

    @contextmanager
    def request(self, operation, payload):
        request_id = uuid.uuid4().hex
        target = queue.Queue()
        task = flask_request.headers.get("X-DF-Request") if has_request_context() else None
        with self.lock:
            if task and self.tasks.get(task) and self.tasks[task].is_set():
                raise RuntimeError("Analysis canceled")
            self.pending[request_id] = (task, target)
        try:
            self.send({"id": request_id, "operation": operation, "payload": payload, "task": task})
            yield target
        finally:
            with self.lock:
                self.pending.pop(request_id, None)
            if not self.closed:
                self.send({"cancel": request_id})


channel = None


def call_host(operation, payload):
    if channel is None:
        raise RuntimeError("Open Data Formulator through Nimi Home to use this workspace")
    with channel.request(operation, payload) as replies:
        while True:
            reply = replies.get()
            if "error" in reply:
                raise RuntimeError(reply["error"])
            if "result" in reply:
                yield reply["result"]
                return
            yield reply["event"]
