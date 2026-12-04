@echo off
REM Menjalankan server lokal lalu membuka Hand Effects di browser.
REM JANGAN tutup jendela hitam ini selama memakai efeknya.
cd /d "%~dp0"
echo ==================================================
echo  Hand Effects - server lokal
echo  Alamat: http://localhost:8765
echo  Biarkan jendela ini terbuka. Tutup untuk berhenti.
echo ==================================================
REM buka browser 2 detik setelah server mulai (supaya server sudah siap)
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start "" http://localhost:8765"
py -3.13 -m http.server 8765 --bind 127.0.0.1
echo.
echo Server berhenti. Kalau ada error "address already in use", port 8765 sedang dipakai program lain.
pause
