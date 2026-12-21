"""Run the upstream Flask workspace on a private loopback socket owned by Electron."""
import hmac
import multiprocessing
import os
import sys

from werkzeug.serving import make_server


def open_host_streams():
    reader, writer = sys.stdin, sys.stdout
    if sys.platform == "win32":
        # Windows native libraries and spawned Python processes probe standard
        # input and write diagnostics to standard output. Keep both off the RPC pipes.
        reader = os.fdopen(os.dup(reader.fileno()), encoding="utf-8")
        writer = os.fdopen(os.dup(writer.fileno()), "w", encoding="utf-8")
        with open(os.devnull) as empty:
            os.dup2(empty.fileno(), sys.stdin.fileno())
        os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    sys.stdout = sys.stderr
    return reader, writer


def main():
    from data_formulator import nimi_pipe
    nimi_pipe.channel = nimi_pipe.HostChannel(*open_host_streams())
    from data_formulator.app import app, configure_logging
    app.debug = False
    configure_logging()
    upstream = app.wsgi_app
    process_key = os.environ.pop("DF_PROCESS_KEY")
    workspace_id = os.environ["DF_WORKSPACE_ID"]
    renderer = os.environ["DF_RENDERER_ORIGIN"]

    def serve(environ, start_response):
        if not hmac.compare_digest(environ.get("HTTP_X_DF_PROCESS", ""), process_key):
            start_response("403 Forbidden", [("Content-Type", "text/plain")])
            return [b"Workspace access denied"]
        origin = environ.get("HTTP_ORIGIN")
        if origin and origin != renderer:
            start_response("403 Forbidden", [])
            return [b"Unexpected renderer origin"]
        environ["HTTP_X_IDENTITY_ID"] = "browser:" + workspace_id

        def reply(status, headers, exc_info=None):
            headers = [(k, v) for k, v in headers if not k.lower().startswith("access-control-")]
            if origin:
                headers += [("Access-Control-Allow-Origin", origin), ("Vary", "Origin"),
                            ("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS"),
                            ("Access-Control-Allow-Headers", "Content-Type,Accept-Language,X-Workspace-Id,X-DF-Request")]
            return start_response(status, headers, exc_info)
        if environ["REQUEST_METHOD"] == "OPTIONS":
            reply("204 No Content", [])
            return []
        def run_request():
            with nimi_pipe.channel.task(environ.get("HTTP_X_DF_REQUEST")):
                response = upstream(environ, reply)
                try:
                    yield from response
                finally:
                    if hasattr(response, "close"):
                        response.close()
        return run_request()

    server = make_server("127.0.0.1", 0, serve, threaded=True)
    nimi_pipe.channel.send({"port": server.server_port})
    server.serve_forever()


if __name__ == "__main__":
    multiprocessing.freeze_support()
    main()
