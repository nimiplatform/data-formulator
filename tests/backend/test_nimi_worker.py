import subprocess
import sys
import textwrap
from concurrent.futures import ThreadPoolExecutor

import pytest


@pytest.mark.skipif(sys.platform != "win32", reason="Windows probes inherited standard handles")
def test_child_initialization_and_output_leave_the_host_channel_usable():
    script = textwrap.dedent("""
        import subprocess, sys, threading
        from data_formulator.nimi_worker import open_host_streams

        ready = threading.Event()
        reader, writer = open_host_streams()

        def listen():
            ready.set()
            print(reader.readline().rstrip(), file=writer, flush=True)

        thread = threading.Thread(target=listen)
        thread.start()
        ready.wait()
        import numpy
        subprocess.run([sys.executable, "-c", "print('child ready', flush=True)"], check=True)
        print("worker ready", file=writer, flush=True)
        thread.join()
    """)
    with subprocess.Popen(
        [sys.executable, "-c", script],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    ) as worker, ThreadPoolExecutor(max_workers=1) as pool:
        try:
            assert pool.submit(worker.stdout.readline).result(timeout=30).strip() == "worker ready"
        finally:
            worker.stdin.write("host message\n")
            worker.stdin.close()
        assert worker.stdout.readline().strip() == "host message"
        assert worker.wait(timeout=10) == 0
        assert worker.stderr.read().strip() == "child ready"
