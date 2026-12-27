#!/usr/bin/env python3
"""Serves the app the way GitHub Pages does:  python3 tools/serve.py  then open http://localhost:8770/emulsion/"""
import functools, http.server, pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent


class Pages(http.server.SimpleHTTPRequestHandler):
    where = root
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.webmanifest': 'application/manifest+json', '.js': 'application/javascript; charset=utf-8', '.woff2': 'font/woff2', '.onnx': 'application/octet-stream', '.gz': 'application/gzip'}

    def translate_path(self, path):
        path = path.split('?')[0].split('#')[0]
        return str(self.where / path[len('/emulsion/'):]) if path.startswith('/emulsion/') and '..' not in path else '/nowhere'

    def end_headers(self):
        self.send_header('Cache-Control', 'max-age=600'); super().end_headers()

    def log_message(self, *a): pass


def server(port, where=root): return http.server.ThreadingHTTPServer(('127.0.0.1', port), type('Here', (Pages,), {'where': pathlib.Path(where)}))


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8770; print(f'http://localhost:{port}/emulsion/'); server(port).serve_forever()
