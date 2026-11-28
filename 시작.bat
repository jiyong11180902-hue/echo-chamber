@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo echo-chamber 사이트를 시작합니다. 끄려면 이 창에서 Ctrl+C 를 누르세요.
echo 공개 페이지: http://127.0.0.1:3000   어드민: http://127.0.0.1:3000/admin
node server.js
pause
