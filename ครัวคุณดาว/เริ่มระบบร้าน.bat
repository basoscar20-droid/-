@echo off
chcp 65001 >nul
title ระบบร้านอาหาร ครัวคุณดาว (Krua Khun Dao Server)
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo.
  echo [!] ไม่พบโปรแกรม Node.js ในเครื่องนี้
  echo     กรุณาดาวน์โหลดและติดตั้งฟรีที่ https://nodejs.org (เวอร์ชัน LTS)
  echo.
  pause
  exit /b
)

echo กำลังเปิดระบบร้านครัวคุณดาว...
echo.
start "" "http://localhost:3000/orders.html"
node server.js
pause
