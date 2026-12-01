@echo off
chcp 65001 >nul
cd /d "%~dp0"

python -c "import playwright" 2>nul
if errorlevel 1 (
    echo [*] 首次运行，正在安装 playwright Python 包（复用本机 Chrome，无需下载浏览器）...
    pip install playwright
)

echo [*] 开始执行 AWS Quick 企业版批量上号...
python upload.py %*
pause
