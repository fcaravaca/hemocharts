"""Serve the playground web folder, resolved relative to this file.

Usage: python3 serve.py [port]   (default 8124)
"""
from functools import partial
from http.server import HTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from sys import argv

ROOT = Path(__file__).resolve().parent / "web"


def main() -> None:
    port = int(argv[1]) if len(argv) > 1 else 8124
    handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT))
    server = HTTPServer(("127.0.0.1", port), handler)
    print(f"serving {ROOT} at http://localhost:{port}/")
    server.serve_forever()


if __name__ == "__main__":
    main()
