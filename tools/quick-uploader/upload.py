#!/usr/bin/env python3
"""
AWS Quick Enterprise (QuickSight Directory) 批量上号器（异步并发 + 实时进度条版）
配合补丁版 kuk-888/aws-quick2api 使用：
  1. 读取 accounts.txt 中的企业版账号（账户名 用户名 密码 [邮箱] [可选代理]）
  2. 单浏览器实例多无痕上下文并发登录（互不串 Cookie，默认并发 3）
  3. 实时打印每个账号的阶段状态 + 总进度条 + 预计剩余时间
  4. 拦截 qbsproxy 请求自动提取含 aws-ds-refresh-token 的完整 Cookie 并通过 /v1/admin/keys 入池
"""

import argparse
import asyncio
import csv
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from http.cookiejar import CookieJar
from pathlib import Path
from typing import Dict, List, Optional, Tuple


ESSENTIAL_COOKIES = (
    "aws-directoryUserInfo",
    "aws-ds-access-token",
    "aws-ds-refresh-token",
    "JSESSIONID",
)


@dataclass
class AccountRow:
    line_no: int
    account_name: str  # e.g. "your_org"
    username: str      # e.g. "your_username"
    password: str
    email: str = ""
    proxy_url: str = ""


def log(msg: str) -> None:
    ts = time.strftime("%H:%M:%S")
    print(f"[{ts}] {msg}", flush=True)


def render_progress(done: int, total: int, ok: int, skip: int, fail: int, start_ts: float) -> str:
    width = 24
    ratio = (done / total) if total > 0 else 1.0
    filled = int(width * ratio)
    bar = "█" * filled + "░" * (width - filled)
    elapsed = time.time() - start_ts
    eta_str = "--"
    if done > 0 and done < total:
        eta = (elapsed / done) * (total - done)
        eta_str = f"{eta:.0f}s"
    elif done >= total:
        eta_str = "0s"
    return (
        f"进度 [{bar}] {done}/{total} ({ratio * 100:5.1f}%) | "
        f"成功:{ok} 跳过:{skip} 失败:{fail} | 已用:{elapsed:.0f}s 预计剩余:{eta_str}"
    )


class Quick2ApiAdminClient:
    def __init__(self, base_url: str, admin_password: str, timeout: int = 30):
        self.base_url = base_url.rstrip("/")
        self.admin_password = admin_password
        self.timeout = timeout
        self.cj = CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cj))

    def _req(self, method: str, path: str, body: Optional[dict] = None) -> dict:
        url = self.base_url + path
        data = None if body is None else json.dumps(body).encode("utf-8")
        headers = {
            "X-Console-CSRF": "1",
            "Accept": "application/json",
        }
        if data is not None:
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with self.opener.open(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                return json.loads(raw) if raw.strip() else {}
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"HTTP {e.code} {path}: {err_body[:300]}") from e

    def login(self) -> None:
        self._req("POST", "/v1/admin/login", {"password": self.admin_password})

    def list_existing_labels(self) -> Dict[str, str]:
        ov = self._req("GET", "/v1/admin/overview")
        mapping: Dict[str, str] = {}
        keys = ov.get("keyPool") or ov.get("keys") or ov.get("slots") or []
        for item in keys:
            sid = str(item.get("slotId") or item.get("id") or "")
            if not sid:
                continue
            for field in ("label", "email", "accountEmail", "username", "displayName"):
                val = str(item.get(field) or "").strip().lower()
                if val:
                    mapping[val] = sid
        return mapping

    def delete_key(self, slot_id: str) -> None:
        self._req("DELETE", f"/v1/admin/keys/{urllib.parse.quote(slot_id, safe='')}")

    def add_web_key(
        self,
        web_cred: str,
        label: str,
        proxy_url: str = "",
        group: str = "",
    ) -> dict:
        payload: Dict[str, object] = {
            "apiKey": web_cred,
            "enabled": True,
            "label": label,
        }
        if proxy_url:
            payload["proxyUrl"] = proxy_url
        if group:
            payload["group"] = group
        return self._req("POST", "/v1/admin/keys", payload)


