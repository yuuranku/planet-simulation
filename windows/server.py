from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import build_opener, ProxyHandler
from urllib.parse import parse_qs, urlsplit
import errno
import http.client
import os
import sys
import webbrowser

ROOT = Path(__file__).resolve().parent
def _resolve_site():
    args = sys.argv[1:]
    for i, a in enumerate(args):
        if a in ('-site', '--site') and i + 1 < len(args):
            return Path(args[i + 1]).resolve()
        if a.startswith('-site='):
            return Path(a.split('=', 1)[1]).resolve()
        if a.startswith('--site='):
            return Path(a.split('=', 1)[1]).resolve()
    env_site = os.environ.get('PLANET_SITE', '').strip()
    if env_site:
        return Path(env_site).resolve()
    return ROOT.parent / 'site'

SITE = _resolve_site()
PORT = 18971
APP_VERSION = '1.7.11'
PORT_FILE = ROOT / '本机端口.txt'
BUILD = b'1711'
IDENTITY = '/__planet_atlas_build__'

class Server(ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = True
    request_queue_size = 128  # Absorb parallel connections while the browser loads the engine scripts.

class Handler(SimpleHTTPRequestHandler):
    # 长连接：浏览器加载六十多个引擎脚本时复用连接，不再每个文件新开一次
    protocol_version = 'HTTP/1.1'
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2"}

    def do_GET(self):
        if urlsplit(self.path).path != IDENTITY:
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain')
        self.send_header('Content-Length', str(len(BUILD)))
        self.end_headers()
        try:
            self.wfile.write(BUILD)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def do_HEAD(self):
        if urlsplit(self.path).path != IDENTITY:
            return super().do_HEAD()
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain')
        self.send_header('Content-Length', str(len(BUILD)))
        self.end_headers()

    def send_response(self, code, message=None):
        self._status_code = code
        super().send_response(code, message)

    def log_message(self, format, *args):
        pass

    def end_headers(self):
        # 构建标记随发布刷新，仅 200 响应的版本化非 HTML 资源可以长期缓存；
        # 其余文件（页面、错误响应、字体表、素材清单）每次向本机校验，没改动时只回 304
        if self.command in ('GET', 'HEAD'):
            parts = urlsplit(self.path)
            path = parts.path
            qs = parse_qs(parts.query)
            status_code = getattr(self, '_status_code', 200)
            if status_code in (200, 304) and ('v' in qs or 'build' in qs) and not path.lower().endswith(('.html', '/')):
                self.send_header('Cache-Control', 'public, max-age=31536000, immutable')
            else:
                self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

if not (SITE / 'index.html').is_file():
    print('未找到网页文件。请完整解压压缩包，不要移动或删除其中的文件。')
    sys.exit(1)

def start_local():
    local = build_opener(ProxyHandler({}))
    entry = (SITE / 'index.html').read_bytes()
    try:
        preferred = int(PORT_FILE.read_text(encoding='ascii').strip())
    except (OSError, ValueError):
        preferred = PORT
    ports = list(range(PORT, PORT + 25))
    if preferred in ports:
        ports.remove(preferred)
        ports.insert(0, preferred)
    for port in ports:
        try:
            return port, Server(('127.0.0.1', port), partial(Handler, directory=str(SITE)))
        except OSError as error:
            if error.errno not in (errno.EADDRINUSE, errno.EACCES):
                raise
        try:
            with local.open(f'http://127.0.0.1:{port}{IDENTITY}', timeout=0.35) as bresp:
                same_build = bresp.read(len(BUILD) + 1) == BUILD
            if same_build:
                with local.open(f'http://127.0.0.1:{port}/index.html', timeout=0.35) as response:
                    if response.read(len(entry) + 1) == entry:
                        return port, None
        except (OSError, http.client.HTTPException):
            pass
    raise OSError('预留的本机端口都在使用中')

try:
    port, server = start_local()
except OSError as error:
    print(f'本机服务启动失败，{error}')
    sys.exit(1)

if port != PORT or PORT_FILE.exists():
    try:
        PORT_FILE.write_text(str(port), encoding='ascii')
    except OSError:
        print('本目录不可写，本次使用的端口无法保存。')
url = f'http://127.0.0.1:{port}/?v={APP_VERSION}'
print(f'星球推演 {APP_VERSION} 已启动。', flush=True)
print(url, flush=True)
if port != PORT:
    print(f'正在使用备用端口 {port}。浏览器按端口分开保存世界和资料库。切回原端口的方法见使用说明。', flush=True)
if '--no-browser' not in sys.argv:
    # os.startfile 仅 Windows 可用；webbrowser 在三平台均可调用，
    # 无图形界面（如无桌面环境的 Linux 服务器）时返回 False，只提示地址即可。
    try:
        opened = webbrowser.open(url)
    except Exception:
        opened = False
    if not opened:
        print('请在浏览器中打开上面的地址。', flush=True)
if server is None:
    sys.exit(0)
print('请保持此窗口打开，关闭窗口即可停止。', flush=True)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    server.server_close()
