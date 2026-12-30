import hashlib
import importlib.util
import json
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("planet_server", Path(__file__).resolve().parents[1] / "windows/server.py")
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)


class ServerSiteIdentityTests(unittest.TestCase):
    def test_explicit_site_never_uses_environment_on_error(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "index.html").write_text("old", encoding="utf-8")
            with patch.dict(server.os.environ, PLANET_SITE=folder):
                with patch.object(server.sys, "argv", ["server.py", "-site", str(root / "missing")]):
                    with patch.object(server, "SITE", server._resolve_site()):
                        with self.assertRaisesRegex(OSError, "index.html"):
                            server.start_local()
                for flag in ["-site", "--site="]:
                    with patch.object(server.sys, "argv", ["server.py", flag]), self.assertRaises(SystemExit):
                        server._resolve_site()

    def test_static_instance_needs_matching_catalog(self):
        entry = b"<!doctype html>"
        with TemporaryDirectory() as folder:
            local, running = Path(folder) / "local", Path(folder) / "running"
            for site in [local, running]:
                site.mkdir()
                (site / "index.html").write_bytes(entry)
                (site / "mod-catalog.json").write_text(
                    json.dumps({"build": hashlib.sha256(b"old engine").hexdigest()}), encoding="utf-8"
                )
            handler = partial(server.Handler, directory=str(running))
            with server.Server(("127.0.0.1", 0), handler) as httpd, patch.object(server, "SITE", local):
                thread = Thread(target=httpd.serve_forever, args=(0.01,), daemon=True)
                thread.start()
                try:
                    self.assertTrue(server._same_instance(httpd.server_port, entry))
                    self.assertFalse(server._same_instance(httpd.server_port, b"different homepage"))
                    (local / "mod-catalog.json").write_text(
                        json.dumps({"build": hashlib.sha256(b"new engine").hexdigest()}), encoding="utf-8"
                    )
                    self.assertFalse(server._same_instance(httpd.server_port, entry))
                    for invalid in ["{}", '{"build":null}', '{"build":"bad"}', "{"]:
                        for site in [local, running]:
                            (site / "mod-catalog.json").write_text(invalid, encoding="utf-8")
                        self.assertFalse(server._same_instance(httpd.server_port, entry))
                finally:
                    httpd.shutdown()
                    thread.join()


if __name__ == "__main__":
    unittest.main()
