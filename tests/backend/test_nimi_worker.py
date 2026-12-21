import os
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


def test_python_dotenv_disabled_blocks_env_file_loading(tmp_path):
    script = textwrap.dedent("""
        import os
        from data_formulator import app as df_app
        print(os.environ.get("NIMI_WEB_TLS_CERT", ""), flush=True)
        print(df_app.app.debug, flush=True)
    """)
    env = {
        **os.environ,
        "PYTHON_DOTENV_DISABLED": "1",
        "DATA_FORMULATOR_HOME": str(tmp_path),
    }
    env.pop("NIMI_WEB_TLS_CERT", None)
    result = subprocess.run(
        [sys.executable, "-c", script],
        capture_output=True,
        text=True,
        env=env,
        timeout=30,
        check=True,
    )
    lines = result.stdout.splitlines()
    assert lines[-2] == ""
    assert lines[-1] == "False"
