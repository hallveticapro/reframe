from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        for line in Path("dist/_headers").read_text().split("/assets/*")[0].splitlines()[1:]:
            key, value = line.strip().split(": ", 1)
            self.send_header(key, value)
        super().end_headers()


if __name__ == "__main__":
    from functools import partial

    ThreadingHTTPServer(("127.0.0.1", 8080), partial(Handler, directory="dist")).serve_forever()