def parse_accounts_file(path: Path, default_proxy: str = "") -> List[AccountRow]:
    if not path.exists():
        raise FileNotFoundError(f"找不到账号文件: {path}")
    rows: List[AccountRow] = []
    for idx, raw in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = re.split(r"[\t\s]+", line)
        if len(parts) < 3:
            log(f"[警告] 第 {idx} 行字段不足 3 列，已跳过: {line}")
            continue
        account_name, username, password = parts[0], parts[1], parts[2]
        email = ""
        proxy_url = default_proxy
        for extra in parts[3:]:
            if re.match(r"^(?:https?|socks5h?)://", extra, re.I):
                proxy_url = extra
            elif "@" in extra and not email:
                email = extra
        rows.append(
            AccountRow(
                line_no=idx,
                account_name=account_name,
                username=username,
                password=password,
                email=email,
                proxy_url=proxy_url,
            )
        )
    return rows


def playwright_proxy_dict(proxy_url: str) -> Optional[dict]:
    if not proxy_url:
        return None
    u = urllib.parse.urlparse(proxy_url)
    if not u.scheme or not u.hostname:
        return None
    server = f"{u.scheme}://{u.hostname}"
    if u.port:
        server += f":{u.port}"
    cfg = {"server": server}
    if u.username:
        cfg["username"] = urllib.parse.unquote(u.username)
    if u.password:
        cfg["password"] = urllib.parse.unquote(u.password)
    return cfg


def build_web_credential(host: str, slug: str, account_id: str, mbtc: str, cookies: List[dict]) -> Tuple[str, bool]:
    cookie_map: Dict[str, str] = {}
    for c in cookies:
        name = c.get("name", "")
        val = c.get("value", "")
        if name in ESSENTIAL_COOKIES and val:
            cookie_map[name] = val
    if "aws-ds-access-token" not in cookie_map:
        raise RuntimeError("未提取到 aws-ds-access-token Cookie")
    ordered = [f"{k}={cookie_map[k]}" for k in ESSENTIAL_COOKIES if k in cookie_map]
    cookie_str = "; ".join(ordered)
    has_refresh = "aws-ds-refresh-token" in cookie_map
    return f"web:{account_id}@{host}/{slug}|{mbtc}|{cookie_str}", has_refresh


async def fill_first_visible(page, selectors: List[str], value: str, timeout_ms: int = 1500) -> bool:
    deadline = time.time() + timeout_ms / 1000.0
    while time.time() < deadline:
        for sel in selectors:
            loc = page.locator(sel).first
            try:
                if await loc.is_visible(timeout=120):
                    await loc.fill(value)
                    return True
            except Exception:
                pass
        await asyncio.sleep(0.15)
    return False


async def click_next_or_submit(page) -> None:
    for sel in [
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("下一步")',
        'button:has-text("Next")',
        'button:has-text("登录")',
        'button:has-text("Sign in")',
    ]:
        loc = page.locator(sel).first
        try:
            if await loc.is_visible(timeout=150):
                await loc.click()
                return
        except Exception:
            pass
    await page.keyboard.press("Enter")


