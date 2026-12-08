@echo off
setlocal
chcp 65001 >nul
title 三叶动漫 · Windows 本机测试安装包
set "sanye_ps=pwsh.exe"
where %sanye_ps% >nul 2>nul
if errorlevel 1 (
  echo 需要 PowerShell 7。请先安装，然后重新打开此窗口。
  echo 下载地址：https://aka.ms/powershell
  pause
  exit /b 1
)
%sanye_ps% -NoProfile -ExecutionPolicy Bypass -File "%~dp0run.ps1" -Action installer %*
set "sanye_result=%errorlevel%"
if not "%sanye_result%"=="0" echo 打包失败，请查看上方提示和日志位置。
if "%sanye_result%"=="0" echo 打包成功，产物位置见上方输出。
pause
exit /b %sanye_result%
