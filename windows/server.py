from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from contextlib import closing
from urllib.parse import parse_qs, unquote, urlsplit
import errno
import http.client
import json
import os
import re
import sys
import webbrowser

ROOT = Path(__file__).resolve().parent
def _resolve_site():
    args = sys.argv[1:]
    for i, a in enumerate(args):
        if a in ('-site', '--site'):
            if i + 1 == len(args) or not args[i + 1].strip():
                raise SystemExit('请在 -site 后指定站点目录。')
            return Path(args[i + 1]).resolve()
        if a.startswith(('-site=', '--site=')):
            value = a.split('=', 1)[1]
            if not value.strip():
                raise SystemExit('请在 -site 后指定站点目录。')
            return Path(value).resolve()
    env_site = os.environ.get('PLANET_SITE', '').strip()
    if env_site:
        return Path(env_site).resolve()
    return ROOT.parent / 'site'

SITE = _resolve_site()
PORT = 18971
APP_VERSION = '1.8.0.1'
PORT_FILE = ROOT / '本机端口.txt'
BUILD = b'1801'
IDENTITY = '/__planet_atlas_build__'

class Server(ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = True
    request_queue_size = 128  # Absorb parallel connections while the browser loads the engine scripts.

def _is_loopback_host(host_header):
    if not host_header:
        return True
    h = host_header.strip().lower()
    if h.startswith('['):
        end = h.find(']')
        if end < 0:
            return False
        name = h[1:end]
    else:
        name = h.split(':', 1)[0]
    return name in ('127.0.0.1', 'localhost', '::1')

class Handler(SimpleHTTPRequestHandler):
    # 长连接：浏览器加载六十多个引擎脚本时复用连接，不再每个文件新开一次；
    # 设 60s 空闲读超时防止浏览器半开/空闲持久连接永久挂起线程和句柄。
    protocol_version = 'HTTP/1.1'
    timeout = 60
    # 首页和引擎资源均显式给出类型，避免第一次猜类型时遍历 Windows 注册表。
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".json": "application/json",
        ".svg": "image/svg+xml",
        ".webp": "image/webp",
        ".jpg": "image/jpeg",
        ".png": "image/png",
        ".ttf": "font/ttf",
        ".woff2": "font/woff2",
        ".wasm": "application/wasm",
        ".zip": "application/zip",
    }

    def handle(self):
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            # 浏览器取消资源请求或关闭闲置长连接时，仅结束这条连接。
            self.close_connection = True

    def _check_host(self):
        if not _is_loopback_host(self.headers.get('Host', '')):
            self.send_error(403, 'Forbidden')
            return False
        return True

    def do_GET(self):
        if not self._check_host():
            return
        if urlsplit(self.path).path != IDENTITY:
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain')
        self.send_header('Content-Length', str(len(BUILD)))
        self.end_headers()
        self.wfile.write(BUILD)

    def do_HEAD(self):
        if not self._check_host():
            return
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
        # 地区分配线程通过共享内存交换本期供需量。
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        # 构建标记随发布刷新，仅 200 响应的版本化非 HTML 资源可以长期缓存；
        # 其余文件（页面、错误响应、字体表、素材清单）每次向本机校验，没改动时只回 304
        if self.command in ('GET', 'HEAD'):
            parts = urlsplit(self.path)
            qs = parse_qs(parts.query)
            status_code = getattr(self, '_status_code', 200)
            lower_path = unquote(parts.path).lower()
            no_immutable = lower_path.endswith(('.html', '/')) or lower_path in (IDENTITY, '/__mods/sw.js', '/mod-catalog.json', '/manifest.json')
            if status_code in (200, 304) and ('v' in qs or 'build' in qs) and not no_immutable:
                self.send_header('Cache-Control', 'public, max-age=31536000, immutable')
            else:
                self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

def _catalog_build(stream):
    limit = 2 << 20
    data = stream.read(limit + 1)
    if len(data) > limit:
        return None
    try:
        catalog = json.loads(data)
    except (ValueError, RecursionError):
        return None
    build = catalog.get('build') if isinstance(catalog, dict) else None
    return build if isinstance(build, str) and re.fullmatch('[0-9a-f]{64}', build) else None

def _same_instance(port, entry):
    # 只向被占用的本机端口探测，不跟随重定向。
    with closing(http.client.HTTPConnection('127.0.0.1', port, timeout=0.35)) as local:
        for path, expected in ((IDENTITY, BUILD), ('/', entry)):
            local.request('GET', path)
            with local.getresponse() as resp:
                if resp.status != 200 or resp.read(len(expected) + 1) != expected:
                    return False
        with (SITE / 'mod-catalog.json').open('rb') as f:
            want = _catalog_build(f)
        if not want:
            return False
        local.request('GET', '/mod-catalog.json')
        with local.getresponse() as resp:
            return resp.status == 200 and _catalog_build(resp) == want

def start_local():
    index = SITE / 'index.html'
    if not index.is_file() or not index.stat().st_size:
        raise OSError(f'指定的站点目录 {SITE} 缺少可用的 index.html，请检查 -site 或 PLANET_SITE')
    entry = index.read_bytes()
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
            if error.errno not in (errno.EADDRINUSE, errno.EACCES) and getattr(error, 'winerror', None) not in (10013, 10048):
                raise
        try:
            if _same_instance(port, entry):
                return port, None
        except (OSError, http.client.HTTPException):
            pass
    raise OSError('预留的本机端口都在使用中')

if __name__ == '__main__':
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
