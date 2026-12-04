"""
Jalankan Hand Effects dari terminal.

    py jalankan.py

- Menyalakan server lokal untuk folder web/
- Membuka efeknya di jendela aplikasi tersendiri (Edge/Chrome mode --app, tanpa tab & alamat)
- Menampilkan gestur yang terdeteksi di terminal ini
- Tekan Ctrl+C di terminal untuk berhenti

Kenapa tidak murni Python? MediaPipe versi Python diblokir Smart App Control di PC ini,
jadi deteksi tangannya dijalankan oleh MediaPipe versi browser (WebAssembly).
"""
import http.server
import os
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
from functools import partial

PORT = 8765
HERE = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = HERE
URL = f"http://localhost:{PORT}/"


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        # app.js mengirim kabar gestur ke sini, lalu ditampilkan di terminal
        if self.path == "/event":
            n = int(self.headers.get("Content-Length", 0) or 0)
            msg = self.rfile.read(min(n, 200)).decode("utf-8", "replace")
            print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)
            self.send_response(204)
            self.end_headers()
        else:
            self.send_error(404)

    def log_message(self, fmt, *args):
        pass  # sembunyikan log GET supaya terminal bersih


def find_browser():
    """Cari Edge atau Chrome untuk membuka jendela mode aplikasi."""
    candidates = [
        shutil.which("msedge"),
        shutil.which("chrome"),
        os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
        os.path.expandvars(r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"),
        os.path.expandvars(r"%LocalAppData%\Google\Chrome\Application\chrome.exe"),
    ]
    for c in candidates:
        if c and os.path.isfile(c):
            return c
    return None


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # supaya emoji aman
    handler = partial(Handler, directory=WEB_DIR)
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    except OSError:
        print(f"[!] Port {PORT} sudah dipakai. Tutup JALANKAN.bat / server lain dulu, lalu coba lagi.")
        sys.exit(1)

    threading.Thread(target=server.serve_forever, daemon=True).start()
    print("=" * 52)
    print(" Hand Effects  |  server:", URL)
    print(" 👎 Jempol bawah = Hujan + Petir")
    print(" 🫰 Love         = Flying Love")
    print(" 🤘 Metal        = Disko + Laser")
    print(" Tekan Ctrl+C di sini untuk berhenti.")
    print("=" * 52)

    browser = find_browser()
    if "--no-browser" in sys.argv:
        print("(--no-browser) Buka sendiri:", URL, "\n")
    elif browser:
        subprocess.Popen([browser, f"--app={URL}", "--window-size=1100,800"])
        print("Jendela Hand Effects dibuka. Klik ▶ Mulai kamera di jendela itu.\n")
    else:
        webbrowser.open(URL)
        print("Edge/Chrome tidak ditemukan, dibuka di browser bawaan.\n")

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\nBerhenti. Sampai jumpa!")
        server.shutdown()


if __name__ == "__main__":
    main()
