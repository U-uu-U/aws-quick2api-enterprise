# AWS Quick 企业版批量上号器

配合本仓库的企业版 `aws-quick2api` 使用，通过本地 Chrome/Edge 异步多并发登录 QuickSight Directory 企业账号、自动提取含 `aws-ds-refresh-token` 的完整会话并推送入池。

## 使用方法

1. 复制配置与账号模板：
   - `config.example.json` → `config.json`（填入你的 `gateway_url` 和 `admin_password`）
   - `accounts.example.txt` → `accounts.txt`（按行粘贴 `账户名 用户名 密码 [邮箱] [可选代理]`）
2. 安装依赖（仅 Python 包，复用本机 Chrome 无需下载浏览器）：
   ```bash
   pip install playwright
   ```
3. 运行：
   ```bash
   # 可视化窗口并发上号（遇验证码可手动通过）
   python upload.py -j 3

   # 无头模式高并发批跑
   python upload.py --headless -j 6

   # 覆盖重导已存在账号
   python upload.py --replace
   ```