async def login_and_extract_credential(
    browser,
    acc: AccountRow,
    tag: str,
    region: str,
    timeout_sec: int,
    headless: bool,
) -> Tuple[str, str]:
    ctx_kwargs = {
        "viewport": {"width": 1200, "height": 800},
        "ignore_https_errors": False,
    }
    p_dict = playwright_proxy_dict(acc.proxy_url)
    if p_dict:
        ctx_kwargs["proxy"] = p_dict

    context = await browser.new_context(**ctx_kwargs)
    page = await context.new_page()

    # Block heavy non-essential resources (fonts/media) to speed up login & chat page load
    async def block_heavy(route):
        if route.request.resource_type in ("font", "media"):
            await route.abort()
        else:
            await route.continue_()

    await page.route("**/*", block_heavy)

    captured: Dict[str, str] = {}

    def on_request(req):
        url = req.url
        if "qbsproxy" not in url and "wsproxy" not in url:
            return
        u = urllib.parse.urlparse(url)
        qs = urllib.parse.parse_qs(u.query)
        mbtc = (qs.get("mbtc") or [""])[0] or req.headers.get("x-amzn-csrf-token", "")
        if mbtc:
            mbtc = urllib.parse.unquote(mbtc)
        m_acct = re.search(r"/quicksight/accounts/(\d{8,16})/", u.path) or re.search(
            r"awsAccountId=(\d{8,16})", u.query
        )
        m_slug = re.search(r"/sn/account/([^/]+)/", u.path)
        if mbtc and m_acct:
            captured["host"] = u.hostname or f"{region}.quicksight.aws.amazon.com"
            captured["account_id"] = m_acct.group(1)
            captured["slug"] = m_slug.group(1) if m_slug else acc.account_name
            captured["mbtc"] = mbtc

    page.on("request", on_request)

    try:
        start_url = f"https://{region}.quicksight.aws.amazon.com/sn/account/{urllib.parse.quote(acc.account_name)}/start/chat"
        log(f"{tag} -> 打开登录页...")
        await page.goto(start_url, wait_until="domcontentloaded", timeout=30000)

        deadline = time.time() + timeout_sec
        filled_account = False
        filled_user = False
        filled_pass = False
        warned_captcha = False
        logged_capture = False

        while time.time() < deadline:
            if captured.get("mbtc") and captured.get("account_id"):
                if not logged_capture:
                    log(f"{tag} -> 已捕获 qbsproxy 会话，提取 Cookie...")
                    logged_capture = True
                cookies = await context.cookies()
                has_at = any(c.get("name") == "aws-ds-access-token" for c in cookies)
                has_rt = any(c.get("name") == "aws-ds-refresh-token" for c in cookies)
                if has_at:
                    # Wait up to 0.5s extra if refresh token hasn't landed yet
                    if not has_rt:
                        await asyncio.sleep(0.5)
                        cookies = await context.cookies()
                    web_cred, has_rt = build_web_credential(
                        captured["host"],
                        captured["slug"],
                        captured["account_id"],
                        captured["mbtc"],
                        cookies,
                    )
                    info = f"acct={captured['account_id']} refresh={'YES' if has_rt else 'NO'}"
                    return web_cred, info

            body_text = ""
            try:
                body_text = await page.locator("body").inner_text(timeout=300)
            except Exception:
                pass

            if any(k in body_text.lower() for k in ("captcha", "human", "输入上方显示的字符", "人机验证")):
                if headless:
                    raise RuntimeError("触发人机验证，请去掉 --headless 用可视化模式手动通过")
                if not warned_captcha:
                    log(f"{tag} [人工协助] 检测到人机校验，请在浏览器窗口中手动完成后等待自动继续...")
                    warned_captcha = True
                await asyncio.sleep(0.6)
                continue

            if not filled_account and (
                "Quick 账户名称" in body_text or "Account name" in body_text or "account name" in body_text.lower()
            ):
                if await fill_first_visible(
                    page,
                    ['input[name="accountName"]', 'input[id*="account" i]', 'input[type="text"]'],
                    acc.account_name,
                    timeout_ms=1000,
                ):
                    filled_account = True
                    log(f"{tag} -> 已填账户名 {acc.account_name}")
                    await click_next_or_submit(page)
                    await asyncio.sleep(0.5)
                    continue

            if not filled_user and (
                "用户名" in body_text or "Username" in body_text or "email" in body_text.lower()
            ):
                pw_vis = False
                try:
                    pw_vis = await page.locator('input[type="password"]').first.is_visible(timeout=120)
                except Exception:
                    pass
                if not pw_vis:
                    if await fill_first_visible(
                        page,
                        ['input[name="username"]', 'input[id*="user" i]', 'input[type="text"]', 'input[type="email"]'],
                        acc.username,
                        timeout_ms=1000,
                    ):
                        filled_user = True
                        log(f"{tag} -> 已填用户名，等待密码页...")
                        await click_next_or_submit(page)
                        await asyncio.sleep(0.5)
                        continue

            if not filled_pass:
                try:
                    pw = page.locator('input[type="password"]').first
                    if await pw.is_visible(timeout=150):
                        await pw.fill(acc.password)
                        filled_pass = True
                        log(f"{tag} -> 已填密码，等待跳转聊天页...")
                        await click_next_or_submit(page)
                        await asyncio.sleep(0.6)
                        continue
                except Exception:
                    pass

            if filled_pass and any(
                err in body_text
                for err in ("账户名称无效", "不正确", "Incorrect", "Authentication failed")
            ):
                raise RuntimeError("账号或密码校验失败（请检查 accounts.txt 中的凭据）")

            await asyncio.sleep(0.25)

        raise RuntimeError(f"等待 {timeout_sec}s 超时，未捕获到 qbsproxy 会话（当前页面: {page.url}）")
    finally:
        await context.close()


async def run_batch(args, cfg: dict, base_dir: Path, admin: Quick2ApiAdminClient, existing: Dict[str, str], accounts: List[AccountRow]) -> int:
    default_region = cfg.get("default_region", "us-east-1")
    browser_channel = cfg.get("browser_channel", "chrome")
    headless = True if args.headless else (False if args.headed else bool(cfg.get("headless", False)))
    timeout_sec = int(cfg.get("login_timeout_sec", 90))
    delay_sec = float(cfg.get("delay_between_accounts_sec", 0.5))
    default_group = cfg.get("default_group", "")
    concurrency = max(1, int(args.concurrency if args.concurrency else cfg.get("concurrency", 3)))

    try:
        from playwright.async_api import async_playwright
    except ImportError:
        log("[错误] 未安装 playwright，请先运行: pip install playwright")
        return 1

    total = len(accounts)
    log(f"读取到 {total} 个待上企业号 | 并发数: {concurrency} | 模式: {'无头' if headless else '可视化窗口'}")
    start_ts = time.time()
    stats = {"done": 0, "ok": 0, "skip": 0, "fail": 0}
    results: List[Tuple[str, str, str, str]] = []
    sem = asyncio.Semaphore(concurrency)
    admin_lock = asyncio.Lock()

    async with async_playwright() as p:
        launch_kwargs = {"headless": headless}
        if browser_channel:
            launch_kwargs["channel"] = browser_channel
        try:
            browser = await p.chromium.launch(**launch_kwargs)
        except Exception as e:
            log(f"[警告] 使用 channel={browser_channel} 启动失败 ({e})，回退到 msedge...")
            browser = await p.chromium.launch(headless=headless, channel="msedge")

        async def worker(idx: int, acc: AccountRow):
            tag = f"[{idx}/{total} {acc.username}]"
            t0 = time.time()
            async with sem:
                label = acc.username
                old_slot = existing.get(label.lower()) or (existing.get(acc.email.lower()) if acc.email else None)
                if old_slot and not args.replace and not args.dry_run:
                    stats["done"] += 1
                    stats["skip"] += 1
                    log(f"{tag} [跳过] 后台已存在 (slot={old_slot})，如需覆盖请加 --replace")
                    results.append((acc.account_name, acc.username, "SKIPPED", f"exists slot={old_slot}"))
                    log(render_progress(stats["done"], total, stats["ok"], stats["skip"], stats["fail"], start_ts))
                    return

                try:
                    web_cred, info = await login_and_extract_credential(
                        browser, acc, tag, default_region, timeout_sec, headless
                    )
                    if args.dry_run:
                        stats["done"] += 1
                        stats["ok"] += 1
                        log(f"{tag} ✓ 试跑成功 ({time.time() - t0:.1f}s) | {info}")
                        results.append((acc.account_name, acc.username, "DRY_RUN_OK", info))
                    else:
                        log(f"{tag} -> 正在入池并同步额度...")
                        async with admin_lock:
                            if old_slot and args.replace:
                                await asyncio.to_thread(admin.delete_key, old_slot)
                            await asyncio.to_thread(
                                admin.add_web_key,
                                web_cred,
                                label,
                                acc.proxy_url,
                                default_group,
                            )
                        stats["done"] += 1
                        stats["ok"] += 1
                        log(f"{tag} ✓ 入池成功 ({time.time() - t0:.1f}s) | {info}")
                        results.append((acc.account_name, acc.username, "OK", info))
                except Exception as e:
                    stats["done"] += 1
                    stats["fail"] += 1
                    log(f"{tag} ✗ 失败 ({time.time() - t0:.1f}s) | {e}")
                    results.append((acc.account_name, acc.username, "FAILED", str(e)))

                log(render_progress(stats["done"], total, stats["ok"], stats["skip"], stats["fail"], start_ts))
                if delay_sec > 0:
                    await asyncio.sleep(delay_sec)

        try:
            await asyncio.gather(*(worker(i, acc) for i, acc in enumerate(accounts, 1)))
        finally:
            await browser.close()

    res_path = base_dir / "results.csv"
    with res_path.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["account_name", "username", "status", "detail"])
        w.writerows(results)

    elapsed = time.time() - start_ts
    log(f"=== 全部完成 ({elapsed:.1f}s): 成功 {stats['ok']} | 跳过 {stats['skip']} | 失败 {stats['fail']} ===")
    log(f"结果明细已保存至: {res_path}")
    return 0 if stats["fail"] == 0 else 2


def main() -> int:
    parser = argparse.ArgumentParser(description="AWS Quick 企业版批量上号器 (aws-quick2api)")
    parser.add_argument("-c", "--config", default="config.json", help="配置文件路径 (默认 config.json)")
    parser.add_argument("-a", "--accounts", default="accounts.txt", help="账号清单路径 (默认 accounts.txt)")
    parser.add_argument("-j", "--concurrency", type=int, default=0, help="并发上号数量（默认读取 config.json 的 concurrency=3）")
    parser.add_argument("--headless", action="store_true", help="强制无头模式运行（不弹浏览器窗口，更快）")
    parser.add_argument("--headed", action="store_true", help="强制可视化窗口运行（遇验证码可手动过）")
    parser.add_argument("--replace", action="store_true", help="若后台已存在同名账号，先删除旧槽位再覆盖导入")
    parser.add_argument("--dry-run", action="store_true", help="仅测试登录并提取凭证，不推送到 aws-quick2api")
    parser.add_argument("--check-admin", action="store_true", help="仅测试连接 aws-quick2api 管理台接口并退出")
    args = parser.parse_args()

    base_dir = Path(__file__).resolve().parent
    cfg_path = Path(args.config) if Path(args.config).is_absolute() else base_dir / args.config
    acc_path = Path(args.accounts) if Path(args.accounts).is_absolute() else base_dir / args.accounts

    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    admin = Quick2ApiAdminClient(cfg["gateway_url"], cfg["admin_password"])
    log(f"连接管理台: {cfg['gateway_url']} ...")
    admin.login()
    existing = admin.list_existing_labels()
    log(f"管理台登录成功，当前已有槽位/标签索引: {len(existing)} 项")

    if args.check_admin:
        return 0

    accounts = parse_accounts_file(acc_path, default_proxy=cfg.get("default_proxy", ""))
    if not accounts:
        log(f"[!] {acc_path} 中没有有效账号，请先粘贴账号后再运行。")
        return 1

    return asyncio.run(run_batch(args, cfg, base_dir, admin, existing, accounts))


if __name__ == "__main__":
    sys.exit(main())
