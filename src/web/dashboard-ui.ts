/**
 * Precision Infrastructure Console (`GET /dashboard`).
 * Monochrome Geist/Linear engineering aesthetic:
 *  - Overview, Real-Time Request Logs (with Account Filter & Chat-Block Drawer),
 *  - Credentials & Quotas, Model Access Control (Single & Batch Enable/Disable),
 *  - Routing & Sticky Affinity, and Live Playground.
 */
export function renderDashboardHtml(dashboardPath = "/dashboard", nonce = ""): string {
  const serializedDashPath = JSON.stringify(dashboardPath).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect x='2' y='2' width='60' height='60' rx='15' fill='%23F4F4F5' stroke='%23D4D4D8' stroke-width='2.5'/%3E%3Cpath d='M32 12L49 22V42L32 52L15 42V22Z' fill='none' stroke='%2318181B' stroke-width='4' stroke-linejoin='round'/%3E%3Cpath d='M16 37L29.5 29V35.5L48 25' fill='none' stroke='%2318181B' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E" />
  <title>aws-quick-admin</title>
  <style>
    :root[data-theme="dark"] {
      color-scheme: dark;
      --bg: #0a0a0b;
      --panel: #111113;
      --panel-hover: #18181b;
      --subtle: #161619;
      --border: #242429;
      --border-strong: #34343c;
      --fg: #f4f4f5;
      --fg-muted: #a1a1aa;
      --fg-faint: #8e8e98;
      --cta-bg: #f4f4f5;
      --cta-fg: #09090b;
      --cta-hover: #dcdce0;
      --ok: #10b981;
      --warn: #f59e0b;
      --err: #ef4444;
      --track: #222227;
    }
    :root[data-theme="light"] {
      color-scheme: light;
      --bg: #fafafa;
      --panel: #ffffff;
      --panel-hover: #f4f4f5;
      --subtle: #f4f4f5;
      --border: #e4e4e7;
      --border-strong: #d4d4d8;
      --fg: #09090b;
      --fg-muted: #52525b;
      --fg-faint: #71717a;
      --cta-bg: #18181b;
      --cta-fg: #ffffff;
      --cta-hover: #27272a;
      --ok: #059669;
      --warn: #d97706;
      --err: #dc2626;
      --track: #e4e4e7;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { height: 100%; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "SF Pro Text", "PingFang SC", sans-serif;
      background: var(--bg);
      color: var(--fg);
      font-size: 13px;
      line-height: 1.5;
      font-variant-numeric: tabular-nums;
      -webkit-font-smoothing: antialiased;
    }
    .mono {
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
    }

    input, select, textarea {
      font: inherit;
      font-size: 12.5px;
      color: var(--fg);
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 5px 10px;
      transition: border-color 0.12s;
    }
    input:not([type="checkbox"]), select { height: 32px; }
    select {
      appearance: none; -webkit-appearance: none;
      padding-right: 28px;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23888888' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 9px center;
      cursor: pointer;
    }
    select:hover { border-color: var(--border-strong); }
    .c-sel-wrap { position: relative; display: inline-flex; align-items: center; }
    .c-sel-native { position: absolute !important; inset: 0; opacity: 0; pointer-events: none; width: 100%; height: 100%; }
    .c-sel-trigger {
      height: 32px; width: 100%; padding: 0 28px 0 10px;
      background: var(--bg); color: var(--fg); border: 1px solid var(--border); border-radius: 6px;
      font: inherit; font-size: 12.5px; font-weight: 400;
      display: inline-flex; align-items: center; justify-content: flex-start; gap: 6px;
      cursor: pointer; white-space: nowrap; text-align: left;
      transition: border-color 0.12s, background-color 0.12s;
    }
    .c-sel-trigger:hover { border-color: var(--border-strong); background: var(--panel-hover); }
    .c-sel-trigger.open { border-color: var(--fg-muted); }
    .c-sel-trigger-lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
    .c-sel-chev {
      position: absolute; right: 9px; top: 50%; transform: translateY(-50%);
      width: 12px; height: 12px; color: var(--fg-muted); pointer-events: none; transition: transform 0.14s ease;
    }
    .c-sel-trigger.open + .c-sel-chev { transform: translateY(-50%) rotate(180deg); }
    .c-sel-menu {
      position: fixed; z-index: 120; display: none;
      background: var(--panel); color: var(--fg); border: 1px solid var(--border-strong);
      border-radius: 8px; padding: 4px; min-width: 170px; max-height: 280px; overflow-y: auto;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.16);
    }
    .c-sel-menu.open { display: block; }
    .c-sel-opt {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      width: 100%; padding: 6px 9px; border-radius: 5px; border: none; background: transparent;
      color: var(--fg); font: inherit; font-size: 12.5px; font-weight: 400; text-align: left; cursor: pointer;
    }
    .c-sel-opt:hover { background: var(--panel-hover); }
    .c-sel-opt.active { background: var(--subtle); font-weight: 500; }
    .c-sel-chk { width: 13px; height: 13px; flex-shrink: 0; color: var(--ok); opacity: 0; }
    .c-sel-opt.active .c-sel-chk { opacity: 1; }
    input[type="checkbox"] { width: 15px; height: 15px; padding: 0; cursor: pointer; accent-color: var(--cta-bg); }
    input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible, .clickable-row:focus-visible {
      outline: 2px solid var(--fg-muted);
      outline-offset: 2px;
    }
    .switch input:focus-visible + .slider {
      outline: 2px solid var(--fg-muted);
      outline-offset: 2px;
    }
    button {
      font: inherit;
      font-size: 12.5px;
      font-weight: 500;
      height: 32px;
      color: var(--fg);
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 0 12px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: background-color 0.12s, border-color 0.12s;
      white-space: nowrap;
    }
    button:hover { background: var(--panel-hover); border-color: var(--border-strong); }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-solid {
      background: var(--cta-bg);
      color: var(--cta-fg);
      border-color: var(--cta-bg);
    }
    .btn-solid:hover { background: var(--cta-hover); border-color: var(--cta-hover); }
    .btn-ghost { background: transparent; border-color: transparent; color: var(--fg-muted); padding: 5px 8px; }
    .btn-ghost:hover { background: var(--panel-hover); color: var(--fg); border-color: transparent; }
    .btn-danger { color: var(--err); }
    .btn-danger:hover { border-color: var(--err); background: rgba(239,68,68,0.06); }
    .btn-revoked { color: #7e22ce; border-color: rgba(126,34,206,0.4); }
    .btn-revoked:hover { border-color: #7e22ce; background: rgba(126,34,206,0.08); }
    .reason-revoked { color: #7e22ce; }
    :root[data-theme="dark"] .btn-revoked { color: #c084fc; border-color: rgba(192,132,252,0.45); }
    :root[data-theme="dark"] .btn-revoked:hover { border-color: #c084fc; background: rgba(192,132,252,0.12); }
    :root[data-theme="dark"] .reason-revoked { color: #c084fc; }
    .btn-xs { height: 24px; padding: 0 8px; font-size: 11.5px; border-radius: 4px; white-space: nowrap; }
    /* Action Dropdowns (unified pixel-for-pixel with .c-sel-menu & viewport-fixed to prevent clipping) */
    .act-dd { position: relative; display: inline-flex; align-items: center; }
    button.act-dd-trigger {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 0 10px 0 11px; font-weight: 500;
    }
    .act-dd.open button.act-dd-trigger { border-color: var(--fg-muted); background: var(--panel-hover); }
    .act-dd-chev {
      width: 12px; height: 12px; color: var(--fg-muted); flex-shrink: 0;
      transition: transform 0.14s ease;
    }
    .act-dd.open .act-dd-chev { transform: rotate(180deg); }
    .act-dd-menu {
      position: fixed; z-index: 120; display: none;
      min-width: 156px; padding: 4px;
      background: var(--panel); color: var(--fg);
      border: 1px solid var(--border-strong); border-radius: 8px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.16);
    }
    .act-dd.open .act-dd-menu { display: block; }
    button.act-dd-item {
      display: flex; align-items: center; justify-content: flex-start; gap: 8px;
      width: 100%; height: auto; min-height: 0; padding: 6px 9px;
      border: none; border-radius: 5px; background: transparent;
      color: var(--fg); font-size: 12.5px; font-weight: 400; text-align: left;
      cursor: pointer; white-space: nowrap;
    }
    button.act-dd-item:hover:not(:disabled) { background: var(--panel-hover); border-color: transparent; }
    button.act-dd-item.danger { color: var(--err); }
    button.act-dd-item.danger:hover:not(:disabled) { background: rgba(239, 68, 68, 0.08); border-color: transparent; }
    .act-dd-sep { height: 1px; background: var(--border); margin: 4px 5px; }

    /* Login Gate */
    #loginGate {
      min-height: 100vh;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .login-box {
      width: 100%;
      max-width: 380px;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 28px 24px 22px;
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.06);
    }
    .login-head { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
    .login-mark {
      width: 24px; height: 24px; border: 1px solid var(--border-strong);
      border-radius: 5px; display: flex; align-items: center; justify-content: center;
    }
    .login-head h1 { font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }
    .login-desc { color: var(--fg-muted); font-size: 12px; margin-bottom: 18px; line-height: 1.55; }
    .login-form { display: flex; flex-direction: column; gap: 12px; }
    .login-form input { width: 100%; padding: 8px 11px; height: 36px; }
    .login-form button[type="submit"] { width: 100%; padding: 8px 12px; height: 36px; font-size: 13px; }
    .pwd-wrap { position: relative; display: flex; align-items: center; }
    .pwd-wrap input { padding-right: 36px; }
    .pwd-eye-btn {
      position: absolute; right: 4px; top: 50%; transform: translateY(-50%);
      width: 28px; height: 28px; padding: 0; border: none; background: transparent;
      color: var(--fg-muted); border-radius: 5px;
    }
    .pwd-eye-btn:hover { background: var(--panel-hover); color: var(--fg); border-color: transparent; }
    .login-err { color: var(--err); font-size: 12px; min-height: 16px; }
    .login-foot {
      margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--border);
      font-size: 11px; color: var(--fg-faint); text-align: center; line-height: 1.5;
    }

    /* App Shell */
    #appShell {
      display: none;
      min-height: 100vh;
      min-width: 0;
      max-width: 100%;
      grid-template-columns: 220px minmax(0, 1fr);
    }
    @media (max-width: 860px) {
      #appShell { grid-template-columns: 1fr; }
      aside {
        position: static !important;
        height: auto !important;
        border-right: none !important;
        border-bottom: 1px solid var(--border);
        padding: 10px 14px 10px !important;
      }
      .brand-row {
        padding: 0 2px 8px !important;
        margin-bottom: 8px !important;
      }
      .nav-list {
        flex-direction: row !important;
        overflow-x: auto;
        gap: 6px !important;
        padding-bottom: 2px;
        scrollbar-width: none;
      }
      .nav-list::-webkit-scrollbar { display: none; }
      .nav-item {
        width: auto !important;
        flex-shrink: 0;
        padding: 6px 10px !important;
        font-size: 12px !important;
        height: 32px;
      }
      .topbar {
        height: auto !important;
        min-height: 48px;
        padding: 8px 14px !important;
        flex-wrap: wrap;
        gap: 6px 10px !important;
      }
      .topbar-left { white-space: nowrap; flex-shrink: 0; font-size: 13.5px !important; }
      .topbar-right { flex-wrap: nowrap; gap: 2px !important; margin-left: auto; }
      .tb-icon-btn { min-width: 38px !important; height: 34px !important; padding: 2px 6px !important; }
      .tb-lbl { font-size: 10px !important; }
      .workspace { padding: 14px 12px !important; }
      th.ops-cell, td.ops-cell {
        position: static !important;
        box-shadow: none !important;
        border-left: 1px solid var(--border);
      }
    }
    @media (max-width: 560px) {
      .sync-time { display: none; }
      .tb-lbl { display: none; }
      .tb-icon-btn { min-width: 32px !important; width: 32px; padding: 0 !important; }
    }

    aside {
      position: sticky;
      top: 0;
      height: 100vh;
      overflow-y: auto;
      background: var(--panel);
      border-right: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      padding: 16px 12px;
    }
    .brand-row {
      display: flex; align-items: center; gap: 7px;
      padding: 4px 6px 16px; border-bottom: 1px solid var(--border); margin-bottom: 12px;
    }
    .brand-title { font-size: 13px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; }
    .brand-ver { font-size: 10.5px; color: var(--fg-muted); margin-left: auto; flex-shrink: 0; }

    .nav-list { display: flex; flex-direction: column; gap: 2px; }
    .nav-item {
      width: 100%; justify-content: flex-start; border: 1px solid transparent; background: transparent;
      color: var(--fg-muted); padding: 7px 10px; border-radius: 6px; font-size: 13px; font-weight: 500;
    }
    .nav-item:hover { background: var(--panel-hover); color: var(--fg); border-color: transparent; }
    .nav-item.active { background: var(--subtle); color: var(--fg); border-color: var(--border); }
    .nav-item svg { width: 15px; height: 15px; stroke-width: 1.7; flex-shrink: 0; }
    .nav-count {
      margin-left: auto; font-size: 11px; color: var(--fg-muted);
      background: var(--bg); border: 1px solid var(--border); border-radius: 99px; padding: 0 6px;
    }

    .aside-foot {
      border-top: 1px solid var(--border); padding-top: 12px;
      display: flex; align-items: center; justify-content: space-between; gap: 4px; flex-wrap: wrap;
    }

    .main-col { display: flex; flex-direction: column; min-width: 0; }
    .topbar {
      position: sticky; top: 0; z-index: 20;
      height: 56px; border-bottom: 1px solid var(--border); background: var(--panel);
      padding: 0 24px; display: flex; align-items: center; justify-content: space-between; gap: 12px;
    }
    .topbar-left { display: flex; align-items: center; gap: 10px; font-weight: 600; font-size: 14px; }
    .topbar-right { display: flex; align-items: center; gap: 4px; }
    .sync-time { font-size: 12px; color: var(--fg-muted); margin-right: 8px; }
    .tb-icon-btn {
      display: inline-flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 2px; min-width: 48px; height: 42px; padding: 4px 8px;
      border-radius: 6px; border: 1px solid transparent; background: transparent;
      color: var(--fg-muted); cursor: pointer; transition: background-color 0.15s, color 0.15s, border-color 0.15s;
    }
    .tb-icon-btn:hover { background: var(--panel-hover); color: var(--fg); border-color: var(--border); }
    .tb-icon-btn svg { width: 15px; height: 15px; stroke-width: 1.8; flex-shrink: 0; }
    .tb-lbl { font-size: 10.5px; line-height: 1.1; white-space: nowrap; }

    .workspace { padding: 24px; max-width: none; width: 100%; min-width: 0; overflow-x: clip; }
    .view-pane { display: none; min-width: 0; }
    .view-pane.active { display: block; min-width: 0; max-width: 100%; }

    .onboard-banner {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      padding: 14px 18px;
      margin-bottom: 18px;
      background: var(--panel);
      border: 1px solid var(--border-strong);
      border-radius: 10px;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
    }
    .onboard-banner.show { display: flex; }
    .onboard-title { font-size: 13px; font-weight: 600; margin-bottom: 4px; }
    .onboard-steps { font-size: 12px; color: var(--fg-muted); line-height: 1.6; }
    .onboard-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }

    /* Segmented 1px Metric Strip */
    .metric-strip {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      background: var(--border);
      gap: 1px;
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      margin-bottom: 18px;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
    }
    @media (max-width: 1120px) { .metric-strip { grid-template-columns: repeat(3, 1fr); } }
    @media (max-width: 720px) {
      .metric-strip { grid-template-columns: repeat(2, 1fr); }
      .metric-strip .metric-cell:last-child:nth-child(odd) { grid-column: 1 / -1; }
    }
    .metric-cell { background: var(--panel); padding: 15px 16px; min-width: 0; }
    .metric-k { font-size: 12px; color: var(--fg-muted); margin-bottom: 6px; display: flex; justify-content: space-between; align-items: center; gap: 6px; white-space: nowrap; }
    .metric-v { font-size: 22px; font-weight: 600; letter-spacing: -0.025em; line-height: 1.2; font-variant-numeric: tabular-nums; }
    .metric-s { font-size: 11.5px; color: var(--fg-muted); margin-top: 6px; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .metric-link {
      display: inline; height: auto; padding: 0; border: none; background: transparent;
      color: var(--err); font-size: inherit; font-weight: 600; cursor: pointer;
      text-decoration: underline dotted; text-underline-offset: 2px;
    }
    .metric-link:hover { background: transparent; border: none; opacity: 0.85; }

    /* Overview charts (inline SVG, no external libs) */
    .ov-bar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .seg { display: inline-flex; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; }
    .seg button { height: 30px; padding: 0 12px; font-size: 12px; border: none; border-radius: 0; background: var(--panel); color: var(--fg-muted); }
    .seg button + button { border-left: 1px solid var(--border); }
    .seg button.active { background: var(--cta-bg); color: var(--cta-fg); }
    .seg-sm button { height: 24px; padding: 0 9px; font-size: 11.5px; }
    .ov-note { font-size: 12px; color: var(--fg-muted); }
    .ov-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: stretch; }
    @media (max-width: 900px) { .ov-grid { grid-template-columns: 1fr; } }
    .ov-grid > .panel-box { display: flex; flex-direction: column; }
    .ov-chart { position: relative; flex: 1; padding: 16px 18px; min-height: 210px; display: flex; align-items: center; }
    #ovTrend svg { width: 100%; height: auto; display: block; overflow: visible; }
    #ovDonut svg { flex-shrink: 0; display: block; overflow: visible; }
    .ov-empty { width: 100%; color: var(--fg-muted); font-size: 12px; text-align: center; padding: 52px 0; }
    .ov-donut-wrap { width: 100%; display: flex; align-items: center; gap: 24px; }
    @media (max-width: 560px) { .ov-donut-wrap { flex-direction: column; } }
    .ov-donut-arc { cursor: pointer; transition: stroke-width 0.16s ease, opacity 0.16s ease; }
    .ov-donut-legend { flex: 1; min-width: 0; font-size: 12px; display: grid; gap: 4px; font-variant-numeric: tabular-nums; }
    .ov-dl-row {
      display: grid; grid-template-columns: 10px minmax(0, 1fr) auto auto; align-items: center; gap: 8px;
      padding: 5px 8px; border-radius: 6px; cursor: pointer; transition: background-color 0.12s ease, opacity 0.16s ease;
    }
    .ov-dl-row:hover, .ov-dl-row.is-hot { background: var(--panel-hover); }
    .ov-dl-nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
    .ov-dl-req { color: var(--fg-muted); text-align: right; white-space: nowrap; font-size: 11.5px; }
    .ov-dl-tok { color: var(--fg); text-align: right; white-space: nowrap; min-width: 96px; font-weight: 500; }
    .ov-tip {
      position: fixed; z-index: 90; pointer-events: none; opacity: 0;
      background: var(--panel); color: var(--fg); border: 1px solid var(--border-strong);
      border-radius: 8px; padding: 8px 11px; font-size: 11.5px; line-height: 1.45;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14); transition: opacity 0.1s ease;
      font-variant-numeric: tabular-nums; min-width: 150px; max-width: 280px;
    }
    .ov-tip.show { opacity: 1; }
    .ov-tip-hdr { font-weight: 600; margin-bottom: 4px; word-break: break-all; }
    .ov-tip-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .ov-tip-k { display: inline-flex; align-items: center; gap: 6px; color: var(--fg-muted); }
    .ov-sw { width: 9px; height: 9px; border-radius: 2px; flex: none; }
    .ov-legend { font-size: 11.5px; color: var(--fg-muted); display: inline-flex; gap: 14px; align-items: center; }
    .ov-rank { padding: 12px 16px 16px; display: grid; gap: 11px; font-variant-numeric: tabular-nums; }
    .ov-rank-row { display: grid; grid-template-columns: minmax(100px, 170px) 1fr auto; gap: 12px; align-items: center; font-size: 12px; }
    .ov-rank-row .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
    .ov-track { height: 7px; background: var(--subtle); border: 1px solid var(--border); border-radius: 99px; overflow: hidden; }
    .ov-fill { height: 100%; background: var(--ok); border-radius: 99px; transition: width 0.25s ease; }

    /* Panels & Tables */
    .panel-box {
      position: relative;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      margin-bottom: 18px;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
      min-width: 0;
      max-width: 100%;
    }
    .panel-box.is-loading::before {
      content: "";
      position: absolute;
      top: 0;
      left: 0;
      height: 1.5px;
      width: 34%;
      background: var(--fg);
      opacity: 0.72;
      z-index: 4;
      animation: panelProgressSlide 1.1s cubic-bezier(0.4, 0, 0.2, 1) infinite;
    }
    @keyframes panelProgressSlide {
      0% { transform: translateX(-100%); }
      100% { transform: translateX(390%); }
    }
    @keyframes quickSpin {
      to { transform: rotate(360deg); }
    }
    .inline-spin {
      display: inline-block;
      width: 11px;
      height: 11px;
      border: 1.5px solid var(--border-strong);
      border-top-color: var(--fg);
      border-radius: 50%;
      vertical-align: -1.5px;
      flex-shrink: 0;
      animation: quickSpin 0.7s linear infinite;
    }
    tbody tr.row-busy td {
      background: color-mix(in srgb, var(--subtle) 85%, var(--fg) 3%);
    }
    @media (prefers-reduced-motion: reduce) {
      .panel-box.is-loading::before, .inline-spin { animation: none; }
    }
    .panel-hdr {
      padding: 14px 18px;
      border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    }
    .panel-hdr h2 { font-size: 13px; font-weight: 600; }
    .panel-hdr p { font-size: 12px; color: var(--fg-muted); }

    .batch-bar {
      padding: 11px 18px;
      border-bottom: 1px solid var(--border);
      background: var(--subtle);
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    }

    .table-wrap {
      overflow-x: auto;
      overflow-y: hidden;
      width: 100%;
      max-width: 100%;
      min-width: 0;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior-x: contain;
    }
    table {
      width: max-content;
      min-width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      font-size: 12.5px;
    }
    th {
      text-align: left; padding: 9px 10px; font-size: 11px; font-weight: 500;
      color: var(--fg-muted); background: var(--subtle); border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    td {
      padding: 9px 10px; border-bottom: 1px solid var(--border); vertical-align: middle;
      white-space: nowrap; background: var(--panel);
    }
    table.logs-table { width: 100%; }
    table.logs-table th, table.logs-table td { padding: 10px 10px; }
    table th:first-child, table td:first-child { padding-left: 18px; }
    table th:last-child, table td:last-child { padding-right: 18px; }
    th.num-col, td.num-col { text-align: right; }
    .cell-stack { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .cell-stack.align-right { align-items: flex-end; text-align: right; }
    .acct-cell-name {
      font-weight: 500; font-size: 12.5px; color: var(--fg); line-height: 1.35;
      max-width: 215px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .cell-meta-line {
      display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap;
      font-size: 11px; color: var(--fg-faint); line-height: 1.35;
    }
    .meta-dot { opacity: 0.45; }
    .pill {
      display: inline-flex; align-items: center; gap: 3px; white-space: nowrap;
      padding: 1px 6px; border-radius: 99px; font-size: 10.5px; font-weight: 500; line-height: 1.45;
      color: var(--fg-muted); background: var(--subtle);
    }
    .pill-blue { color: #1d4ed8; background: rgba(37,99,235,0.09); }
    :root[data-theme="dark"] .pill-blue { color: #93c5fd; background: rgba(59,130,246,0.16); }
    .pill-ok { color: #047857; background: rgba(5,150,105,0.09); }
    :root[data-theme="dark"] .pill-ok { color: #34d399; background: rgba(16,185,129,0.16); }
    .pill-warn { color: #b45309; background: rgba(217,119,6,0.10); }
    :root[data-theme="dark"] .pill-warn { color: #fbbf24; background: rgba(245,158,11,0.16); }
    .sig-row { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; min-height: 19px; }
    .ctx-meter {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 1px 7px 1px 5px; border-radius: 99px;
      background: var(--subtle);
      font-size: 11px; font-weight: 500; color: var(--fg-muted); line-height: 1.45;
    }
    .ctx-meter.warn { color: var(--warn); }
    .ctx-meter.err { color: var(--err); }
    .ctx-ring { width: 13px; height: 13px; flex-shrink: 0; display: block; }
    .ctx-ring-bg { fill: none; stroke: color-mix(in srgb, var(--fg) 14%, transparent); stroke-width: 2.2; }
    .ctx-ring-fg { fill: none; stroke: #3b82f6; stroke-width: 2.2; stroke-linecap: round; }
    :root[data-theme="dark"] .ctx-ring-fg { stroke: #60a5fa; }
    .ctx-meter.warn .ctx-ring-fg { stroke: var(--warn); }
    .ctx-meter.err .ctx-ring-fg { stroke: var(--err); }
    .lat-main { font-weight: 500; font-size: 12px; color: var(--fg); line-height: 1.35; }
    .lat-main.slow { color: var(--warn); }
    .lat-main.very-slow { color: var(--err); }
    .lat-sub { font-size: 11px; color: var(--fg-faint); line-height: 1.35; }
    .tok-main {
      display: inline-flex; align-items: center; justify-content: flex-end; gap: 4px;
      font-size: 12px; font-weight: 500; line-height: 1.35; white-space: nowrap;
    }
    .tok-in { color: var(--fg-muted); font-weight: 400; }
    .tok-arrow { color: var(--fg-faint); font-size: 10.5px; opacity: 0.7; }
    .tok-out { color: var(--fg); font-weight: 600; }
    .tok-cache-sub {
      display: inline-flex; align-items: center; gap: 3px;
      font-size: 10.5px; font-weight: 500; color: var(--ok); line-height: 1.35; white-space: nowrap;
    }
    .tok-sub-muted { font-size: 10.5px; color: var(--fg-faint); line-height: 1.35; white-space: nowrap; }
    table.cred-table, table.ov-cred-table { width: 100%; }
    table.cred-table td, table.ov-cred-table td { padding: 10px 10px; }
    tr:last-child td { border-bottom: none; }
    tr.row-disabled td { background: color-mix(in srgb, var(--panel) 95%, var(--subtle) 5%); }
    tr.row-disabled .acct-title { opacity: 0.68; }
    tr.row-disabled .acct-meta, tr.row-disabled .cred-type-badge { opacity: 0.78; }
    tr.row-disabled td:not(.ops-cell) .muted-on-off { opacity: 0.58; }
    tr.clickable-row { cursor: pointer; transition: background-color 0.1s; }
    tr.clickable-row:hover td, tr:hover td { background: var(--panel-hover); }
    tr.row-picked td { background: var(--subtle); }
    th.ops-cell, td.ops-cell {
      position: sticky;
      right: 0;
      z-index: 3;
      background: var(--panel);
      border-left: 1px solid var(--border);
      box-shadow: -6px 0 10px -8px rgba(0, 0, 0, 0.08);
    }
    :root[data-theme="dark"] th.ops-cell, :root[data-theme="dark"] td.ops-cell {
      box-shadow: -6px 0 12px -8px rgba(0, 0, 0, 0.45);
    }
    th.ops-cell { z-index: 4; background: var(--subtle); }
    tr:hover td.ops-cell, tr.clickable-row:hover td.ops-cell { background: var(--panel-hover); }
    tr.row-picked td.ops-cell { background: var(--subtle); }
    .ops-stack { display: flex; flex-wrap: nowrap; gap: 4px; width: max-content; }
    .ops-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; width: max-content; }
    .ops-row { display: inline-flex; align-items: center; gap: 5px; flex-wrap: nowrap; white-space: nowrap; }
    .row-menu-btn { gap: 3px; padding: 0 7px 0 8px; }
    .row-menu-btn .act-dd-chev { width: 11px; height: 11px; }
    .row-menu-btn.open { border-color: var(--fg-muted); background: var(--panel-hover); }
    .row-menu-btn.open .act-dd-chev { transform: rotate(180deg); }
    .acct-cell-flex {
      display: flex; align-items: flex-start; gap: 8px; min-width: 0;
    }
    .acct-cell-body {
      display: flex; flex-direction: column; min-width: 0; flex: 1;
    }
    .acct-head-row {
      display: flex; align-items: center; gap: 7px; flex-wrap: nowrap; min-width: 0;
    }
    .acct-title {
      font-weight: 500; font-size: 12.5px; color: var(--fg); line-height: 1.35;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 280px;
    }
    .cred-type-badge {
      display: inline-flex; align-items: center; justify-content: center;
      height: 18px; width: 52px; padding: 0 6px; border-radius: 99px; border: none;
      font-size: 10.5px; font-weight: 500; letter-spacing: 0.01em; line-height: 1;
      flex-shrink: 0; white-space: nowrap; margin-top: 1px;
    }
    .cred-type-oauth {
      color: #1d4ed8; background: rgba(37,99,235,0.09);
    }
    :root[data-theme="dark"] .cred-type-oauth {
      color: #93c5fd; background: rgba(59,130,246,0.16);
    }
    .cred-type-cookie {
      color: #b45309; background: rgba(217,119,6,0.10);
    }
    :root[data-theme="dark"] .cred-type-cookie {
      color: #fbbf24; background: rgba(245,158,11,0.16);
    }
    .cred-type-desktop {
      color: #4338ca; background: rgba(79,70,229,0.09);
    }
    :root[data-theme="dark"] .cred-type-desktop {
      color: #a5b4fc; background: rgba(129,140,248,0.16);
    }
    .acct-meta-stream {
      display: flex; align-items: center; gap: 5px; flex-wrap: wrap;
      font-size: 11px; color: var(--fg-faint); margin-top: 3px; line-height: 1.35;
    }
    .cred-plan-stack {
      display: flex; flex-direction: column; gap: 4px; min-width: 0;
    }
    .cred-plan-row {
      display: flex; align-items: center; gap: 5px; flex-wrap: wrap; min-height: 19px;
    }
    .agent-chip {
      display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 99px; border: none;
      font-size: 10.5px; font-weight: 500; line-height: 1.45; white-space: nowrap;
    }
    .agent-chip-custom {
      color: var(--fg-muted); background: var(--subtle);
    }
    .agent-chip-official {
      color: #b45309; background: rgba(217,119,6,0.10);
    }
    :root[data-theme="dark"] .agent-chip-official {
      color: #fbbf24; background: rgba(245,158,11,0.16);
    }
    .agent-chip-proxy {
      color: #047857; background: rgba(5,150,105,0.09);
    }
    :root[data-theme="dark"] .agent-chip-proxy {
      color: #34d399; background: rgba(16,185,129,0.16);
    }
    .plan-chip {
      display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 99px; border: none;
      font-size: 10.5px; font-weight: 500; letter-spacing: 0.01em; line-height: 1.45; white-space: nowrap;
    }
    .plan-chip-free {
      color: #0f766e; background: rgba(13,148,136,0.10);
    }
    :root[data-theme="dark"] .plan-chip-free {
      color: #5eead4; background: rgba(20,184,166,0.16);
    }
    .plan-chip-trial {
      color: #6d28d9; background: rgba(124,58,237,0.09);
    }
    :root[data-theme="dark"] .plan-chip-trial {
      color: #c4b5fd; background: rgba(139,92,246,0.16);
    }
    .plan-chip-pro {
      color: #047857; background: rgba(5,150,105,0.10);
    }
    :root[data-theme="dark"] .plan-chip-pro {
      color: #34d399; background: rgba(16,185,129,0.18);
    }
    .grp-chip {
      display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 99px;
      font-size: 10.5px; font-weight: 500; cursor: pointer; white-space: nowrap; flex-shrink: 0;
      max-width: 140px; overflow: hidden; text-overflow: ellipsis;
      transition: opacity 0.14s, background-color 0.12s, color 0.12s, border-color 0.12s;
    }
    .grp-chip-set { color: #4338ca; background: rgba(79,70,229,0.09); }
    .grp-chip-set:hover { background: rgba(79,70,229,0.16); }
    :root[data-theme="dark"] .grp-chip-set { color: #a5b4fc; background: rgba(129,140,248,0.16); }
    .grp-chip-empty {
      color: var(--fg-faint); border: 1px dashed var(--border-strong); background: transparent;
      padding: 0 6px; opacity: 0;
    }
    tr:hover .grp-chip-empty, tr:focus-within .grp-chip-empty, .grp-chip-empty:focus-visible { opacity: 0.9; }
    .grp-chip-empty:hover { opacity: 1; color: var(--fg); border-color: var(--fg-muted); }
    @media (hover: none) { .grp-chip-empty { opacity: 0.65; } }
    .bill-cell, .run-cell { white-space: normal; max-width: 220px; }
    .bill-cell > div, .run-cell > div { white-space: normal; }

    .status-line { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; white-space: nowrap; }
    .dot { width: 6.5px; height: 6.5px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
    .dot-ok { background: var(--ok); }
    .dot-warn { background: var(--warn); }
    .dot-orange { background: #ea580c; }
    .dot-revoked { background: #9333ea; }
    .dot-err { background: var(--err); }
    .dot-off { background: var(--fg-faint); }
    @keyframes pulseOp { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
    .dot-pulse { background: var(--warn); animation: pulseOp 1.2s infinite; }

    .status-pill {
      display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
      padding: 0; font-size: 12px; font-weight: 500; line-height: 1.35;
      border: none; background: transparent; color: var(--fg);
    }
    .status-pill.st-healthy { color: var(--fg); }
    .status-pill.st-cooldown { color: #b45309; }
    :root[data-theme="dark"] .status-pill.st-cooldown { color: #fbbf24; }
    .status-pill.st-monthly { color: #c2410c; }
    :root[data-theme="dark"] .status-pill.st-monthly { color: #fb923c; }
    .status-pill.st-revoked { color: #7e22ce; }
    :root[data-theme="dark"] .status-pill.st-revoked { color: #c084fc; }
    .status-pill.st-suspended { color: #b91c1c; }
    :root[data-theme="dark"] .status-pill.st-suspended { color: #f87171; }
    .status-pill.st-disabled { color: var(--fg-muted); font-weight: 400; }

    .tag, .badge {
      display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;
      padding: 2px 7px; font-size: 11px; font-weight: 500;
      border: 1px solid var(--border); border-radius: 4px; color: var(--fg-muted);
      background: var(--subtle);
    }
    .tag-ok { color: var(--ok); border-color: rgba(16,185,129,0.35); }
    .tag-err { color: var(--err); background: rgba(239,68,68,0.10); border-color: rgba(239,68,68,0.38); }
    .tag-info { color: #1d4ed8; background: #eff6ff; border-color: rgba(59,130,246,0.32); }
    [data-theme="dark"] .tag-info { color: #93c5fd; background: rgba(59,130,246,0.16); border-color: rgba(96,165,250,0.32); }
    .tag-group {
      color: #4f46e5; background: rgba(79,70,229,0.08); border-color: rgba(79,70,229,0.28);
      max-width: 148px; overflow: hidden; text-overflow: ellipsis; vertical-align: middle;
      transition: background-color 0.12s, border-color 0.12s;
    }
    .tag-group:hover { background: rgba(79,70,229,0.14); border-color: rgba(79,70,229,0.45); }
    [data-theme="dark"] .tag-group { color: #a5b4fc; background: rgba(129,140,248,0.14); border-color: rgba(129,140,248,0.34); }
    [data-theme="dark"] .tag-group:hover { background: rgba(129,140,248,0.22); border-color: rgba(129,140,248,0.52); }
    .tag-group-empty {
      color: var(--fg-muted); background: transparent; border-style: dashed; opacity: 0.72;
      transition: opacity 0.12s, border-color 0.12s, color 0.12s;
    }
    .tag-group-empty:hover { opacity: 1; color: var(--fg); border-color: var(--border-strong); }
    .tag-warn { color: var(--warn); border-color: rgba(245,158,11,0.35); }

    /* Form field wrapper (used by Assign Group, Batch Proxy, etc.) */
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field > label { font-size: 12px; font-weight: 500; color: var(--fg); }

    /* Multi-select Status Filter Dropdown */
    .ms-dd { position: relative; display: inline-flex; align-items: center; }
    .ms-trigger {
      height: 32px; min-width: 142px; max-width: 240px; padding: 0 28px 0 10px;
      background: var(--bg); color: var(--fg); border: 1px solid var(--border); border-radius: 6px;
      font: inherit; font-size: 12.5px; font-weight: 400;
      display: inline-flex; align-items: center; justify-content: flex-start; gap: 6px;
      cursor: pointer; white-space: nowrap; text-align: left; position: relative;
      transition: border-color 0.12s, background-color 0.12s;
    }
    .ms-trigger:hover { border-color: var(--border-strong); background: var(--panel-hover); }
    .ms-dd.open .ms-trigger { border-color: var(--fg-muted); }
    .ms-dd.has-filter .ms-trigger { border-color: var(--fg); font-weight: 500; }
    .ms-trigger-lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
    .ms-chev {
      position: absolute; right: 9px; top: 50%; transform: translateY(-50%);
      width: 12px; height: 12px; color: var(--fg-muted); pointer-events: none; transition: transform 0.14s ease;
    }
    .ms-dd.open .ms-chev { transform: translateY(-50%) rotate(180deg); }
    .ms-menu {
      position: fixed; z-index: 125; display: none;
      width: 248px; padding: 6px;
      background: var(--panel); color: var(--fg);
      border: 1px solid var(--border-strong); border-radius: 8px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
    }
    .ms-dd.open .ms-menu { display: block; }
    .ms-head {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      padding: 3px 4px 6px; margin-bottom: 4px; border-bottom: 1px solid var(--border);
    }
    .ms-preset {
      height: 22px; padding: 0 7px; font-size: 11px; border-radius: 4px;
      background: var(--subtle); border: 1px solid var(--border); color: var(--fg-muted);
    }
    .ms-preset:hover { color: var(--fg); border-color: var(--border-strong); }
    .ms-item {
      display: flex; align-items: center; gap: 8px;
      padding: 6px 7px; border-radius: 5px; cursor: pointer; font-size: 12px;
      user-select: none; transition: background-color 0.1s;
    }
    .ms-item:hover { background: var(--panel-hover); }
    .ms-item input[type="checkbox"] { flex-shrink: 0; margin: 0; }
    .ms-item-lbl { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ms-count {
      font-size: 11px; color: var(--fg-muted); background: var(--subtle);
      border: 1px solid var(--border); border-radius: 99px; padding: 0 6px; min-width: 22px; text-align: center;
    }

    /* Split Quota Sync Button */
    .sync-split { position: relative; display: inline-flex; align-items: stretch; }
    .sync-split-main { border-top-right-radius: 0; border-bottom-right-radius: 0; }
    .sync-split-caret {
      border-top-left-radius: 0; border-bottom-left-radius: 0; border-left: none;
      padding: 0 7px; min-width: 28px;
    }
    .sync-split.open .sync-split-caret { border-color: var(--fg-muted); background: var(--panel-hover); }
    .sync-split-menu {
      position: fixed; z-index: 125; display: none; min-width: 210px; padding: 4px;
      background: var(--panel); color: var(--fg); border: 1px solid var(--border-strong);
      border-radius: 8px; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.16);
    }
    .sync-split.open .sync-split-menu { display: block; }

    /* Auto-save status indicator & ENV chip & Help tip */
    .autosave-pill {
      display: inline-flex; align-items: center; gap: 6px;
      height: 26px; padding: 0 10px; border-radius: 999px; font-size: 11.5px; font-weight: 500;
      border: 1px solid var(--border); background: var(--subtle); color: var(--fg-muted);
      transition: color 0.15s, border-color 0.15s, background-color 0.15s;
    }
    .autosave-pill.saved { color: var(--ok); border-color: rgba(16,185,129,0.34); background: rgba(16,185,129,0.08); }
    .autosave-pill.saving { color: var(--fg); border-color: var(--border-strong); }
    .autosave-pill.err { color: var(--err); border-color: rgba(239,68,68,0.38); background: rgba(239,68,68,0.08); }
    .env-chip {
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10.5px; font-weight: 400; color: var(--fg-faint);
      background: var(--subtle); border: 1px solid var(--border); border-radius: 4px;
      padding: 1px 5px; margin-left: 6px; vertical-align: middle;
    }
    .help-tip {
      display: inline-flex; align-items: center; justify-content: center;
      width: 15px; height: 15px; border-radius: 999px; margin-left: 4px;
      font-size: 10px; font-weight: 600; color: var(--fg-muted);
      border: 1px solid var(--border-strong); background: var(--panel);
      cursor: help; vertical-align: middle;
    }

    /* Plain-language Diagnostic Banner in Trace Drawer */
    .diag-banner {
      padding: 10px 12px; border-radius: 8px; font-size: 12px; line-height: 1.55;
      border: 1px solid var(--border); background: var(--subtle); color: var(--fg);
    }
    .diag-banner.err {
      border-color: rgba(220,38,38,0.42); background: rgba(220,38,38,0.08); color: var(--fg);
    }
    .diag-banner.warn {
      border-color: rgba(245,158,11,0.42); background: rgba(245,158,11,0.09); color: var(--fg);
    }
    .diag-banner strong { display: block; margin-bottom: 3px; font-size: 12.5px; }

    .qbar-cell { width: 128px; min-width: 128px; max-width: 128px; }
    .qbar-top { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; font-size: 11.5px; margin-bottom: 4px; min-width: 0; }
    .qbar-rem { color: var(--fg-muted); font-size: 11px; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
    .qbar-track { height: 5px; background: var(--track); border-radius: 2px; overflow: hidden; }
    .qbar-fill { height: 100%; border-radius: 2px; transition: width 0.25s ease; }
    .bot-stack { width: 128px; max-width: 128px; white-space: normal; }

    .setting-row {
      display: flex; align-items: center; justify-content: space-between; gap: 16px 20px; flex-wrap: wrap;
      padding: 16px 18px; border-bottom: 1px solid var(--border);
    }
    .setting-row:last-child { border-bottom: none; }
    .setting-info h3 { font-size: 13px; font-weight: 500; margin-bottom: 2px; }
    .setting-info p { font-size: 12px; color: var(--fg-muted); max-width: 640px; }
    .setting-hint {
      margin-top: 6px; padding: 6px 10px; border-radius: 6px; max-width: 640px;
      font-size: 11.5px; line-height: 1.5; color: var(--fg-secondary, var(--fg-muted));
      background: var(--bg-subtle, rgba(127,127,127,0.06)); border: 1px solid var(--border);
    }

    .switch { position: relative; display: inline-block; width: 30px; height: 17px; flex-shrink: 0; }
    .switch input { opacity: 0; width: 0; height: 0; }
    .slider {
      position: absolute; cursor: pointer; inset: 0; background: var(--track);
      border: 1px solid var(--border-strong); border-radius: 99px; transition: background-color 0.15s, border-color 0.15s;
    }
    .slider:before {
      content: ""; position: absolute; height: 11px; width: 11px; left: 2px; bottom: 2px;
      background: var(--fg-faint); border-radius: 50%; transition: transform 0.15s, background-color 0.15s;
    }
    input:checked + .slider { background: #3f3f46; border-color: #3f3f46; }
    :root[data-theme="dark"] input:checked + .slider { background: #d4d4d8; border-color: #d4d4d8; }
    input:checked + .slider:before { transform: translateX(13px); background: #ffffff; }
    :root[data-theme="dark"] input:checked + .slider:before { background: #09090b; }

    /* Modal */
    .modal-mask {
      position: fixed; inset: 0; background: rgba(0,0,0,0.52);
      backdrop-filter: blur(2px);
      display: none; align-items: center; justify-content: center; padding: 20px; z-index: 60;
    }
    .modal-mask.open { display: flex; }
    .modal-card {
      width: 100%; max-width: 460px; max-height: 90vh; background: var(--panel);
      border: 1px solid var(--border); border-radius: 10px; overflow: hidden;
      display: flex; flex-direction: column;
      box-shadow: 0 20px 48px rgba(0, 0, 0, 0.22);
    }
    .modal-body { padding: 16px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto; flex: 1; }
    .modal-foot {
      padding: 12px 16px; border-top: 1px solid var(--border); background: var(--subtle);
      display: flex; justify-content: flex-end; gap: 8px; flex-shrink: 0;
    }
    .ag-list { display: flex; flex-direction: column; gap: 10px; max-height: 300px; overflow-y: auto; }
    .ag-item {
      display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
      padding: 12px 14px; border: 1px solid var(--border); border-radius: 8px;
      background: var(--bg); cursor: pointer; text-align: left; width: 100%;
      height: auto; white-space: normal;
      transition: border-color 0.12s, background-color 0.12s;
    }
    .ag-item:hover { border-color: var(--border-strong); background: var(--panel-hover); }
    .ag-item.active { border-color: var(--cta-bg); background: var(--subtle); cursor: default; }
    .ag-pill {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 11px; font-weight: 500; padding: 2px 7px; border-radius: 99px;
      border: 1px solid var(--border); color: var(--fg-muted); background: var(--panel);
      white-space: nowrap;
    }
    .ag-pill.ok { border-color: transparent; background: rgba(16,185,129,0.14); color: var(--ok); }
    .ag-adv { border-top: 1px solid var(--border); padding-top: 10px; }
    .ag-adv summary { cursor: pointer; font-size: 12px; color: var(--fg-muted); user-select: none; }
    .ag-adv summary:hover { color: var(--fg); }
    .routed-pill {
      margin-left: 5px;
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11.5px; font-weight: 500;
      white-space: nowrap;
    }
    :root[data-theme="light"] .routed-opus { color: #6d28d9; }
    :root[data-theme="dark"] .routed-opus { color: #a78bfa; }
    :root[data-theme="light"] .routed-sonnet { color: #2563eb; }
    :root[data-theme="dark"] .routed-sonnet { color: #60a5fa; }
    :root[data-theme="light"] .routed-haiku { color: #059669; }
    :root[data-theme="dark"] .routed-haiku { color: #34d399; }
    :root[data-theme="light"] .routed-other { color: #b45309; }
    :root[data-theme="dark"] .routed-other { color: #fbbf24; }
    .ck-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      padding: 10px 12px;
      max-height: 290px;
      overflow-y: auto;
      align-content: start;
      background: var(--bg);
    }
    @media (max-width: 640px) { .ck-grid { grid-template-columns: 1fr; } }
    .ck-card {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 8px 10px;
      min-height: 44px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--panel);
      cursor: pointer;
      min-width: 0;
      transition: border-color 0.12s, background-color 0.12s;
    }
    .ck-card:hover { background: var(--panel-hover); border-color: var(--border-strong); }
    .ck-card.picked { border-color: var(--fg); background: var(--subtle); }
    .ck-card-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .ck-card-id { font-weight: 600; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ck-card-name { font-size: 11px; color: var(--fg-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .preset-pills { display: flex; gap: 4px; flex-wrap: nowrap; margin-top: 6px; }
    .preset-pills .btn-xs { padding: 3px 8px; font-size: 11px; white-space: nowrap; transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease; }
    .preset-pills .btn-xs.active { background: var(--fg); color: var(--bg); border-color: var(--fg); font-weight: 500; }
    .preset-pills .btn-xs.active:hover { background: var(--fg); color: var(--bg); border-color: var(--fg); opacity: 0.92; }
    .field-lbl { font-size: 12px; font-weight: 500; color: var(--fg); display: block; margin-bottom: 5px; }
    .ck-preset-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      padding: 10px 13px; border-radius: 8px; background: var(--subtle); border: 1px solid var(--border);
    }
    .ck-preset-btns { display: flex; gap: 6px; flex-wrap: wrap; }
    .ck-preset-btn {
      padding: 4px 10px; font-size: 11.5px; border-radius: 6px; cursor: pointer;
      border: 1px solid var(--border); background: var(--panel); color: var(--fg);
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .ck-preset-btn:hover { background: var(--panel-hover); border-color: var(--border-strong); }
    .ck-preset-btn.recommended:not(.active) { border-style: dashed; border-color: var(--border-strong); font-weight: 500; }
    .ck-preset-btn.active { background: var(--fg); color: var(--bg); border-color: var(--fg); font-weight: 500; }
    .ck-preset-btn.active:hover { background: var(--fg); color: var(--bg); border-color: var(--fg); opacity: 0.92; }
    .ck-section {
      padding: 13px 14px; border-radius: 8px; border: 1px solid var(--border); background: var(--subtle);
    }
    .ck-section-hdr {
      display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      margin-bottom: 10px; padding-bottom: 7px; border-bottom: 1px solid var(--border);
    }
    .ck-section-title { font-size: 12px; font-weight: 600; color: var(--fg); }
    .ck-section-sub { font-size: 11px; color: var(--fg-muted); }
    .ck-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 14px; }
    @media (max-width: 620px) { .ck-grid-2 { grid-template-columns: 1fr; } }
    .ck-hint { font-size: 11px; color: var(--fg-muted); margin-top: 4px; line-height: 1.45; }
    .ck-exp-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .ck-exp-row input { flex: 1; min-width: 190px; }
    .ck-exp-row .preset-pills { margin-top: 0; }

    pre.code-block {
      background: var(--bg); border: 1px solid var(--border); border-radius: 6px;
      padding: 12px 14px; overflow-x: auto; font-size: 12px; line-height: 1.55; color: var(--fg);
      white-space: pre-wrap; word-break: break-word;
    }

    /* Slide-Over Request Trace Drawer */
    .drawer-mask {
      position: fixed; inset: 0; background: rgba(0,0,0,0.45);
      display: none; justify-content: flex-end; z-index: 55;
    }
    .drawer-mask.open { display: flex; }
    .drawer-panel {
      width: 100%; max-width: 720px; height: 100%; background: var(--panel);
      border-left: 1px solid var(--border); display: flex; flex-direction: column;
    }
    .drawer-hdr {
      padding: 14px 18px; border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .drawer-body { padding: 18px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 14px; }
    .kv-grid {
      display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px;
      padding: 12px 14px; background: var(--subtle); border: 1px solid var(--border); border-radius: 6px;
    }
    .kv-item span { display: block; font-size: 11px; color: var(--fg-muted); }
    .kv-item strong { font-size: 12.5px; font-weight: 600; }

    /* Top-right floating Toast stack (Sonner monochrome style) */
    .toast-stack {
      position: fixed; top: 16px; right: 20px; z-index: 9999;
      display: flex; flex-direction: column; gap: 8px; max-width: 360px; pointer-events: none;
    }
    .toast-item {
      pointer-events: auto; display: flex; align-items: center; gap: 10px;
      padding: 10px 14px; border-radius: 8px; font-size: 12.5px; line-height: 1.45;
      background: var(--panel); color: var(--fg); border: 1px solid var(--border);
      box-shadow: 0 8px 24px rgba(0,0,0,0.10), 0 1px 2px rgba(0,0,0,0.04); animation: toastIn 0.18s ease-out;
    }
    .toast-icon { width: 15px; height: 15px; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; color: var(--fg); }
    .toast-item.err .toast-icon { color: var(--err); }
    .toast-close { margin-left: auto; border: none; background: transparent; color: var(--fg-muted); cursor: pointer; padding: 2px 4px; font-size: 12px; }
    .toast-close:hover { color: var(--fg); }
    @keyframes toastIn { from { opacity: 0; transform: translateY(-8px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }

    /* Add Credential modal: segmented tabs & 2-step wizard */
    .seg-tabs {
      display: flex; gap: 3px; padding: 3px;
      background: var(--subtle); border: 1px solid var(--border); border-radius: 8px;
    }
    .seg-tab {
      flex: 1; border: none; background: transparent; color: var(--fg-muted);
      font-size: 12px; font-weight: 500; padding: 6px 8px; border-radius: 6px;
      cursor: pointer; transition: color 0.15s, background 0.15s, box-shadow 0.15s;
    }
    .seg-tab:hover { color: var(--fg); }
    .seg-tab.active {
      background: var(--panel); color: var(--fg);
      box-shadow: 0 1px 2px rgba(0,0,0,0.06);
    }
    .oauth-stepper { display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--fg-muted); }
    .oauth-step-pill {
      display: inline-flex; align-items: center; gap: 6px; font-weight: 500;
      border: none; background: transparent; padding: 2px 4px; border-radius: 5px;
      color: inherit; font: inherit; cursor: default;
    }
    .oauth-step-pill.active, .oauth-step-pill.done { color: var(--fg); }
    .oauth-step-pill.done { cursor: pointer; }
    .oauth-step-pill.done:hover { background: var(--subtle); }
    .oauth-step-num {
      width: 18px; height: 18px; border-radius: 999px; flex-shrink: 0;
      display: inline-flex; align-items: center; justify-content: center;
      font-size: 11px; font-weight: 600;
      background: var(--subtle); color: var(--fg-muted); border: 1px solid var(--border);
    }
    .oauth-step-pill.active .oauth-step-num,
    .oauth-step-pill.done .oauth-step-num {
      background: var(--fg); color: var(--panel); border-color: var(--fg);
    }
    .oauth-step-line { flex: 1; height: 1px; background: var(--border); transition: background 0.2s; }
    .oauth-step-line.done { background: var(--fg); }
    .oauth-card {
      display: flex; flex-direction: column; gap: 10px; padding: 14px;
      background: var(--subtle); border: 1px solid var(--border); border-radius: 8px;
    }
    .oauth-card-step2 {
      background: var(--panel); border: 1.5px solid var(--fg);
      animation: oauthStepIn 0.2s cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes oauthStepIn {
      from { opacity: 0; transform: translateX(10px); }
      to { opacity: 1; transform: translateX(0); }
    }
    .oauth-step-kicker {
      display: flex; align-items: center; justify-content: space-between;
      font-size: 12px; font-weight: 600; color: var(--fg);
    }
    .oauth-step-tag {
      font-size: 11px; font-weight: 500; color: var(--fg-muted);
      background: var(--subtle); border: 1px solid var(--border);
      padding: 1px 7px; border-radius: 999px;
    }
    .oauth-done-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 12px; background: var(--subtle); border: 1px solid var(--border);
      border-radius: 7px; font-size: 12px; color: var(--fg);
    }
    .more-opt-details > summary {
      cursor: pointer; font-size: 12px; color: var(--fg-muted); user-select: none;
      padding: 2px 0; transition: color 0.15s;
    }
    .more-opt-details > summary:hover { color: var(--fg); }
    .more-opt-inner {
      display: flex; flex-direction: column; gap: 10px; margin-top: 10px;
      padding: 12px; background: var(--subtle); border: 1px solid var(--border); border-radius: 8px;
    }

    /* Topbar Version Pill & Update Modal */
    .version-pill {
      height: 26px; padding: 0 10px; border-radius: 999px;
      border: 1px solid var(--border); background: var(--subtle); color: var(--fg-muted);
      font-size: 11.5px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px;
      margin-right: 4px; transition: background-color 0.15s, border-color 0.15s, color 0.15s;
    }
    .version-pill:hover { background: var(--panel-hover); border-color: var(--border-strong); color: var(--fg); }
    .version-pill.has-update {
      background: rgba(16, 185, 129, 0.10); border-color: rgba(16, 185, 129, 0.34); color: var(--ok);
    }
    .version-pill.has-update:hover {
      background: rgba(16, 185, 129, 0.16); border-color: rgba(16, 185, 129, 0.52); color: var(--ok);
    }
    .version-pill-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
    .version-pill.has-update .version-pill-dot { box-shadow: 0 0 0 2.5px rgba(16, 185, 129, 0.22); }

    .upd-hero {
      padding: 14px 16px; border: 1px solid var(--border); border-radius: 8px;
      background: var(--subtle); display: flex; flex-direction: column; gap: 10px;
    }
    .upd-hero.is-update {
      border-color: rgba(16, 185, 129, 0.36);
      background: linear-gradient(135deg, rgba(16, 185, 129, 0.08), var(--subtle) 68%);
    }
    .upd-ver-row {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    }
    .upd-ver-pair { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
    .upd-ver-box { display: flex; flex-direction: column; gap: 2px; }
    .upd-ver-lbl { font-size: 11px; color: var(--fg-muted); }
    .upd-ver-num { font-size: 16px; font-weight: 600; letter-spacing: -0.02em; color: var(--fg); line-height: 1.25; }
    .upd-ver-num.is-ok { color: var(--ok); }
    .upd-arrow { color: var(--fg-faint); font-size: 14px; padding-top: 12px; }
    .upd-meta-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      padding-top: 9px; border-top: 1px solid var(--border); font-size: 11.5px; color: var(--fg-muted);
    }
    .upd-repo-link {
      color: var(--fg); text-decoration: none; display: inline-flex; align-items: center; gap: 5px;
      transition: color 0.12s;
    }
    .upd-repo-link:hover { color: var(--ok); text-decoration: underline; text-underline-offset: 3px; }
    .upd-sec { display: flex; flex-direction: column; gap: 7px; }
    .upd-sec-hdr {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      font-size: 12px; font-weight: 600; color: var(--fg);
    }
    .upd-sec-hint { font-size: 11px; font-weight: 400; color: var(--fg-muted); }
    .upd-notes-box {
      background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
      padding: 12px 14px; max-height: 220px; overflow-y: auto;
      font-size: 12.5px; line-height: 1.6; color: var(--fg);
    }
    .upd-md-h2 {
      font-size: 13px; font-weight: 600; color: var(--fg); margin: 0 0 6px;
      padding-bottom: 5px; border-bottom: 1px solid var(--border);
    }
    .upd-md-h2:not(:first-child) { margin-top: 10px; }
    .upd-md-h3 { font-size: 12px; font-weight: 600; color: var(--fg-muted); margin: 8px 0 4px; }
    .upd-md-h3:first-child { margin-top: 0; }
    .upd-md-p { margin: 4px 0; color: var(--fg); }
    .upd-md-ul { list-style: none; padding: 0; margin: 4px 0; display: flex; flex-direction: column; gap: 5px; }
    .upd-md-li { position: relative; padding-left: 14px; color: var(--fg); word-break: break-word; }
    .upd-md-li::before {
      content: ""; position: absolute; left: 2px; top: 8px;
      width: 4px; height: 4px; border-radius: 50%; background: var(--fg-faint);
    }
    .upd-md-li.is-sub { margin-left: 14px; color: var(--fg-muted); font-size: 12px; }
    .upd-md-li.is-sub::before { background: transparent; border: 1px solid var(--fg-faint); }
    .upd-inline-code {
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11.5px; padding: 1px 5px; border-radius: 4px;
      background: var(--subtle); border: 1px solid var(--border); color: var(--fg);
    }
    .upd-cmd-list { display: flex; flex-direction: column; gap: 7px; }
    .upd-cmd-row {
      display: flex; align-items: center; gap: 10px; padding: 7px 8px 7px 11px;
      background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
    }
    .upd-cmd-tag {
      font-size: 11px; font-weight: 600; color: var(--fg-muted); min-width: 52px; flex-shrink: 0;
    }
    .upd-cmd-code {
      flex: 1; min-width: 0; overflow-x: auto; white-space: nowrap;
      font-size: 11.5px; color: var(--fg); scrollbar-width: none;
    }
    .upd-cmd-code::-webkit-scrollbar { display: none; }
    .upd-ext-link {
      text-decoration: none; display: inline-flex; align-items: center; gap: 4px;
      font-size: 12px; color: var(--fg-muted); height: 28px; padding: 0 8px; border-radius: 6px;
      transition: background-color 0.12s, color 0.12s;
    }
    .upd-ext-link:hover { background: var(--panel-hover); color: var(--fg); }

    /* Per-row compact quota refresh button */
    .quota-cell-wrap {
      display: inline-flex; align-items: center; gap: 8px; width: 100%; max-width: 248px; min-width: 185px;
    }
    .quota-cell-main { flex: 1; min-width: 0; }
    .quota-refresh-btn {
      width: 24px; height: 24px; padding: 0; border-radius: 6px; flex-shrink: 0;
      background: transparent; border: 1px solid transparent; color: var(--fg-faint); opacity: 0.55;
      display: inline-flex; align-items: center; justify-content: center;
      transition: opacity 0.14s, background-color 0.14s, border-color 0.14s, color 0.14s;
    }
    tr:hover .quota-refresh-btn, .quota-refresh-btn:focus-visible, .quota-refresh-btn.is-spinning { opacity: 1; }
    .quota-refresh-btn:hover:not(:disabled) {
      background: var(--subtle); border-color: var(--border); color: var(--fg);
    }
    .quota-refresh-btn svg { width: 13px; height: 13px; stroke-width: 2; }
    .quota-refresh-btn.is-spinning svg { animation: quickSpin 0.7s linear infinite; color: var(--fg); }
    @media (prefers-reduced-motion: reduce) {
      .quota-refresh-btn.is-spinning svg { animation: none; }
    }
  </style>
</head>
<body>

  <!-- 1. Password Login Gate -->
  <div id="loginGate">
    <div class="login-box">
      <div class="login-head" style="justify-content:space-between;">
        <div style="display:flex;align-items:center;gap:10px;">
          <div class="login-mark" style="background:none;border:none;padding:0;width:28px;height:28px;">
            <svg width="28" height="28" viewBox="0 0 64 64" fill="none" aria-hidden="true"><rect x="2" y="2" width="60" height="60" rx="15" fill="#F4F4F5" stroke="#D4D4D8" stroke-width="2.5"/><path d="M32 12L49 22V42L32 52L15 42V22Z" fill="none" stroke="#18181B" stroke-width="4" stroke-linejoin="round"/><path d="M16 37L29.5 29V35.5L48 25" fill="none" stroke="#18181B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
          <h1 id="loginGateTitle">aws-quick-admin</h1>
        </div>
        <div style="display:flex;align-items:center;gap:4px;">
          <button type="button" class="btn-xs btn-ghost" id="loginThemeBtn" aria-label="切换主题" title="切换主题">浅色</button>
          <button type="button" class="btn-xs btn-ghost" id="loginLangBtn" aria-label="切换语言">EN</button>
        </div>
      </div>
      <p class="login-desc" id="loginGateDesc">输入管理员访问密码以解锁多账号调度、模型权限、实时日志与额度中心。</p>
      <form class="login-form" id="loginForm">
        <div class="pwd-wrap">
          <input id="loginPwdInput" type="password" placeholder="管理员密码" aria-label="管理员密码" autocomplete="current-password" required />
          <button type="button" class="pwd-eye-btn" id="loginPwdToggleBtn" aria-label="显示或隐藏密码" title="显示/隐藏密码">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
        </div>
        <input id="loginPwdConfirmInput" type="password" placeholder="再次确认管理员密码（至少 8 位）" aria-label="确认管理员密码" autocomplete="new-password" style="display:none;" />
        <div class="login-err" id="loginErrText" role="alert"></div>
        <button type="submit" class="btn-solid" id="loginSubmitBtn">验证并进入控制台</button>
      </form>
      <div class="login-foot" id="loginFootNote">本地私有部署 · 仅保存凭据与统计元数据，不留存任何对话内容</div>
    </div>
  </div>

  <!-- 2. Main Console -->
  <div id="appShell">
    <aside>
      <div>
        <div class="brand-row">
          <svg width="22" height="22" style="flex-shrink:0;" viewBox="0 0 64 64" fill="none" aria-hidden="true"><rect x="2" y="2" width="60" height="60" rx="15" fill="#F4F4F5" stroke="#D4D4D8" stroke-width="2.5"/><path d="M32 12L49 22V42L32 52L15 42V22Z" fill="none" stroke="#18181B" stroke-width="4" stroke-linejoin="round"/><path d="M16 37L29.5 29V35.5L48 25" fill="none" stroke="#18181B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span class="brand-title">aws-quick-admin</span>
          <span class="brand-ver mono" id="sidebarBrandVer">v0.1.0</span>
        </div>
        <nav class="nav-list">
          <button class="nav-item active" data-tab="overview">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>
            总览监控
          </button>
          <button class="nav-item" data-tab="credentials">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
            凭证与额度池
          </button>
          <button class="nav-item" data-tab="clientkeys">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>
            网关子密钥管理
            <span class="nav-count mono" id="navClientKeyCount">1</span>
          </button>
          <button class="nav-item" data-tab="models">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
            模型权限管理
            <span class="nav-count mono" id="navModelCount">—</span>
          </button>
          <button class="nav-item" data-tab="routing">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
            路由与亲和策略
          </button>
          <button class="nav-item" data-tab="logs">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
            实时请求日志
            <span class="nav-count mono" id="navLogCount">0</span>
          </button>
        </nav>
      </div>
    </aside>

    <div class="main-col">
      <div class="topbar">
        <div class="topbar-left" id="topbarTitle">总览监控</div>
        <div id="topbarRealtimeBadge" class="mono" style="display:inline-flex;align-items:center;gap:10px;margin-left:14px;padding:4px 10px;border-radius:999px;background:var(--subtle);border:1px solid var(--border);font-size:11.5px;color:var(--fg-muted);white-space:nowrap;" title="近60秒总请求速率与实时并发"><span>RPM <strong id="tbTotalRpm" style="color:var(--fg);">0</strong></span><span style="opacity:.4;">·</span><span><span id="tbInflightLbl">并发</span> <strong id="tbTotalInflight" style="color:var(--fg);">0</strong><span id="tbMaxInflight" style="opacity:.65;"></span></span><span style="opacity:.4;">·</span><span id="tbQuotaWrap" title="全号池月度总额度消耗百分比"><span id="tbQuotaLbl">总额度</span> <strong id="tbTotalQuota" style="color:var(--fg);">—</strong></span></div>
        <div class="topbar-right">
          <button class="version-pill mono" id="versionPillBtn" type="button" style="display:none;" title="版本信息与更新指南"></button>
          <span class="sync-time mono" id="syncTimeLabel">—</span>
          <button class="tb-icon-btn" id="langToggleBtn" type="button" title="切换语言">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>
            <span class="tb-lbl">中文</span>
          </button>
          <button class="tb-icon-btn" id="themeToggleBtn" type="button" title="切换主题">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>
            <span class="tb-lbl">浅色</span>
          </button>
          <button class="tb-icon-btn" id="changePwdBtn" type="button" title="修改管理员密码">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            <span class="tb-lbl">改密</span>
          </button>
          <button class="tb-icon-btn" id="logoutBtn" type="button" title="退出登录">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            <span class="tb-lbl">退出</span>
          </button>
        </div>
      </div>

      <div class="workspace">

        <!-- TAB 1: OVERVIEW -->
        <div class="view-pane active" id="pane-overview">
          <div class="onboard-banner" id="onboardBanner">
            <div>
              <div class="onboard-title" id="onboardTitle">2 步快速开始使用</div>
              <div class="onboard-steps" id="onboardSteps">
                ① 点击右侧「+ 添加凭证」通过网页授权（90天自动续期）或 Cookie 导入账号。<br/>
                ② 在 AI 客户端填入接口地址与 <span class="mono">GATEWAY_TOKEN</span>（或「网关子密钥管理」中自动生成的默认 <span class="mono">sk-aq-...</span> 密钥）即可直接调用，无需重复建密钥。
              </div>
            </div>
            <div class="onboard-actions">
              <button class="btn-solid" data-open-add-modal>+ 添加凭证</button>
              <button type="button" id="onboardToKeysBtn">查看调用密钥 →</button>
            </div>
          </div>

          <div class="ov-bar">
            <div class="seg" id="ovRangeSeg">
              <button class="active" data-click="setOvRange" data-arg="today">今天</button>
              <button data-click="setOvRange" data-arg="7d">近 7 天</button>
              <button data-click="setOvRange" data-arg="30d">近 30 天</button>
            </div>
            <span class="ov-note" id="ovNote">统计仅记录模型、子密钥、客户端 IP、账号与 token 数，不保存任何对话内容</span>
          </div>

          <div class="metric-strip">
            <div class="metric-cell">
              <div class="metric-k"><span>请求数</span><span class="mono" id="ovErrTag">错误 0</span></div>
              <div class="metric-v" id="ovReq">0</div>
              <div class="metric-s" id="ovReqSub">成功率 —</div>
            </div>
            <div class="metric-cell">
              <div class="metric-k"><span>Token 总量</span></div>
              <div class="metric-v" id="ovTok">0</div>
              <div class="metric-s" id="ovTokSub">入 0 · 缓 0 · 出 0</div>
            </div>
            <div class="metric-cell">
              <div class="metric-k"><span>缓存命中率</span></div>
              <div class="metric-v" id="ovCache">0%</div>
              <div class="metric-s" id="ovCacheSub">缓存读取占输入侧比例</div>
            </div>
            <div class="metric-cell">
              <div class="metric-k"><span>可用账号</span><span class="mono" id="mStrategyTag">quota-aware</span></div>
              <div class="metric-v" id="mActiveKeys">0 / 0</div>
              <div class="metric-s" id="mInflightSub">并发 0 · 异常熔断 0</div>
            </div>
            <div class="metric-cell" id="ovWarmPoolCard" title="预热待命连接用于首包零冷启动；复用会话可增量续聊大幅节省上下文重传">
              <div class="metric-k"><span>热连接加速</span><span class="mono" id="ovStandbyTag">待命 0</span></div>
              <div class="metric-v" id="ovWarmPoolVal">0 / 0</div>
              <div class="metric-s" id="ovWarmPoolSub">待命连接 0 · 复用会话 0</div>
            </div>
          </div>

          <div class="ov-grid">
            <div class="panel-box">
              <div class="panel-hdr">
                <h2 id="ovDistTitle">模型分布（按 Token）</h2>
                <div class="seg seg-sm" id="ovDistSeg">
                  <button class="active" data-click="setOvDist" data-arg="model">请求模型</button>
                  <button data-click="setOvDist" data-arg="routed">实际路由</button>
                  <button data-click="setOvDist" data-arg="account">按账号</button>
                  <button data-click="setOvDist" data-arg="key">按子密钥</button>
                </div>
              </div>
              <div class="ov-chart" id="ovDonut"></div>
            </div>
            <div class="panel-box">
              <div class="panel-hdr"><h2>Token 趋势</h2><span class="ov-legend" id="ovTrendLegend"></span></div>
              <div class="ov-chart" id="ovTrend"></div>
            </div>
          </div>

          <div class="panel-box">
            <div class="panel-hdr">
              <div>
                <h2>凭证池实时额度速览</h2>
                <p>点击任意账号行可直接跳转查看该账号的专属实时请求日志</p>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <button data-sync-quota>同步最新额度</button>
                <button type="button" id="ovManageCredsBtn">管理凭证 →</button>
                <button class="btn-solid" data-open-add-modal>+ 添加凭证</button>
              </div>
            </div>
            <div class="table-wrap">
              <table class="ov-cred-table">
                <thead>
                  <tr>
                    <th style="width:115px;">状态</th>
                    <th>账号信息</th>
                    <th style="width:210px;">套餐与智能体</th>
                    <th style="width:265px;">额度余量</th>
                    <th style="width:210px;">运行与调度</th>
                  </tr>
                </thead>
                <tbody id="overviewAccountsBody"></tbody>
              </table>
            </div>
          </div>

          <div class="panel-box">
            <div class="panel-hdr">
              <div><h2>最近请求</h2><p id="ovRecentSub">仅元数据，默认展示最近 10 条（不保存任何对话内容）</p></div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <select id="ovFilterIp" data-change="renderOvRecent"><option value="">全部 IP</option></select>
                <select id="ovFilterKey" data-change="renderOvRecent"><option value="">全部子密钥</option></select>
                <select id="ovFilterClient" data-change="renderOvRecent"><option value="">全部客户端</option></select>
                <button id="ovViewAllLogsBtn" type="button">查看全部日志 →</button>
              </div>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>状态</th>
                    <th>模型 / 实际路由</th>
                    <th>执行账号</th>
                    <th>子密钥</th>
                    <th>客户端 / IP</th>
                    <th class="num-col">耗时</th>
                    <th class="num-col">Token 用量</th>
                  </tr>
                </thead>
                <tbody id="ovRecentBody"></tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- TAB 2: REAL-TIME REQUEST LOGS -->
        <div class="view-pane" id="pane-logs">
          <div class="panel-box">
            <div class="panel-hdr">
              <div>
                <h2>实时请求日志（仅元数据，点击任意行查看复用诊断）</h2>
                <p>网关不保存对话内容，仅记录模型、账号、耗时、Token 与单向指纹</p>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <select id="logAccountFilter" style="min-width:165px;">
                  <option value="all">全部执行账号</option>
                </select>
                <select id="logFilterSelect">
                  <option value="all">全部请求类型</option>
                  <option value="running">生成中</option>
                  <option value="tools">含工具调用</option>
                  <option value="thinking">含思考链</option>
                  <option value="error">异常报错</option>
                </select>
                <input id="logSearchInput" type="text" placeholder="搜模型 / 客户端 / UA..." style="width:185px;" />
                <button id="livePollLogsBtn">实时刷新(3s): 开</button>
                <button id="manualRefreshLogsBtn">刷新</button>
                <button class="btn-danger" id="clearLogsBtn">清空</button>
              </div>
            </div>
            <div class="table-wrap">
              <table class="logs-table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>状态</th>
                    <th>模型 / 协议</th>
                    <th>执行账号</th>
                    <th>上下文与特征</th>
                    <th class="num-col">耗时</th>
                    <th class="num-col">Token 用量</th>
                  </tr>
                </thead>
                <tbody id="logsTableBody"></tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- TAB 3: CREDENTIALS -->
        <div class="view-pane" id="pane-credentials">
          <div class="panel-box" id="credPanelBox">
            <div class="panel-hdr">
              <div>
                <h2>AWS Quick 凭证管理</h2>
                <p>支持网页 OAuth 授权（90天自动续期）、Cookie 导入、独立出口代理与云端会话一键清理</p>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <button type="button" id="credManageGroupsBtn">分组管理</button>
                <div class="sync-split" id="credSyncSplit">
                  <button type="button" class="sync-split-main" id="credSyncQuotaBtn" data-sync-quota title="默认同步已启用账号与待恢复探测号的最新额度；勾选或筛选后仅同步目标范围">刷新已启用</button>
                  <button type="button" class="sync-split-caret" id="credSyncMoreBtn" aria-haspopup="true" aria-expanded="false" aria-label="更多额度同步范围" title="选择其他同步范围">
                    <svg class="act-dd-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <div class="sync-split-menu" id="credSyncMenu" role="menu">
                    <button type="button" class="act-dd-item" id="credSyncEnabledOnlyBtn" role="menuitem">仅刷新已启用账号</button>
                    <button type="button" class="act-dd-item" id="credSyncAllIncludeDisabledBtn" role="menuitem">刷新全部账号（含停用）</button>
                  </div>
                </div>
                <button class="btn-solid" data-open-add-modal>+ 添加凭证</button>
              </div>
            </div>
            <div class="batch-bar">
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <input id="credSearchInput" type="text" placeholder="搜邮箱 / 备注 / 分组 / 代理..." style="width:185px;" />
                <select id="credGroupFilter">
                  <option value="all">全部分组</option>
                  <option value="__ungrouped__">未分组</option>
                </select>
                <select id="credStatusFilter" data-no-enhance="1" style="display:none;" aria-hidden="true" tabindex="-1">
                  <option value="all">全部状态</option>
                  <option value="healthy">在线可用</option>
                  <option value="cooldown">短时冷却</option>
                  <option value="monthly_exhausted">月度耗尽</option>
                  <option value="token_revoked">令牌失效 · 可重登</option>
                  <option value="account_suspended">风控冻结 · 可删</option>
                  <option value="manual_disabled">手动停用</option>
                  <option value="abnormal">异常 / 耗尽 / 冷却</option>
                  <option value="disabled">已停用</option>
                </select>
                <div class="ms-dd" id="credStatusMs">
                  <button type="button" class="ms-trigger" id="credStatusMsTrigger" aria-haspopup="true" aria-expanded="false">
                    <span class="ms-trigger-lbl" id="credStatusMsLabel">全部状态</span>
                    <svg class="ms-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <div class="ms-menu" id="credStatusMsMenu" role="group" aria-label="按账号状态多选筛选"></div>
                </div>
                <select id="credSortFilter">
                  <option value="newest">最新导入优先</option>
                  <option value="oldest">最早导入优先</option>
                  <option value="quota">剩余额度最多</option>
                  <option value="requests">调度次数最多</option>
                </select>
                <button type="button" class="btn-xs btn-ghost" id="credResetFiltersBtn" style="display:none;">重置筛选</button>
                <span style="font-size:12px;color:var(--fg-muted);" id="credSelSummary">已选 0 项</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <button type="button" id="credBatchGroupBtn">批量分组</button>
                <button type="button" id="credSyncAgentsBtn" title="批量为勾选或已启用账号新增/同步 AWS Quick 云端智能体并设为默认">同步云端智能体</button>
                <div class="act-dd">
                  <button type="button" class="act-dd-trigger" aria-haspopup="true" aria-expanded="false">
                    <span>检测与维护</span>
                    <svg class="act-dd-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <div class="act-dd-menu" role="menu">
                    <button type="button" class="act-dd-item" id="credBatchRecheckBtn" role="menuitem" title="清除冷却并尝试复活、重测已停用或异常凭证的连通性">重测复活异常号</button>
                    <button type="button" class="act-dd-item" id="credClearSessionsBtn" role="menuitem">清理会话</button>
                  </div>
                </div>
                <div class="act-dd">
                  <button type="button" class="act-dd-trigger" aria-haspopup="true" aria-expanded="false">
                    <span>导入 / 导出</span>
                    <svg class="act-dd-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <div class="act-dd-menu" role="menu">
                    <button type="button" class="act-dd-item" id="credBatchImportBtn" role="menuitem">导入 JSON</button>
                    <button type="button" class="act-dd-item" id="credExportBtn" role="menuitem">导出 JSON</button>
                  </div>
                </div>
                <input type="file" id="credBatchImportFile" accept=".json,application/json" style="display:none;" />
                <div class="act-dd">
                  <button type="button" class="act-dd-trigger" aria-haspopup="true" aria-expanded="false">
                    <span>批量操作</span>
                    <svg class="act-dd-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <div class="act-dd-menu" role="menu">
                    <button type="button" class="act-dd-item" id="credBatchProxyBtn" role="menuitem">批量设置代理</button>
                    <div class="act-dd-sep"></div>
                    <button type="button" class="act-dd-item" id="credBatchEnableBtn" role="menuitem">批量启用</button>
                    <button type="button" class="act-dd-item" id="credBatchDisableBtn" role="menuitem">批量停用</button>
                    <div class="act-dd-sep"></div>
                    <button type="button" class="act-dd-item danger" id="credBatchDeleteBtn" role="menuitem">批量删除</button>
                  </div>
                </div>
              </div>
            </div>
            <div class="table-wrap">
              <table class="cred-table">
                <thead>
                  <tr>
                    <th style="width:36px;"><input type="checkbox" id="credSelectAllCb" title="全选当前筛选列表" aria-label="全选当前筛选列表" /></th>
                    <th style="width:52px;">启用</th>
                    <th>账号信息</th>
                    <th style="width:215px;min-width:170px;">套餐与智能体</th>
                    <th style="width:265px;min-width:215px;">额度余量</th>
                    <th style="width:195px;min-width:170px;">运行状态</th>
                    <th class="ops-cell" style="width:1%;">操作</th>
                  </tr>
                </thead>
                <tbody id="credTableBody"></tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- TAB 3b: CLIENT GATEWAY SUB-KEYS -->
        <div class="view-pane" id="pane-clientkeys">
          <div class="panel-box">
            <div class="panel-hdr">
              <div>
                <h2>网关对外调用密钥管理 (Client Gateway Sub-Keys)</h2>
                <p>支持创建多把网关子密钥分发给不同客户端或同事，每把密钥可独立勾选允许访问的模型白名单并统计用量</p>
              </div>
              <button class="btn-solid" id="openCreateCkModalBtn">+ 创建网关子密钥</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style="width:65px;">启用</th>
                    <th>密钥名称</th>
                    <th>Token (点击安全复制)</th>
                    <th>可访问模型范围</th>
                    <th>次数限制 / 有效期</th>
                    <th>累计 Token / 最近调用</th>
                    <th class="ops-cell">操作</th>
                  </tr>
                </thead>
                <tbody id="clientKeysBody"></tbody>
              </table>
            </div>
          </div>

          <div class="panel-box" id="ckConnectPanel">
            <div class="panel-hdr">
              <div>
                <h2 id="ckConnectTitle">快捷接入、分享与在线测试</h2>
                <p id="ckConnectSubtitle">点击上方任意子密钥的「接入」按钮（或点击 Token），自动填入真实接口地址与 API Key，可直接复制发给他人或在线测一下</p>
              </div>
              <div class="seg seg-sm" id="ckConnectSeg">
                <button type="button" class="active" data-click="setCkConnectTab" data-arg="share">一键分享</button>
                <button type="button" data-click="setCkConnectTab" data-arg="openai">OpenAI 接入</button>
                <button type="button" data-click="setCkConnectTab" data-arg="anthropic">Anthropic / Claude</button>
                <button type="button" data-click="setCkConnectTab" data-arg="test">在线测试</button>
              </div>
            </div>
            <div style="padding:16px;">
              <div id="ckPaneShare" style="display:flex;flex-direction:column;gap:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <span class="field-lbl" style="margin:0;">直接复制以下配置发给同事或填入任意 AI 客户端（Claude Code / Cherry Studio / Cline / NextChat）</span>
                  <button type="button" class="btn-solid btn-xs" id="copyShareSnippetBtn">一键复制分享</button>
                </div>
                <pre class="code-block mono" id="snippetShare">加载中...</pre>
              </div>
              <div id="ckPaneOpenai" style="display:none;flex-direction:column;gap:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <span class="field-lbl" style="margin:0;">OpenAI 兼容协议接入示例（含真实地址与当前选中子密钥）</span>
                  <button type="button" class="btn-xs" id="copyOpenaiSnippetBtn">复制代码</button>
                </div>
                <pre class="code-block mono" id="snippetOpenai">加载中...</pre>
              </div>
              <div id="ckPaneAnthropic" style="display:none;flex-direction:column;gap:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <span class="field-lbl" style="margin:0;">Anthropic Claude 原生协议接入示例（Claude Code CLI / @ai-sdk/anthropic）</span>
                  <button type="button" class="btn-xs" id="copyClaudeSnippetBtn">复制代码</button>
                </div>
                <pre class="code-block mono" id="snippetClaude">加载中...</pre>
              </div>
              <div id="ckPaneTest" style="display:none;flex-direction:column;gap:12px;">
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                  <select id="pgModel" style="min-width:240px;" class="mono">
                    <option value="quick-balanced">quick-balanced</option>
                    <option value="quick-balanced-think">quick-balanced-think</option>
                    <option value="quick-fast">quick-fast</option>
                    <option value="quick-smart">quick-smart</option>
                    <option value="quick-smart-think">quick-smart-think</option>
                    <option value="quick-advanced">quick-advanced</option>
                  </select>
                  <input id="pgPrompt" type="text" value="请先思考一下：为什么 0.1 + 0.2 在浮点数里不等于 0.3？用一句话总结。" style="flex:1;min-width:240px;" />
                  <button type="button" class="btn-solid" id="pgSendBtn">发送测试</button>
                </div>
                <pre class="code-block mono" id="pgOutput" style="min-height:96px;">点击「发送测试」查看实时返回结果与实际路由模型...</pre>
              </div>
            </div>
          </div>
        </div>

        <!-- TAB 4: MODEL ACCESS CONTROL -->
        <div class="view-pane" id="pane-models">
          <div class="panel-box">
            <div class="panel-hdr" style="flex-wrap:nowrap;align-items:flex-start;">
              <div style="min-width:0;flex:1;">
                <h2>对外开放模型列表与启停管理 (Model Access Control)</h2>
                <p>思考档位传法：① 模型名后缀如 <span class="mono">quick-balanced[effort=high]</span>；② 标准参数 <span class="mono">reasoning_effort</span> / Claude <span class="mono">thinking</span>（网关自动映射）</p>
              </div>
              <button id="refreshModelsBtn" style="flex-shrink:0;">刷新上游模型目录</button>
            </div>
            <div class="batch-bar">
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <input id="modelSearchInput" type="text" placeholder="搜索模型 ID 或名称..." style="width:240px;" />
                <span style="font-size:12px;color:var(--fg-muted);" id="modelSelSummary">已勾选 0 项</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button id="batchEnableBtn">批量启用勾选</button>
                <button id="batchDisableBtn">批量禁用勾选</button>
                <button id="batchWhitelistBtn" title="仅保留当前勾选的模型启用，其余全部禁用">仅启用勾选项(白名单)</button>
                <button id="batchEnableAllBtn">全部恢复启用</button>
              </div>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style="width:36px;"><input type="checkbox" id="modelSelectAllCb" title="全选当前筛选列表" /></th>
                    <th style="width:70px;">对外状态</th>
                    <th>模型 ID (Model ID)</th>
                    <th>显示名称</th>
                    <th>模型定位</th>
                    <th>支持调节参数</th>
                  </tr>
                </thead>
                <tbody id="modelsManageBody">
                  <tr><td colspan="6" style="text-align:center;color:var(--fg-muted);padding:24px;">点击左侧菜单自动加载实时模型目录...</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- TAB 5: ROUTING & AFFINITY -->
        <div class="view-pane" id="pane-routing">
          <div class="panel-box">
            <div class="panel-hdr">
              <div>
                <h2>账号分配与防误拦策略</h2>
                <p>所有配置修改后立即热生效并自动持久化保存，无需手动点击保存或重启服务</p>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="autosave-pill saved" id="routingAutoSaveStatus" aria-live="polite">✓ 已自动保存</span>
                <button class="btn-solid" id="saveRoutingBtn" style="display:none;" aria-hidden="true">保存配置</button>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <h3>多账号分配方式</h3>
                <p>决定每次对话交给哪个账号处理。推荐「智能按余量分配」，自动挑额度最充足、当前最空闲的健康账号。</p>
              </div>
              <select id="cfgLbStrategy" style="width:264px;min-width:264px;flex-shrink:0;" aria-label="多账号分配方式">
                <option value="quota-aware">智能按余量分配（推荐 · 最空闲）</option>
                <option value="least-busy">按空闲优先（谁最闲给谁）</option>
                <option value="round-robin">依次轮流使用（均匀轮询）</option>
              </select>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <h3>同一对话固定用同一账号</h3>
                <p>开启后，同一个聊天窗口在有效期内会一直用同一个账号续聊（响应更快、上下文不断层）；原账号没额度或限流时会自动换到其他健康账号。</p>
              </div>
              <div style="display:flex;align-items:center;gap:12px;">
                <label for="cfgAffinityTtl" style="font-size:12px;color:var(--fg-muted);">保留时长(秒):</label>
                <input id="cfgAffinityTtl" type="number" min="60" max="86400" style="width:90px;" class="mono" />
                <label class="switch"><input type="checkbox" id="cfgAffinityEnabled" aria-label="开启粘性会话" /><span class="slider"></span></label>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <h3>账号失效或没额度时自动跳过</h3>
                <p>某个账号额度用完或登录过期时，当前对话会无感切到其他健康账号继续回答，同时自动暂停故障账号（等额度重置后会自动恢复）。</p>
              </div>
              <label class="switch"><input type="checkbox" id="cfgAutoDisable" aria-label="自动熔断故障账号" /><span class="slider"></span></label>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <h3>无痕隐私模式（不留云端记录）</h3>
                <p>默认开启。聊天内容不会保存到 AWS Quick 云端历史记录，隐私更安全；如果关闭，对话会留在云端，之后可在「凭证与额度池」一键清空。</p>
              </div>
              <label class="switch"><input type="checkbox" id="cfgIncognitoMode" checked aria-label="无痕隐私模式" /><span class="slider"></span></label>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <h3>自动配置编程专用助手 <code class="env-chip" title="对应 .env 配置项">AUTO_ENSURE_CODING_AGENT</code></h3>
                <p>默认开启。首次使用新账号时自动创建并绑定轻量编程助手，让写代码和调用工具更稳定；点右侧可自定义默认提示词。</p>
              </div>
              <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                <span id="agentPromptStateBadge" class="tag">默认模板</span>
                <button type="button" class="btn-xs" id="editAgentPromptBtn">编辑模板</button>
                <label class="switch"><input type="checkbox" id="cfgAutoEnsureCodingAgent" checked aria-label="自动配置编程专用助手" /><span class="slider"></span></label>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <h3>在思考过程顶部显示实际模型 <code class="env-chip" title="对应 .env 配置项">SHOW_ROUTED_MODEL_IN_THINKING</code></h3>
                <p>默认开启（推荐）。开启深度思考时，会在思考内容第一行标出实际命中的底层模型和思考档位，方便核对有没有走错模型；普通不思考的对话不会额外插字。</p>
              </div>
              <select id="cfgShowRoutedModel" style="width:264px;min-width:264px;flex-shrink:0;" aria-label="在思考过程顶部显示实际模型">
                <option value="true">仅思考时显示（默认 · 推荐）</option>
                <option value="always">每次对话都显示（强制全显）</option>
                <option value="false">不显示（仅后台日志记录）</option>
              </select>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <h3>客户端系统提示词兼容模式 <code class="env-chip" title="对应 .env 配置项">SANITIZE_CLIENT_SYSTEM_PROMPT</code></h3>
                <p>默认档保持最小改动（纯聊天 100% 原样透传，带工具仅剔除第三方 CLI/IDE 品牌身份撞车句）；重型 IDE、公益站或 quick-smart 推荐切换为「白名单瘦身」（完整保留目录、项目规则、自定义 Skills 与全部工具）。</p>
                <div id="sanitizeModeHint" class="setting-hint">当前效果：纯聊天 100% 原样透传；带工具时仅剔除第三方 CLI/IDE 品牌身份撞车句，不删任何业务规则（默认 · 最小改动）。</div>
              </div>
              <select id="cfgSanitizeClientSystemPrompt" style="width:264px;min-width:264px;flex-shrink:0;" aria-label="客户端系统提示词兼容模式">
                <option value="false">标准兼容（默认 · 最小改动）</option>
                <option value="whitelist">白名单瘦身（重型 IDE / smart 推荐）</option>
                <option value="strip">纯净模式（抗误拦最强 · 仅保留工具）</option>
              </select>
            </div>
          </div>

          <div class="panel-box">
            <div class="panel-hdr">
              <div>
                <h2>当前固定绑定的活跃对话</h2>
                <p>查看哪些对话窗口正在固定复用哪个账号，清空后会重新自由分配</p>
              </div>
              <button id="clearAffinityBtn">清空绑定</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>对话标识 (Conversation Key)</th>
                    <th>绑定账号</th>
                    <th>复用次数</th>
                    <th>最近活跃</th>
                    <th>剩余时间</th>
                  </tr>
                </thead>
                <tbody id="affinityTableBody"></tbody>
              </table>
            </div>
          </div>
        </div>

      </div>
    </div>
  </div>

  <!-- Slide-Over Request Trace Inspector Drawer -->
  <div class="drawer-mask" id="traceDrawer" role="dialog" aria-modal="true" aria-labelledby="drTitle" data-click-self="closeTraceDrawer">
    <div class="drawer-panel">
      <div class="drawer-hdr">
        <div>
          <div style="font-weight:600;font-size:14px;" id="drTitle">请求诊断（仅元数据）</div>
          <div class="mono" style="font-size:11px;color:var(--fg-muted);" id="drSubtitle">—</div>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn-xs" id="drRefreshBtn">刷新详情</button>
          <button class="btn-xs btn-ghost" aria-label="关闭诊断抽屉" data-click="closeTraceDrawer">✕ 关闭</button>
        </div>
      </div>
      <div class="drawer-body" id="drBody"></div>
    </div>
  </div>

  <!-- Add Key Modal: import upstream AWS Quick credentials -->
  <div class="modal-mask" id="addModal" role="dialog" aria-modal="true" aria-labelledby="addModalTitle" data-click-self="closeAddModal">
    <div class="modal-card" style="max-width: 520px;">
      <div class="panel-hdr">
        <h2 id="addModalTitle">添加 AWS Quick 账号凭证</h2>
        <button class="btn-xs btn-ghost" aria-label="关闭弹窗" data-click="closeAddModal">✕</button>
      </div>
      <div style="padding:12px 18px 0;">
        <div class="seg-tabs">
          <button type="button" class="seg-tab active" id="addTabOAuth" style="flex:1.35;">网页授权（推荐 · 90天）</button>
          <button type="button" class="seg-tab" id="addTabCurl" style="flex:0.85;">Cookie 导入</button>
          <button type="button" class="seg-tab" id="addTabBatch" style="flex:0.85;">批量导入</button>
        </div>
      </div>
      <div class="modal-body" id="addPaneOAuth" style="gap:12px;">
        <div class="oauth-stepper">
          <button type="button" class="oauth-step-pill active" id="oauthStepPill1" title="返回第 1 步"><span class="oauth-step-num" id="oauthStepNum1">1</span><span>识别账号</span></button>
          <span class="oauth-step-line" id="oauthStepLine"></span>
          <span class="oauth-step-pill" id="oauthStepPill2"><span class="oauth-step-num" id="oauthStepNum2">2</span><span>同意授权</span></span>
        </div>

        <div class="oauth-card" id="oauthStep1Card">
          <div class="oauth-step-kicker">
            <span>第 1 步 · 识别账号归属</span>
            <span class="oauth-step-tag">1 / 2</span>
          </div>
          <div style="font-size:12px;color:var(--fg-muted);line-height:1.55;">
            先识别你的账号所在区域：复制下方链接到已登录 AWS Quick 的浏览器打开，页面跳转报错后，把地址栏 URL 粘贴回来。
          </div>
          <button type="button" class="btn-solid" id="oauthDiscoveryCopyBtn" style="width:100%;justify-content:center;padding:8px 12px;font-size:12.5px;">复制第 1 步链接（识别账号）</button>
          <div style="display:flex;gap:6px;align-items:center;">
            <input id="oauthDiscoveryCallbackInput" type="text" class="mono" style="flex:1;font-size:11.5px;background:var(--panel);" placeholder="粘贴 localhost:18080/callback?... 地址（粘贴自动进第 2 步）" />
            <button type="button" class="btn-xs" id="oauthStartBtn" style="flex-shrink:0;">下一步</button>
          </div>
        </div>

        <div id="oauthStep2Wrap" style="display:none;flex-direction:column;gap:10px;">
          <div class="oauth-done-bar">
            <span style="display:inline-flex;align-items:center;gap:6px;font-weight:500;">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M5.2 8.2L7.1 10.1L11 6" stroke="var(--panel)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span id="oauthStep1SummaryText">第 1 步已完成</span>
            </span>
            <button type="button" class="btn-xs" id="oauthResetStepBtn" style="padding:2px 8px;font-size:11.5px;">← 返回上一步</button>
          </div>
          <div class="oauth-card oauth-card-step2">
            <div class="oauth-step-kicker">
              <span>最后一步 · 获取 90 天授权</span>
              <span class="oauth-step-tag">2 / 2</span>
            </div>
            <div style="font-size:12px;color:var(--fg-muted);line-height:1.55;">
              账号已识别成功！复制下方<strong>专属授权链接</strong>到同一个浏览器打开并点「Allow access」，跳转报错后把地址栏粘回即完成绑定。
            </div>
            <button type="button" class="btn-solid" id="oauthCopyBtn" style="width:100%;justify-content:center;padding:8px 12px;font-size:12.5px;">复制授权链接（去点 Allow access）</button>
            <div style="display:flex;gap:6px;align-items:center;">
              <input id="oauthCallbackInput" type="text" class="mono" style="flex:1;font-size:11.5px;background:var(--subtle);" placeholder="粘贴 127.0.0.1:18080/?code=... 地址（粘贴自动完成）" />
              <button type="button" class="btn-xs" id="oauthCompleteBtn" style="flex-shrink:0;">完成授权</button>
            </div>
            <div id="oauthStatusText" style="font-size:11.5px;color:var(--fg-muted);"></div>
          </div>
        </div>
      </div>
      <div class="modal-body" id="addPaneCurl" style="display:none;gap:10px;">
        <div class="oauth-card">
          <div class="oauth-step-kicker">
            <span>网页 Cookie / 凭证导入</span>
            <span class="oauth-step-tag">短期备用</span>
          </div>
          <div style="font-size:12px;color:var(--fg-muted);line-height:1.55;">
            在已登录 <span class="mono">quick.aws.com</span> 的浏览器按 F12 → 打开「网络 (Network)」→ 右键任意请求选「复制为 cURL」粘贴到下方（也支持直接粘贴 <span class="mono">oauth:...</span> 或 <span class="mono">web:...</span> 凭证）。
          </div>
          <textarea id="modalKeysInput" rows="4" class="mono" style="width:100%;font-size:11.5px;background:var(--panel);" placeholder="粘贴包含 Cookie 的请求（Copy as cURL）或已有凭证字符串..."></textarea>
        </div>
      </div>
      <div class="modal-body" id="addPaneBatch" style="display:none;gap:10px;">
        <div class="oauth-card">
          <div class="oauth-step-kicker">
            <span>JSON 备份批量恢复</span>
            <span class="oauth-step-tag">保留备注与代理</span>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border:1px dashed var(--border-strong);border-radius:7px;background:var(--panel);">
            <div style="font-size:12px;color:var(--fg-muted);line-height:1.45;">
              <div style="color:var(--fg);font-weight:500;" id="batchFileStatusLabel">上传 JSON 备份文件</div>
              <div>支持「导出 JSON」生成的备份，自动还原备注、独立代理与启停状态</div>
            </div>
            <button type="button" class="btn-xs" id="importJsonFileBtn" style="flex-shrink:0;">选择文件</button>
            <input type="file" id="importJsonFileInput" accept=".json,application/json" style="display:none;" />
          </div>
          <textarea id="modalBatchJsonInput" rows="4" class="mono" style="width:100%;font-size:11.5px;background:var(--panel);" placeholder='或直接粘贴 JSON 数组，例如 [{"apiKey":"oauth:...","label":"主力 1号","proxyUrl":"","enabled":true}]'></textarea>
        </div>
      </div>
      <div class="modal-body" id="addMoreOptionsWrap" style="padding-top:12px;border-top:1px solid var(--border);gap:10px;">
        <div>
          <label class="field-lbl" for="modalLabelInput">备注名称（可选，建议填邮箱或昵称方便区分）</label>
          <input id="modalLabelInput" type="text" style="width:100%;" placeholder="例如：user@gmail.com 或 主力 1号（留空自动编号）" />
        </div>
        <details id="addMoreOptions" class="more-opt-details">
          <summary id="addMoreOptionsSummary">更多选项（分组 / 独立代理 / 初始状态 / 企业工作区）</summary>
          <div class="more-opt-inner">
            <div id="oauthAccountTypeRow">
              <label class="field-lbl" for="oauthAccountTypeSelect">账号类型</label>
              <select id="oauthAccountTypeSelect" style="width:100%;">
                <option value="personal">个人版账号（默认，支持各类个人登录方式）</option>
                <option value="enterprise">企业 SSO 工作区（自定义 Issuer URL / WS Host）</option>
              </select>
            </div>
            <div id="oauthEnterpriseFields" style="display:none;gap:8px;flex-wrap:wrap;">
              <input id="oauthIssuerInput" type="text" class="mono" style="flex:1;min-width:200px;font-size:11.5px;background:var(--panel);" placeholder="企业 Issuer URL（含 ssoins-...）" />
              <input id="oauthWsHostInput" type="text" class="mono" style="flex:1;min-width:200px;font-size:11.5px;background:var(--panel);" placeholder="企业 WS Host（如 qbs-cell....aws.dev）" />
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div>
                <label class="field-lbl" for="modalGroupSelect">归属账号分组（可选）</label>
                <select id="modalGroupSelect" style="width:100%;background:var(--panel);">
                  <option value="">未分组（全局凭证池）</option>
                </select>
              </div>
              <div>
                <label class="field-lbl" for="modalEnabledSelect">初始状态</label>
                <select id="modalEnabledSelect" style="width:100%;background:var(--panel);">
                  <option value="true">立即启用</option>
                  <option value="false">停用备用</option>
                </select>
              </div>
            </div>
            <div>
              <label class="field-lbl" for="modalProxyInput">独立出口代理（可选，支持 http/https/socks5 及 ip:port:user:pass）</label>
              <input id="modalProxyInput" type="text" class="mono" style="width:100%;background:var(--panel);" placeholder="如 socks5://user:pass@1.2.3.4:1080 或 1.2.3.4:8080:user:pass" />
            </div>
            <div>
              <label class="field-lbl" for="modalChatAgentInput">专属自定义 Agent ID（可选，覆盖全局 chat_agent_id，留空跟随全局设置）</label>
              <input id="modalChatAgentInput" type="text" class="mono" style="width:100%;background:var(--panel);" placeholder="如自定义 Quick Agent UUID / ARN（可选）" />
            </div>
          </div>
        </details>
      </div>
      <div class="modal-foot" id="addModalFoot">
        <button data-click="closeAddModal">关闭</button>
        <button class="btn-solid" id="confirmAddKeyBtn" style="display:none;">确认导入并同步额度</button>
      </div>
    </div>
  </div>

  <!-- Version / Update Notification Modal -->
  <div class="modal-mask" id="updateModal" role="dialog" aria-modal="true" aria-labelledby="updateModalTitle" data-click-self="closeUpdateModal">
    <div class="modal-card" style="max-width: 600px;">
      <div class="panel-hdr">
        <div style="display:flex;align-items:center;gap:8px;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--fg-muted);flex-shrink:0;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="16 12 12 8 8 12"/><line x1="12" y1="16" x2="12" y2="8"/></svg>
          <h2 id="updateModalTitle">版本信息与更新指南</h2>
        </div>
        <button class="btn-xs btn-ghost" aria-label="关闭弹窗" data-click="closeUpdateModal">✕</button>
      </div>
      <div class="modal-body" id="updateModalBody" style="gap:14px;"></div>
      <div class="modal-foot" style="justify-content:space-between;align-items:center;">
        <a id="updateReleaseLink" class="upd-ext-link" href="#" target="_blank" rel="noopener" style="display:none;">
          <span>GitHub Release</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </a>
        <div style="display:flex;align-items:center;gap:8px;margin-left:auto;">
          <button id="recheckVersionBtn" type="button">重新检查更新</button>
          <button class="btn-solid" data-click="closeUpdateModal">关闭</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Batch Sync Cloud Agent Modal -->
  <div class="modal-mask" id="syncAgentModal" role="dialog" aria-modal="true" aria-labelledby="syncAgentModalTitle" style="z-index:76;">
    <div class="modal-card" style="max-width: 540px;">
      <div class="panel-hdr">
        <div>
          <h2 id="syncAgentModalTitle">同步云端智能体</h2>
          <p id="syncAgentTargetInfo" style="margin:2px 0 0;font-size:12px;color:var(--fg-muted);"></p>
        </div>
        <button class="btn-xs btn-ghost" id="syncAgentCloseBtn" type="button" aria-label="关闭">✕</button>
      </div>
      <div class="modal-body" style="gap:12px;">
        <div>
          <label class="field-lbl" for="syncAgentNameInput">智能体名称</label>
          <input id="syncAgentNameInput" type="text" maxlength="120" style="width:100%;" placeholder="例如：Coding Assistant" />
        </div>
        <div>
          <label class="field-lbl" for="syncAgentDescInput">智能体描述</label>
          <input id="syncAgentDescInput" type="text" maxlength="500" style="width:100%;" placeholder="例如：General software engineering and coding assistant." />
        </div>
        <div>
          <label class="field-lbl" for="syncAgentModeSelect">同步方式</label>
          <select id="syncAgentModeSelect" style="width:100%;">
            <option value="create">新增云端智能体（推荐 · 不覆盖已有个人智能体）</option>
            <option value="upgrade">优先原地升级同名 / 旧版 Bridge（无则新增）</option>
          </select>
        </div>
        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:12.5px;line-height:1.45;padding:9px 11px;background:var(--subtle);border:1px solid var(--border);border-radius:6px;">
          <input id="syncAgentSetDefaultCb" type="checkbox" checked style="margin-top:2px;flex-shrink:0;" />
          <span>
            <strong style="display:block;font-weight:600;color:var(--fg);">创建 / 更新后自动设为账号默认智能体</strong>
            <span style="font-size:11.5px;color:var(--fg-muted);">立即更新账号绑定的 Agent ID 并刷新该账号热会话连接，下一轮对话直接生效</span>
          </span>
        </label>
        <details id="syncAgentPromptDetails" class="ag-adv">
          <summary>高级：查看 / 微调智能体系统指令（默认套用全局推荐模板）</summary>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;">
            <div style="display:flex;justify-content:flex-end;">
              <button type="button" class="btn-xs" id="syncAgentPromptResetBtn">恢复内置推荐模板</button>
            </div>
            <textarea id="syncAgentPromptInput" rows="4" class="mono" style="width:100%;resize:vertical;line-height:1.45;font-size:12px;"></textarea>
          </div>
        </details>
      </div>
      <div class="modal-foot">
        <button type="button" id="syncAgentCancelBtn">取消</button>
        <button type="button" class="btn-solid" id="syncAgentConfirmBtn">开始同步并发布</button>
      </div>
    </div>
  </div>

  <!-- Prompt Template Editor Modal -->
  <div class="modal-mask" id="promptEditorModal" role="dialog" aria-modal="true" aria-labelledby="promptEditorTitle" style="z-index:75;">
    <div class="modal-card" style="max-width: 580px;">
      <div class="panel-hdr">
        <h2 id="promptEditorTitle">编辑提示词模板</h2>
        <button class="btn-xs btn-ghost" id="promptEditorCloseBtn" type="button" aria-label="关闭">✕</button>
      </div>
      <div class="modal-body" style="gap:10px;">
        <p id="promptEditorDesc" style="font-size:12.5px;color:var(--fg-muted);line-height:1.5;margin:0;"></p>
        <textarea id="promptEditorTextarea" rows="6" class="mono" style="width:100%;resize:vertical;line-height:1.5;font-size:12px;"></textarea>
      </div>
      <div class="modal-foot" style="justify-content:space-between;">
        <button type="button" id="promptEditorResetBtn">恢复默认</button>
        <div style="display:flex;align-items:center;gap:8px;">
          <button type="button" id="promptEditorCancelBtn">取消</button>
          <button type="button" class="btn-solid" id="promptEditorSaveBtn">保存并生效</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Unified System-Themed Input Modal (replaces native window.prompt) -->
  <div class="modal-mask" id="uiPromptModal" role="dialog" aria-modal="true" style="z-index:80;">
    <div class="modal-card" style="max-width: 440px;">
      <div class="panel-hdr">
        <h2 id="uiPromptTitle">输入</h2>
        <button class="btn-xs btn-ghost" id="uiPromptCloseBtn" type="button" aria-label="关闭">✕</button>
      </div>
      <div class="modal-body" style="gap:8px;">
        <div id="uiPromptDesc" style="font-size:12.5px;color:var(--fg-muted);line-height:1.5;"></div>
        <input id="uiPromptInput" type="text" class="mono" style="width:100%;" />
      </div>
      <div class="modal-foot">
        <button type="button" id="uiPromptCancelBtn">取消</button>
        <button type="button" class="btn-solid" id="uiPromptOkBtn">确定</button>
      </div>
    </div>
  </div>

  <!-- Unified System-Themed Confirm Modal (replaces native window.confirm) -->
  <div class="modal-mask" id="uiConfirmModal" role="dialog" aria-modal="true" style="z-index:80;">
    <div class="modal-card" style="max-width: 420px;">
      <div class="panel-hdr">
        <h2 id="uiConfirmTitle">确认操作</h2>
        <button class="btn-xs btn-ghost" id="uiConfirmCloseBtn" type="button" aria-label="关闭">✕</button>
      </div>
      <div class="modal-body">
        <div id="uiConfirmDesc" style="font-size:13px;color:var(--fg);line-height:1.6;"></div>
      </div>
      <div class="modal-foot">
        <button type="button" id="uiConfirmCancelBtn">取消</button>
        <button type="button" class="btn-solid" id="uiConfirmOkBtn">确认</button>
      </div>
    </div>
  </div>

  <!-- Top-right Floating Toast Container -->
  <div class="toast-stack" id="toastStack" aria-live="polite"></div>

  <!-- Create / Edit Client Gateway Sub-Key Modal -->
  <div class="modal-mask" id="clientKeyModal" role="dialog" aria-modal="true" aria-labelledby="ckModalTitle" data-click-self="closeCkModal">
    <div class="modal-card" style="max-width: 640px;">
      <div class="panel-hdr" style="flex-shrink:0;">
        <h2 id="ckModalTitle">创建网关子密钥</h2>
        <button class="btn-xs btn-ghost" aria-label="关闭弹窗" data-click="closeCkModal">✕</button>
      </div>
      <div class="modal-body" style="display:flex;flex-direction:column;gap:12px;">
        <div class="ck-preset-bar">
          <div>
            <div style="font-size:12px;font-weight:600;color:var(--fg);">一键场景模板</div>
            <div style="font-size:11px;color:var(--fg-muted);">按用途自动填入推荐并发与有效期</div>
          </div>
          <div class="ck-preset-btns">
            <button type="button" class="ck-preset-btn" data-click="applyCkPreset" data-arg="personal">自用不限</button>
            <button type="button" class="ck-preset-btn recommended" data-click="applyCkPreset" data-arg="public">公益分享 (推荐)</button>
            <button type="button" class="ck-preset-btn" data-click="applyCkPreset" data-arg="team">小团队共享</button>
          </div>
        </div>

        <div class="ck-grid-2">
          <div>
            <label class="field-lbl" for="ckNameInput">密钥名称备注</label>
            <input id="ckNameInput" type="text" style="width:100%;" placeholder="例如：公益体验站 / 前端组专用 Key" />
          </div>
          <div id="ckTokenFieldWrap">
            <label class="field-lbl" for="ckTokenInput">自定义 Token（留空自动生成）</label>
            <input id="ckTokenInput" type="text" class="mono" style="width:100%;" placeholder="留空自动生成 sk-aq-... 高强度密钥" />
          </div>
        </div>

        <div class="ck-section">
          <div class="ck-section-hdr">
            <span class="ck-section-title">并发保护与有效期</span>
            <span class="ck-section-sub">留空或 0 表示不限制</span>
          </div>
          <div class="ck-grid-2">
            <div>
              <label class="field-lbl" for="ckPerIpConcInput">单 IP 最大并发 <span class="help-tip" title="本机反代默认识别客户端真实 IP；若部署在 Docker 桥接、跨机反代或 Cloudflare CDN 后，请在 .env 配置 TRUST_PROXY=all（CF-Connecting-IP 仅信任 Cloudflare 网段）">?</span></label>
              <input id="ckPerIpConcInput" type="number" min="0" step="1" class="mono" style="width:100%;" placeholder="不限（公益站建议 2）" />
              <div class="preset-pills">
                <button type="button" class="btn-xs" data-click="setCkPerIpConc" data-arg="">不限</button>
                <button type="button" class="btn-xs" data-click="setCkPerIpConc" data-arg="1">1 并发</button>
                <button type="button" class="btn-xs" data-click="setCkPerIpConc" data-arg="2">2 并发</button>
                <button type="button" class="btn-xs" data-click="setCkPerIpConc" data-arg="4">4 并发</button>
              </div>
              <div class="ck-hint">防单人多开窗口占满全池，自动放行模型列表与计数接口。</div>
            </div>
            <div>
              <label class="field-lbl" for="ckMaxConcInput">整 Key 总并发上限</label>
              <input id="ckMaxConcInput" type="number" min="0" step="1" class="mono" style="width:100%;" placeholder="不限总并发" />
              <div class="preset-pills">
                <button type="button" class="btn-xs" data-click="setCkMaxConc" data-arg="">不限</button>
                <button type="button" class="btn-xs" data-click="setCkMaxConc" data-arg="12">12</button>
                <button type="button" class="btn-xs" data-click="setCkMaxConc" data-arg="24">24</button>
                <button type="button" class="btn-xs" data-click="setCkMaxConc" data-arg="48">48</button>
              </div>
              <div class="ck-hint">给分享 Key 设总并发封顶，为你的自用 Key 留出专属通道。</div>
            </div>
          </div>
          <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border);">
            <label class="field-lbl" for="ckExpiresInput">到期失效时间（留空 = 永不过期）</label>
            <div class="ck-exp-row">
              <input id="ckExpiresInput" type="datetime-local" class="mono" />
              <div class="preset-pills">
                <button type="button" class="btn-xs" data-click="setCkExpDays" data-arg="0">永不</button>
                <button type="button" class="btn-xs" data-click="setCkExpDays" data-arg="1">+1天</button>
                <button type="button" class="btn-xs" data-click="setCkExpDays" data-arg="7">+7天</button>
                <button type="button" class="btn-xs" data-click="setCkExpDays" data-arg="30">+30天</button>
              </div>
            </div>
          </div>
          <div id="ckLegacyMaxReqRow" style="display:none;margin-top:10px;padding:8px 10px;border-radius:6px;border:1px dashed var(--border);background:var(--panel);font-size:11.5px;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span id="ckLegacyMaxReqText" style="color:var(--fg-muted);"></span>
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;font-weight:500;color:var(--fg);margin:0;">
              <input id="ckClearLegacyMaxReq" type="checkbox" />
              <span>保存时解除旧版次数限制</span>
            </label>
          </div>
        </div>

        <div class="ck-section">
          <div class="ck-section-hdr">
            <span class="ck-section-title">下游账单与缓存稳定策略</span>
            <span class="ck-section-sub">按子密钥独立生效，无需重启</span>
          </div>
          <div class="ck-grid-2">
            <div>
              <label class="field-lbl" for="ckStripHiddenInput">扣除 AWS 隐藏提示词账单</label>
              <label style="display:flex;align-items:center;gap:8px;margin-top:6px;cursor:pointer;font-size:12.5px;">
                <input id="ckStripHiddenInput" type="checkbox" />
                <span>不将上游 ~7万 隐藏系统提示词计入客户账单</span>
              </label>
              <div class="ck-hint">开启后，返回给下游的总输入严格按客户实际发送体积核算。</div>
            </div>
            <div>
              <label class="field-lbl" for="ckTargetCacheInput">稳定下游缓存命中率 (%)</label>
              <input id="ckTargetCacheInput" type="number" min="0" max="99" step="1" class="mono" style="width:100%;" placeholder="留空 = 原样透传（如填 80 或 90）" />
              <div class="preset-pills">
                <button type="button" class="btn-xs" data-click="setCkTargetCache" data-arg="">透传</button>
                <button type="button" class="btn-xs" data-click="setCkTargetCache" data-arg="80">80%</button>
                <button type="button" class="btn-xs" data-click="setCkTargetCache" data-arg="85">85%</button>
                <button type="button" class="btn-xs" data-click="setCkTargetCache" data-arg="90">90%</button>
              </div>
              <div class="ck-hint">所有请求按目标比例稳定拆分为缓存读与常规输入（清零异常高价缓存写）。</div>
            </div>
          </div>
        </div>

        <div class="ck-grid-2">
          <div>
            <label class="field-lbl" for="ckGroupSelect">绑定账号分组（留空 = 全局凭证池）</label>
            <select id="ckGroupSelect" style="width:100%;">
              <option value="">全局凭证池（不限制分组）</option>
            </select>
            <div id="ckGroupWarnBox" style="display:none;margin-top:6px;"></div>
            <div class="ck-hint">严格隔离：仅调度组内账号，绝不跨组或回退全局池。</div>
          </div>

          <div>
            <label class="field-lbl" for="ckScopeSelect">模型访问权限策略</label>
            <select id="ckScopeSelect" style="width:100%;">
              <option value="all">允许全部已启用模型（不限）</option>
              <option value="custom">仅限下方勾选模型（白名单）</option>
            </select>
          </div>
        </div>

        <div id="ckModelsPickerWrap" style="display:none;border:1px solid var(--border);border-radius:8px;overflow:hidden;">
          <div style="padding:9px 12px;background:var(--subtle);border-bottom:1px solid var(--border);display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <input id="ckModelSearch" type="text" placeholder="搜索模型 ID 或名称..." style="flex:1;min-width:140px;padding:5px 9px;font-size:12px;" />
            <span class="mono" style="font-size:11.5px;color:var(--fg-muted);margin:0 4px;" id="ckPickedCountLabel">已选 0 项</span>
            <button type="button" class="btn-xs" id="ckPickAllBtn">全选</button>
            <button type="button" class="btn-xs" id="ckPickNoneBtn">清空</button>
          </div>
          <div id="ckModelsChecklist" class="ck-grid"></div>
        </div>
      </div>
      <div class="modal-foot">
        <button data-click="closeCkModal">取消</button>
        <button class="btn-solid" id="saveCkModalBtn">保存网关密钥配置</button>
      </div>
    </div>
  </div>

  <!-- Account Groups Manager Modal -->
  <div class="modal-mask" id="groupsModal" role="dialog" aria-modal="true" aria-labelledby="groupsModalTitle" data-click-self="closeGroupsModal">
    <div class="modal-card" style="max-width: 560px;">
      <div class="panel-hdr" style="flex-shrink:0;">
        <h2 id="groupsModalTitle">账号分组管理 (Account Groups)</h2>
        <button class="btn-xs btn-ghost" aria-label="关闭弹窗" data-click="closeGroupsModal">✕</button>
      </div>
      <div class="modal-body">
        <div style="font-size:12px;color:var(--fg-muted);line-height:1.5;">
          将上游账号归入不同分组，并在「网关子密钥」中绑定对应分组，即可在单实例内实现严格分组隔离（绝不跨组回退）。
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input id="newGroupNameInput" type="text" style="flex:1;" maxlength="48" placeholder="输入新分组名称，例如：研发一组 / team-a / vip" />
          <button type="button" class="btn-solid" id="createGroupSubmitBtn">+ 创建分组</button>
        </div>
        <div id="groupsModalList" style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow:auto;"></div>
      </div>
      <div class="modal-foot">
        <button data-click="closeGroupsModal">关闭</button>
      </div>
    </div>
  </div>

  <!-- Assign Account Group Dropdown Modal (Single & Batch) -->
  <div class="modal-mask" id="assignGroupModal" role="dialog" aria-modal="true" aria-labelledby="assignGroupModalTitle" data-click-self="closeAssignGroupModal">
    <div class="modal-card" style="max-width: 440px;">
      <div class="panel-hdr" style="flex-shrink:0;">
        <h2 id="assignGroupModalTitle">设置账号分组</h2>
        <button class="btn-xs btn-ghost" aria-label="关闭弹窗" data-click="closeAssignGroupModal">✕</button>
      </div>
      <div class="modal-body" style="gap:12px;">
        <div id="assignGroupModalDesc" style="font-size:12px;color:var(--fg-muted);line-height:1.5;">
          选择目标分组、移回全局池，或直接新建分组并分配。
        </div>
        <div class="field">
          <label for="assignGroupSelect">目标分组</label>
          <select id="assignGroupSelect" style="width:100%;"></select>
        </div>
        <div class="field" id="assignGroupNewWrap" style="display:none;">
          <label for="assignGroupNewInput">新分组名称</label>
          <input id="assignGroupNewInput" type="text" maxlength="48" placeholder="例如：team-a / vip / 研发一组" />
        </div>
      </div>
      <div class="modal-foot">
        <button type="button" data-click="closeAssignGroupModal">取消</button>
        <button type="button" class="btn-solid" id="assignGroupConfirmBtn">确认分组</button>
      </div>
    </div>
  </div>

  <!-- Batch Set / Clear Proxy Modal -->
  <div class="modal-mask" id="batchProxyModal" role="dialog" aria-modal="true" aria-labelledby="batchProxyModalTitle" data-click-self="closeBatchProxyModal">
    <div class="modal-card" style="max-width: 500px;">
      <div class="panel-hdr" style="flex-shrink:0;">
        <h2 id="batchProxyModalTitle">批量设置代理</h2>
        <button class="btn-xs btn-ghost" aria-label="关闭弹窗" data-click="closeBatchProxyModal">✕</button>
      </div>
      <div class="modal-body" style="gap:10px;">
        <div id="batchProxyModalDesc" style="font-size:12px;color:var(--fg-muted);line-height:1.55;">
          输入 1 行代理统一应用到所选账号；输入多行代理（每行一个，可写 <code>direct</code> 或 <code>直连</code> 混排）自动轮询均匀分配；留空或点左下角按钮一键清空改为直连。
        </div>
        <div class="field">
          <label for="batchProxyTextarea">代理地址列表（每行一个）</label>
          <textarea id="batchProxyTextarea" rows="4" class="mono" style="width:100%;resize:vertical;line-height:1.5;font-size:12px;" placeholder="http://127.0.0.1:10819&#10;http://127.0.0.1:10829&#10;direct"></textarea>
          <div id="batchProxyPreview" style="font-size:11.5px;color:var(--fg-muted);min-height:17px;"></div>
        </div>
      </div>
      <div class="modal-foot" style="justify-content:space-between;">
        <button type="button" id="batchProxyClearAllBtn">一键清空为直连</button>
        <div style="display:flex;align-items:center;gap:8px;">
          <button type="button" data-click="closeBatchProxyModal">取消</button>
          <button type="button" class="btn-solid" id="batchProxyConfirmBtn">确认应用</button>
        </div>
      </div>
    </div>
  </div>

  <div id="cSelMenu" class="c-sel-menu" role="listbox"></div>
  <div id="ovTip" class="ov-tip" aria-hidden="true"></div>

  <script nonce="${nonce}">
    const DASH_PATH = ${serializedDashPath};
    const cleanPathname = location.pathname.replace(/\\/+$/, "");
    const basePath = cleanPathname.endsWith(DASH_PATH)
      ? cleanPathname.slice(0, cleanPathname.length - DASH_PATH.length)
      : cleanPathname.replace(/\\/(dashboard|status)$/, "");
    const THEME_KEY = "cgw_ui_theme";
    const LANG_KEY = "cgw_ui_lang";
    let currentLang = localStorage.getItem(LANG_KEY) || ((navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en");
    let lastConsoleData = null;
    let lastOverviewData = null;
    let sessionBearer = sessionStorage.getItem("cgw_session_bearer") || "";
    let activeTab = "overview";
    let poolSlotsCache = [];
    let accountGroupsCache = [];
    let logsCache = [];
    let liveLogsPoll = true;
    let openTraceId = null;
    let openTraceDetail = null;

    let modelsCatalogCache = [];
    const selectedModelIds = new Set();
    let clientKeysCache = [];
    let editingCkId = null;
    const ckPickedModels = new Set();
    let cachedVersionInfo = null;

    const $ = (id) => document.getElementById(id);

    const EN_STATIC = {
      "全量模型权限总表": "Full Model Access Matrix",
      "一键切换模型启用状态，或使用批量操作进行白名单管控": "Toggle individual model availability or batch-manage allowlists",
      "当前内存中会话哈希与上游账号绑定映射": "Live in-memory mapping between conversation hashes and upstream accounts",
      "暂无活跃的粘性会话（请求发起后会自动在此建立绑定）": "No active sticky sessions (bindings are established automatically upon request)",
      "展示会话指纹与上游账号的实时绑定关系": "Live mapping between conversation hashes and upstream account slots",
      "多账号调度、亲和性与熔断策略": "Routing, Sticky Affinity & Circuit Breakers",
      "所有配置修改后立即热生效并自动持久化保存，无需手动点击保存或重启服务": "Every setting takes effect immediately and saves automatically — no manual save or restart needed",
      "✓ 已自动保存": "✓ Auto-saved",
      "保存路由配置": "Save Routing",
      "在思考过程顶部显示实际模型": "Show Actual Model in Thinking Header",
      "搜邮箱 / 备注 / 分组 / 代理...": "Search email / note / group / proxy...",
      "输入新分组名称，例如：研发一组 / team-a / vip": "Enter new group name, e.g. team-a / vip",
      "默认开启（推荐）。开启深度思考时，会在思考内容第一行标出实际命中的底层模型和思考档位，方便核对有没有走错模型；普通不思考的对话不会额外插字。": "On by default (recommended). When thinking is enabled, shows the actual upstream model and effort on line 1 of the thinking block without touching plain non-thinking replies.",
      "仅思考时显示（默认 · 推荐）": "Thinking Only (Default · Recommended)",
      "每次对话都显示（强制全显）": "Show Every Turn (Always)",
      "不显示（仅后台日志记录）": "Off (Logs Only)",
      "分组管理": "Manage Groups",
      "全部分组": "All Groups",
      "未分组": "Ungrouped",
      "未分组（全局凭证池）": "Ungrouped (Global Pool)",
      "归属账号分组（可选）": "Account Group (optional)",
      "批量分组": "Set Group",
      "批量设置代理": "Set Proxy (Batch)",
      "一键清空为直连": "Clear to Direct",
      "确认应用": "Apply Proxy",
      "代理地址列表（每行一个）": "Proxy URLs (one per line)",
      "账号分组管理 (Account Groups)": "Account Groups",
      "+ 创建分组": "+ Create Group",
      "将上游账号归入不同分组，并在「网关子密钥」中绑定对应分组，即可在单实例内实现严格分组隔离（绝不跨组回退）。": "Assign accounts into groups and bind sub-keys to a group for strict single-instance pool isolation (never falls back to global pool).",
      "绑定账号分组（留空 = 全局凭证池）": "Bound Account Group (Blank = Global Pool)",
      "全局凭证池（不限制分组）": "Global Pool (Unrestricted)",
      "严格分组隔离：仅调度组内账号，组内全不可用时直接返回 503/429，绝不跨组或回退全局池。": "Strict pool isolation: schedules only accounts in this group; returns 503/429 when unavailable and never falls back to global pool.",
      "客户端系统提示词兼容模式": "Client System Prompt Compatibility",
      "默认档保持最小改动（纯聊天 100% 原样透传，带工具仅剔除第三方 CLI/IDE 品牌身份撞车句）；重型 IDE、公益站或 quick-smart 推荐切换为「白名单瘦身」（完整保留目录、项目规则、自定义 Skills 与全部工具）。": "Default keeps minimal changes (100% verbatim on plain chat; only removes conflicting 3rd-party CLI/IDE identity lines on tool turns). Heavy IDEs, shared hubs, or quick-smart are recommended to use Whitelist Diet (keeps cwd, project rules, custom skills, and all tools).",
      "标准兼容（默认 · 最小改动）": "Standard Compat (Default · Minimal)",
      "白名单瘦身（重型 IDE / smart 推荐）": "Whitelist Diet (Heavy IDE / smart Recommended)",
      "纯净模式（抗误拦最强 · 仅保留工具）": "Minimal Strip (Strongest · Tools Only)",
      "同步 Agent": "Sync Cloud Agents",
      "同步云端智能体": "Sync Cloud Agents",
      "智能体名称": "Agent Name",
      "智能体描述": "Agent Description",
      "同步方式": "Sync Mode",
      "新增云端智能体（推荐 · 不覆盖已有个人智能体）": "Create New Cloud Agent (Recommended · never overwrites existing agents)",
      "优先原地升级同名 / 旧版 Bridge（无则新增）": "Upgrade Matching Name / Legacy Bridge In-Place (create if missing)",
      "创建 / 更新后自动设为账号默认智能体": "Set as account default agent automatically",
      "立即更新账号绑定的 Agent ID 并刷新该账号热会话连接，下一轮对话直接生效": "Immediately binds the new Agent ID and refreshes warm sessions for the next turn",
      "高级：查看 / 微调智能体系统指令（默认套用全局推荐模板）": "Advanced: View / customize agent instructions (uses global template by default)",
      "恢复内置推荐模板": "Reset Built-in Template",
      "开始同步并发布": "Sync & Publish",
      "恢复默认": "Reset Default",

      "输入管理员访问密码以解锁多账号调度、模型权限、实时日志与额度中心。": "Enter the admin password to unlock account pool routing, model access, live logs, and quota telemetry.",
      "管理员密码": "Admin password",
      "验证并进入控制台": "Sign In to Console",
      "本地私有部署 · 仅保存凭据与统计元数据，不留存任何对话内容": "Self-hosted gateway · stores credentials & metadata only, never chat content",
      "显示/隐藏密码": "Show / hide password",
      "切换主题": "Toggle theme",
      "切换语言": "Switch language",
      "总览监控": "Overview",
      "实时请求日志": "Request Logs",
      "凭证与额度池": "Credentials & Quotas",
      "网关子密钥管理": "Client Sub-Keys",
      "模型权限管理": "Model Access",
      "路由与亲和策略": "Routing & Affinity",
      "在线测试与接入": "Playground & Setup",
      "改密": "Password",
      "退出": "Sign Out",
      "同步最新额度": "Sync Quotas",
      "刷新已启用": "Sync Enabled",
      "仅刷新已启用账号": "Sync Enabled Only",
      "刷新全部账号（含停用）": "Sync All (incl. Disabled)",
      "重置筛选": "Reset",
      "+ 添加凭证": "+ Add Key",
      "关闭": "Close",
      "今天": "Today",
      "近 7 天": "Last 7 Days",
      "近 30 天": "Last 30 Days",
      "统计仅记录模型、子密钥、客户端 IP、账号与 token 数，不保存任何对话内容": "Metadata only (model, sub-key, client IP, account, token counts). Conversation content is never stored.",
      "请求数": "Requests",
      "错误 0": "Errors 0",
      "成功率 —": "Success Rate —",
      "Token 总量": "Total Tokens",
      "入 0 · 缓 0 · 出 0": "In 0 · Cache 0 · Out 0",
      "缓存命中率": "Cache Hit Rate",
      "缓存读取占输入侧比例": "Cached reads as share of input",
      "可用账号": "Active Accounts",
      "并发 0 · 异常熔断 0": "In-flight 0 · Tripped 0",
      "热连接加速": "Warm & Standby Pool",
      "待命 0": "Ready 0",
      "待命连接 0 · 复用会话 0": "Standby 0 · Warm 0",
      "模型分布（按 Token）": "Model Breakdown (by Tokens)",
      "Token 趋势": "Token Trend",
      "2 步快速开始使用": "Quick Start in 2 Steps",
      "查看调用密钥 →": "View API Keys →",
      "请求模型": "Requested",
      "实际路由": "Routed",
      "按模型": "Models",
      "按账号": "Accounts",
      "按子密钥": "Sub-Keys",
      "查看全部日志 →": "All Logs →",
      "管理凭证 →": "Manage Keys →",
      "凭证池实时额度速览": "Credential Pool Quota Snapshot",
      "AWS Quick 凭证管理": "AWS Quick Credentials",
      "添加 AWS Quick 账号凭证": "Add AWS Quick Credentials",
      "点击任意账号行可直接跳转查看该账号的专属实时请求日志": "Click any account row to filter live request logs for that account",
      "状态": "Status",
      "运行与调度": "Status & Dispatch",
      "最近请求": "Recent Requests",
      "仅元数据，默认展示最近 10 条（不保存任何对话内容）": "Metadata only · latest 10 requests (no conversation text stored)",
      "全部 IP": "All IPs",
      "全部子密钥": "All Sub-Keys",
      "全部客户端": "All Clients",
      "时间": "Time",
      "模型 / 实际路由": "Model / Routed",
      "子密钥": "Sub-Key",
      "客户端 / IP": "Client / IP",
      "首包 / 总耗时": "TTFT / Total",
      "首包 / 耗时": "TTFT / Total",
      "耗时": "Latency",
      "输入 / 缓存 / 输出": "In / Cache / Out",
      "入 / 缓 / 出": "In / Cache / Out",
      "Token 用量": "Tokens",
      "实时请求日志（仅元数据，点击任意行查看复用诊断）": "Live Request Logs (metadata only; click a row for trace diagnostics)",
      "网关不保存对话内容，仅记录模型、账号、耗时、Token 与单向指纹": "Metadata only: records model, account, latency, tokens, and one-way hashes (never chat content)",
      "全部执行账号": "All Accounts",
      "全部请求类型": "All Types",
      "生成中": "Running",
      "含工具调用": "With Tools",
      "含思考链": "With Thinking",
      "异常报错": "Errors",
      "搜模型 / 客户端 / UA...": "Search model / client / UA...",
      "实时刷新(3s): 开": "Live Poll (3s): ON",
      "刷新": "Refresh",
      "清空": "Clear",
      "模型 / 协议": "Model / Protocol",
      "执行账号 / 模式": "Account / Mode",
      "执行账号": "Account",
      "输出与上下文": "Output & Context",
      "上下文与特征": "Context & Signals",
      "启用": "Enabled",
      "操作": "Actions",
      "网关对外调用密钥管理 (Client Gateway Sub-Keys)": "Client Gateway Sub-Keys",
      "支持创建多把网关子密钥分发给不同客户端或同事，每把密钥可独立勾选允许访问的模型白名单并统计用量": "Issue client sub-keys with independent model allowlists, request/concurrency caps, and expiration",
      "+ 创建网关子密钥": "+ Create Sub-Key",
      "密钥名称": "Name",
      "Token (点击安全复制)": "Token (Click to Copy)",
      "可访问模型范围": "Allowed Models",
      "次数限制 / 有效期": "Quota / Expiry",
      "累计 Token / 最近调用": "Tokens / Last Used",
      "对外开放模型列表与启停管理 (Model Access Control)": "Model Access Control",
      "刷新上游模型目录": "Refresh Catalog",
      "搜索模型 ID 或名称...": "Search model ID or name...",
      "已勾选 0 项": "0 selected",
      "批量启用勾选": "Enable Selected",
      "批量禁用勾选": "Disable Selected",
      "仅启用勾选项(白名单)": "Whitelist Selected",
      "仅保留当前勾选的模型启用，其余全部禁用": "Keep only selected models enabled and disable all others",
      "全部恢复启用": "Enable All",
      "全选当前筛选列表": "Select all filtered items",
      "对外状态": "Enabled",
      "模型 ID (Model ID)": "Model ID",
      "显示名称": "Display Name",
      "支持调节参数": "Supported Params",
      "点击左侧菜单自动加载实时模型目录...": "Loading live model catalog...",
      "账号分配与防误拦策略": "Account Routing & Safety Policies",
      "保存配置": "Save Settings",
      "多账号分配方式": "Account Distribution",
      "决定每次对话交给哪个账号处理。推荐「智能按余量分配」，自动挑额度最充足、当前最空闲的健康账号。": "Controls which account handles each request. Smart Quota-Aware (recommended) picks the healthiest account with the most headroom and lowest concurrency.",
      "智能按余量分配（推荐 · 最空闲）": "Smart Quota-Aware (Recommended)",
      "按空闲优先（谁最闲给谁）": "Least Busy First",
      "依次轮流使用（均匀轮询）": "Round-Robin",
      "同一对话固定用同一账号": "Pin Conversation to Same Account",
      "开启后，同一个聊天窗口在有效期内会一直用同一个账号续聊（响应更快、上下文不断层）；原账号没额度或限流时会自动换到其他健康账号。": "Keeps the same chat window pinned to one healthy account within TTL for faster warm turns; fails over automatically on exhaustion or rate limits.",
      "保留时长(秒):": "TTL (s):",
      "账号失效或没额度时自动跳过": "Auto-Skip Exhausted or Expired Accounts",
      "某个账号额度用完或登录过期时，当前对话会无感切到其他健康账号继续回答，同时自动暂停故障账号（等额度重置后会自动恢复）。": "Seamlessly fails over mid-request to another healthy account when an account runs out of quota or expires, and pauses it until reset.",
      "无痕隐私模式（不留云端记录）": "Incognito Privacy Mode (No Cloud History)",
      "默认开启。聊天内容不会保存到 AWS Quick 云端历史记录，隐私更安全；如果关闭，对话会留在云端，之后可在「凭证与额度池」一键清空。": "On by default. Keeps chats out of AWS Quick cloud history; when disabled, chats stay in cloud history until cleared from Credentials.",
      "自动配置编程专用助手": "Auto-Configure Coding Assistant",
      "默认开启。首次使用新账号时自动创建并绑定轻量编程助手，让写代码和调用工具更稳定；点右侧可自定义默认提示词。": "On by default. Automatically creates and binds a lightweight coding assistant for new accounts to improve coding & tool-call reliability.",
      "当前固定绑定的活跃对话": "Active Pinned Conversations",
      "查看哪些对话窗口正在固定复用哪个账号，清空后会重新自由分配": "See which conversations are currently pinned to which account slots; clearing re-enables free routing",
      "清空绑定": "Clear Bindings",
      "对话标识 (Conversation Key)": "Conversation Key",
      "绑定账号": "Pinned Account",
      "复用次数": "Reuse Hits",
      "最近活跃": "Last Active",
      "剩余时间": "Remaining TTL",
      "发送测试": "Send Test",
      "点击「发送测试」查看实时返回结果与实际路由模型...": "Click Send Test to inspect live response and routed model...",
      "请求诊断（仅元数据）": "Trace Diagnostics (Metadata Only)",
      "刷新详情": "Refresh",
      "✕ 关闭": "✕ Close",
      "关闭诊断抽屉": "Close diagnostics drawer",
      "关闭弹窗": "Close modal",
      "网页授权（推荐 · 90天）": "Web OAuth (Recommended · 90d)",
      "Cookie 导入": "Cookie Import",
      "批量导入": "Batch JSON",
      "识别账号": "Identify Account",
      "同意授权": "Approve Access",
      "第 1 步 · 识别账号归属": "Step 1 · Identify Account Region",
      "先识别你的账号所在区域：复制下方链接到已登录 AWS Quick 的浏览器打开，页面跳转报错后，把地址栏 URL 粘贴回来。": "First identify your account region: copy the URL below, open it in a browser signed into AWS Quick, and paste back the redirected localhost URL.",
      "复制第 1 步链接（识别账号）": "Copy Step 1 URL (Identify Account)",
      "粘贴 localhost:18080/callback?... 地址（粘贴自动进第 2 步）": "Paste localhost:18080/callback?... URL (auto-advances to Step 2)",
      "下一步": "Next",
      "第 1 步已完成": "Step 1 completed",
      "← 返回上一步": "← Back to Step 1",
      "最后一步 · 获取 90 天授权": "Step 2 · Grant 90-Day Authorization",
      "复制授权链接（去点 Allow access）": "Copy Auth URL (Click Allow access)",
      "粘贴 127.0.0.1:18080/?code=... 地址（粘贴自动完成）": "Paste 127.0.0.1:18080/?code=... URL (auto-completes)",
      "完成授权": "Complete",
      "网页 Cookie / 凭证导入": "Web Cookie / Credential Import",
      "短期备用": "Short-term Fallback",
      "粘贴包含 Cookie 的请求（Copy as cURL）或已有凭证字符串...": "Paste Copy-as-cURL request with Cookie or existing oauth:/web: credential...",
      "JSON 备份批量恢复": "Batch Restore from JSON Backup",
      "保留备注与代理": "Preserves Labels & Proxies",
      "上传 JSON 备份文件": "Upload JSON backup file",
      "支持「导出 JSON」生成的备份，自动还原备注、独立代理与启停状态": "Supports files from Export JSON; restores labels, proxies, groups, and enabled states",
      "选择文件": "Choose File",
      "备注名称（可选，建议填邮箱或昵称方便区分）": "Label (optional, e.g. email or nickname)",
      "例如：user@gmail.com 或 主力 1号（留空自动编号）": "e.g. user@example.com or Primary #1 (auto-numbered if blank)",
      "更多选项（分组 / 独立代理 / 初始状态 / 企业工作区）": "More options (Group / Proxy / Status / Enterprise)",
      "账号类型": "Account Type",
      "个人版账号（默认，支持各类个人登录方式）": "Personal Account (Default)",
      "企业 SSO 工作区（自定义 Issuer URL / WS Host）": "Enterprise SSO Workspace (Custom Issuer URL / WS Host)",
      "企业 Issuer URL（含 ssoins-...）": "Enterprise Issuer URL (contains ssoins-...)",
      "企业 WS Host（如 qbs-cell....aws.dev）": "Enterprise WS Host (e.g. qbs-cell....aws.dev)",
      "独立出口代理（可选，支持 http/https/socks5 及 ip:port:user:pass）": "Per-Account Proxy (optional, http/https/socks5 or host:port:user:pass)",
      "如 socks5://user:pass@1.2.3.4:1080 或 1.2.3.4:8080:user:pass": "e.g. socks5://user:pass@1.2.3.4:1080 or 1.2.3.4:8080:user:pass",
      "专属自定义 Agent ID（可选，覆盖全局 chat_agent_id，留空跟随全局设置）": "Custom Agent ID (optional, overrides global chat_agent_id)",
      "如自定义 Quick Agent UUID / ARN（可选）": "Custom Quick Agent UUID / ARN (optional)",
      "初始状态": "Initial State",
      "立即启用": "Enabled",
      "停用备用": "Disabled (Standby)",
      "取消": "Cancel",
      "确认导入并同步额度": "Import & Sync Quotas",
      "创建网关子密钥": "Create Client Sub-Key",
      "一键场景模板": "Quick Presets",
      "按用途自动填入推荐并发与有效期": "Auto-fill recommended concurrency & expiration",
      "自用不限": "Personal",
      "公益分享 (推荐)": "Public Share (Recommended)",
      "小团队共享": "Team Share",
      "密钥名称备注": "Sub-Key Name",
      "例如：公益体验站 / 前端组专用 Key": "e.g. Public Trial / Frontend Team Key",
      "自定义 Token（留空自动生成）": "Custom Token (blank = auto-generate)",
      "留空自动生成 sk-aq-... 高强度密钥": "Leave blank to auto-generate sk-aq-... token",
      "并发保护与有效期": "Concurrency & Expiration",
      "留空或 0 表示不限制": "Blank or 0 = unlimited",
      "单 IP 最大并发": "Max Concurrent per IP",
      "不限（公益站建议 2）": "Unlimited (2 recommended for public)",
      "不限": "None",
      "1 并发": "1",
      "2 并发": "2",
      "4 并发": "4",
      "防单人多开窗口占满全池，自动放行模型列表与计数接口。": "Prevents one client from saturating the pool (/v1/models & count_tokens exempt).",
      "保存时解除旧版次数限制": "Clear legacy request-count cap on save",
      "整 Key 总并发上限": "Key-Wide Max Concurrency",
      "不限总并发": "Unlimited",
      "给分享 Key 设总并发封顶，为你的自用 Key 留出专属通道。": "Caps total concurrency of this key to keep headroom for your own key.",
      "到期失效时间（留空 = 永不过期）": "Expiration Time (blank = never)",
      "永不": "Never",
      "+1天": "+1d",
      "+7天": "+7d",
      "+30天": "+30d",
      "严格隔离：仅调度组内账号，绝不跨组或回退全局池。": "Strict isolation: schedules only accounts in this group, never falls back.",
      "模型访问权限策略": "Model Access Policy",
      "允许全部已启用模型（不限）": "All enabled models (unrestricted)",
      "仅限下方勾选模型（白名单）": "Checked models only (allowlist)",
      "已选 0 项": "0 picked",
      "全选": "Select All",
      "保存网关密钥配置": "Save Sub-Key",
      "版本信息与更新指南": "Version & Updates",
      "重新检查更新": "Check Updates",
      "支持网页 OAuth 授权（90天自动续期）、Cookie 导入、独立出口代理与云端会话一键清理": "Web OAuth (90-day auto-refresh), Cookie import, per-account proxy, and one-click cloud session cleanup",
      "全部状态": "All Statuses",
      "在线可用": "Healthy",
      "短时冷却": "Cooldown",
      "月度耗尽": "Monthly Exhausted",
      "令牌失效 · 可重登": "Token Revoked",
      "风控冻结 · 可删": "Suspended · Deletable",
      "手动停用": "Manual Disabled",
      "最新导入优先": "Newest First",
      "最早导入优先": "Oldest First",
      "剩余额度最多": "Most Quota Left",
      "调度次数最多": "Most Requests",
      "清理会话": "Clear Sessions",
      "导入 JSON": "Import JSON",
      "导出 JSON": "Export JSON",
      "批量启用": "Enable Selected",
      "批量停用": "Disable Selected",
      "批量删除": "Delete Selected",
      "检测与维护": "Maintenance",
      "导入 / 导出": "Import / Export",
      "批量操作": "Bulk Actions",
      "重测复活异常号": "Recheck & Revive",
      "选择目标分组、移回全局池，或直接新建分组并分配。": "Choose an existing group, move back to the global pool, or create a new group.",
      "目标分组": "Target Group",
      "新分组名称": "New Group Name",
      "例如：team-a / vip / 研发一组": "e.g. team-a / vip / prod",
      "确认分组": "Apply Group",
      "账号信息": "Account Info",
      "套餐与智能体": "Plan & Agent",
      "额度余量": "Quota Remaining",
      "运行状态": "Runtime Status",
      "快捷接入、分享与在线测试": "Quick Connect, Share & Live Test",
      "点击上方任意子密钥的「接入」按钮（或点击 Token），自动填入真实接口地址与 API Key，可直接复制发给他人或在线测一下": "Click Connect (or Token) on any sub-key above to populate the live Base URL and API Key for sharing or testing",
      "一键分享": "Quick Share",
      "OpenAI 接入": "OpenAI Setup",
      "在线测试": "Live Test",
      "一键复制分享": "Copy Share Info",
      "复制代码": "Copy Code",
      "加载中...": "Loading...",
      "模型定位": "Model Role",
      "默认模板": "Default",
      "编辑模板": "Edit Template"
    };


    // ==================== CUSTOM STYLED SELECTS ====================
    const cSelMenu = $("cSelMenu");
    let cSelActive = null;
    function closeCSelMenu() {
      if (cSelMenu) cSelMenu.classList.remove("open");
      if (cSelActive) {
        cSelActive.trigger.classList.remove("open");
        cSelActive.trigger.setAttribute("aria-expanded", "false");
        cSelActive = null;
      }
    }
    function syncSelectUi(sel) {
      if (!sel || !sel._cSelTrigger) return;
      const opt = sel.options[sel.selectedIndex] || sel.options[0];
      sel._cSelLbl.textContent = opt ? opt.textContent : "";
      if (sel.classList.contains("mono")) sel._cSelTrigger.classList.add("mono");
    }
    function enhanceSelect(sel) {
      if (!sel || (sel.getAttribute && sel.getAttribute("data-no-enhance") === "1")) return;
      if (sel._cSelWrap) { syncSelectUi(sel); return; }
      const wrap = document.createElement("div");
      wrap.className = "c-sel-wrap";
      if (sel.style.minWidth) wrap.style.minWidth = sel.style.minWidth;
      if (sel.style.width) wrap.style.width = sel.style.width;
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "c-sel-trigger" + (sel.classList.contains("mono") ? " mono" : "");
      trigger.setAttribute("aria-haspopup", "listbox");
      trigger.setAttribute("aria-expanded", "false");
      if (sel.getAttribute("aria-label")) trigger.setAttribute("aria-label", sel.getAttribute("aria-label"));
      const lbl = document.createElement("span");
      lbl.className = "c-sel-trigger-lbl";
      trigger.appendChild(lbl);
      const chev = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      chev.setAttribute("viewBox", "0 0 24 24");
      chev.setAttribute("fill", "none");
      chev.setAttribute("stroke", "currentColor");
      chev.setAttribute("stroke-width", "2");
      chev.setAttribute("class", "c-sel-chev");
      chev.setAttribute("aria-hidden", "true");
      chev.innerHTML = '<polyline points="6 9 12 15 18 9"/>';
      sel.parentNode.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      wrap.appendChild(trigger);
      wrap.appendChild(chev);
      sel.classList.add("c-sel-native");
      sel.tabIndex = -1;
      sel.setAttribute("aria-hidden", "true");
      sel._cSelWrap = wrap;
      sel._cSelTrigger = trigger;
      sel._cSelLbl = lbl;
      syncSelectUi(sel);
      const openMenu = () => {
        closeCSelMenu();
        cSelActive = { sel, trigger };
        trigger.classList.add("open");
        trigger.setAttribute("aria-expanded", "true");
        cSelMenu.innerHTML = "";
        Array.from(sel.options).forEach((o) => {
          const item = document.createElement("button");
          item.type = "button";
          item.setAttribute("role", "option");
          item.setAttribute("aria-selected", o.value === sel.value ? "true" : "false");
          item.className = "c-sel-opt" + (o.value === sel.value ? " active" : "") + (sel.classList.contains("mono") ? " mono" : "");
          const t = document.createElement("span");
          t.textContent = o.textContent;
          const chk = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          chk.setAttribute("viewBox", "0 0 24 24");
          chk.setAttribute("fill", "none");
          chk.setAttribute("stroke", "currentColor");
          chk.setAttribute("stroke-width", "2.4");
          chk.setAttribute("class", "c-sel-chk");
          chk.innerHTML = '<polyline points="20 6 9 17 4 12"/>';
          item.appendChild(t);
          item.appendChild(chk);
          item.onclick = () => {
            if (sel.value !== o.value) {
              sel.value = o.value;
              sel.dispatchEvent(new Event("change", { bubbles: true }));
            }
            syncSelectUi(sel);
            closeCSelMenu();
            trigger.focus();
          };
          cSelMenu.appendChild(item);
        });
        const rect = trigger.getBoundingClientRect();
        cSelMenu.style.minWidth = Math.max(rect.width, 160) + "px";
        cSelMenu.classList.add("open");
        const mw = cSelMenu.offsetWidth || rect.width;
        const mh = cSelMenu.offsetHeight || 200;
        const left = Math.min(window.innerWidth - mw - 12, Math.max(12, rect.left));
        const top = rect.bottom + mh + 12 > window.innerHeight ? Math.max(12, rect.top - mh - 4) : rect.bottom + 4;
        cSelMenu.style.left = left + "px";
        cSelMenu.style.top = top + "px";
      };
      trigger.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (cSelActive && cSelActive.sel === sel) { closeCSelMenu(); return; }
        openMenu();
      });
      trigger.addEventListener("keydown", (ev) => {
        if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
          ev.preventDefault();
          const idx = sel.selectedIndex;
          const next = ev.key === "ArrowDown" ? Math.min(sel.options.length - 1, idx + 1) : Math.max(0, idx - 1);
          if (next !== idx && sel.options[next]) {
            sel.selectedIndex = next;
            sel.dispatchEvent(new Event("change", { bubbles: true }));
            syncSelectUi(sel);
          }
        } else if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          if (cSelActive && cSelActive.sel === sel) closeCSelMenu();
          else openMenu();
        } else if (ev.key === "Escape") {
          closeCSelMenu();
        }
      });
    }
    function syncAllSelects() { document.querySelectorAll("select").forEach(enhanceSelect); }
    document.addEventListener("click", closeCSelMenu);
    window.addEventListener("resize", closeCSelMenu);

    function tr(zh, en) { return currentLang === "en" ? en : zh; }

    const nodeOrigMap = new WeakMap();
    function applyDomI18n() {
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      let node;
      while ((node = walk.nextNode())) {
        const p = node.parentElement;
        if (!p || p.tagName === "SCRIPT" || p.tagName === "STYLE" || p.classList.contains("mono")) continue;
        const raw = node.nodeValue || "";
        const trimmed = raw.trim();
        if (!trimmed) continue;

        let orig = nodeOrigMap.get(node);
        if (!orig && EN_STATIC[trimmed]) {
          orig = trimmed;
          nodeOrigMap.set(node, orig);
        }
        if (orig) {
          const target = currentLang === "en" ? (EN_STATIC[orig] || orig) : orig;
          node.nodeValue = raw.replace(trimmed, target);
        }
      }
      document.querySelectorAll("[placeholder],[title],[aria-label]").forEach((el) => {
        ["placeholder", "title", "aria-label"].forEach((attr) => {
          const cur = el.getAttribute(attr);
          if (!cur) return;
          const dataAttr = "data-i18n-orig-" + attr;
          if (!el.hasAttribute(dataAttr) && EN_STATIC[cur]) el.setAttribute(dataAttr, cur);
          if (el.hasAttribute(dataAttr)) {
            const orig = el.getAttribute(dataAttr) || "";
            el.setAttribute(attr, currentLang === "en" ? (EN_STATIC[orig] || orig) : orig);
          }
        });
      });
    }

    function applyLang(lang) {
      currentLang = lang === "en" ? "en" : "zh";
      localStorage.setItem(LANG_KEY, currentLang);
      document.documentElement.lang = currentLang === "en" ? "en" : "zh-CN";
      applyDomI18n();
      if (typeof syncAllSelects === 'function') syncAllSelects();
      if (typeof window.__syncPromptUiState === 'function') window.__syncPromptUiState();
      if ($("langToggleBtn")) $("langToggleBtn").querySelector(".tb-lbl").textContent = currentLang === "en" ? "EN" : "中文";
      if ($("loginLangBtn")) $("loginLangBtn").textContent = currentLang === "en" ? "中文" : "EN";
      if ($("pgPrompt") && ($("pgPrompt").value === "请先思考一下：为什么 0.1 + 0.2 在浮点数里不等于 0.3？用一句话总结。" || $("pgPrompt").value === "Briefly explain in one sentence why 0.1 + 0.2 !== 0.3 in floating-point arithmetic.")) {
        $("pgPrompt").value = currentLang === "en"
          ? "Briefly explain in one sentence why 0.1 + 0.2 !== 0.3 in floating-point arithmetic."
          : "请先思考一下：为什么 0.1 + 0.2 在浮点数里不等于 0.3？用一句话总结。";
      }
      if ($("themeToggleBtn")) applyTheme(document.documentElement.getAttribute("data-theme") || "light");
      if ($("livePollLogsBtn")) $("livePollLogsBtn").textContent = tr("实时刷新(3s): ", "Live Poll (3s): ") + (liveLogsPoll ? tr("开", "ON") : tr("关", "OFF"));
      if ($("topbarTitle")) $("topbarTitle").textContent = (tabTitles[activeTab] ? tabTitles[activeTab]() : tr("控制台", "Console"));
      if ($("onboardSteps")) $("onboardSteps").innerHTML = currentLang === "en" ? '1. Click <strong>+ Add Credential</strong> on the right and sign in once via browser (90-day auto-refresh).<br/>2. Click <strong>View API Keys →</strong> to copy your Base URL &amp; API Key into Claude Code, Cherry Studio, Cline, or any OpenAI/Anthropic client.' : '① 点击右侧「+ 添加凭证」，通过浏览器完成一次授权登录（支持 90 天自动续期）。<br/>② 点击「查看调用密钥 →」复制接口地址和 API Key，填进 Claude Code / Cherry Studio / Cline 等客户端即可对话。';
      if (lastConsoleData) renderAll(lastConsoleData);
      if (lastOverviewData) renderOverview(lastOverviewData);
      if (typeof renderCredStatusMs === "function") renderCredStatusMs();
      if (logsCache.length) renderLogsTable();
      if (openTraceDetail) renderDrawerContent();
      if (modelsCatalogCache.length) renderModelsTable();
      if (clientKeysCache.length) renderClientKeysTable();
      if ($("groupsModal") && $("groupsModal").classList.contains("open")) renderGroupsModalList();
      if (cachedVersionInfo) {
        updateVersionPill(cachedVersionInfo);
        if ($("updateModal") && $("updateModal").classList.contains("open")) renderUpdateModal(cachedVersionInfo);
      }
      if ($("appShell").style.display !== "none") showConsole();
    }

    function applyTheme(t) {
      document.documentElement.setAttribute("data-theme", t);
      localStorage.setItem(THEME_KEY, t);
      const lbl = t === "dark" ? tr("深色", "Dark") : tr("浅色", "Light");
      if ($("themeToggleBtn") && $("themeToggleBtn").querySelector(".tb-lbl")) {
        $("themeToggleBtn").querySelector(".tb-lbl").textContent = lbl;
      }
      if ($("loginThemeBtn")) $("loginThemeBtn").textContent = lbl;
    }
    applyTheme(localStorage.getItem(THEME_KEY) || "light");
    syncAllSelects();
    const toggleThemeAction = () => {
      const cur = document.documentElement.getAttribute("data-theme");
      applyTheme(cur === "dark" ? "light" : "dark");
    };
    if ($("themeToggleBtn")) $("themeToggleBtn").onclick = toggleThemeAction;
    if ($("loginThemeBtn")) $("loginThemeBtn").onclick = toggleThemeAction;
    if ($("langToggleBtn")) $("langToggleBtn").onclick = () => applyLang(currentLang === "zh" ? "en" : "zh");
    if ($("loginLangBtn")) $("loginLangBtn").onclick = () => applyLang(currentLang === "zh" ? "en" : "zh");
    if ($("loginPwdToggleBtn") && $("loginPwdInput")) {
      $("loginPwdToggleBtn").onclick = () => {
        const inp = $("loginPwdInput");
        const show = inp.type === "password";
        inp.type = show ? "text" : "password";
        $("loginPwdToggleBtn").setAttribute("aria-pressed", show ? "true" : "false");
        $("loginPwdToggleBtn").innerHTML = show
          ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
          : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
      };
    }

    function notify(msg, isErr = false) {
      const stack = $("toastStack");
      if (!stack) return;
      const item = document.createElement("div");
      item.className = "toast-item " + (isErr ? "err" : "ok");
      const iconSvg = isErr
        ? '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M8 4.6V8.5M8 11.1H8.01" stroke="var(--panel)" stroke-width="1.6" stroke-linecap="round"/></svg>'
        : '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M5.2 8.2L7.1 10.1L11 6" stroke="var(--panel)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      item.innerHTML = '<span class="toast-icon">' + iconSvg + '</span><span style="flex:1;word-break:break-word;">' + esc(msg) + '</span><button type="button" class="toast-close" aria-label="Close">✕</button>';
      const remove = () => {
        if (item.parentNode) item.parentNode.removeChild(item);
      };
      item.querySelector(".toast-close").onclick = remove;
      stack.appendChild(item);
      while (stack.children.length > 4) stack.removeChild(stack.firstChild);
      setTimeout(remove, isErr ? 5000 : 3200);
    }
    window.hideNotice = () => {};

    function uiPrompt(opts) {
      return new Promise((resolve) => {
        const modal = $("uiPromptModal");
        const input = $("uiPromptInput");
        $("uiPromptTitle").textContent = opts.title || tr("输入", "Input");
        $("uiPromptDesc").textContent = opts.desc || "";
        input.type = opts.type || "text";
        input.placeholder = opts.placeholder || "";
        input.value = opts.value || "";
        $("uiPromptOkBtn").textContent = opts.okText || tr("确定", "Save");
        $("uiPromptCancelBtn").textContent = tr("取消", "Cancel");
        const finish = (val) => {
          modal.classList.remove("open");
          modal.onclick = null;
          input.onkeydown = null;
          $("uiPromptOkBtn").onclick = null;
          $("uiPromptCancelBtn").onclick = null;
          $("uiPromptCloseBtn").onclick = null;
          resolve(val);
        };
        $("uiPromptOkBtn").onclick = () => finish(input.value);
        $("uiPromptCancelBtn").onclick = () => finish(null);
        $("uiPromptCloseBtn").onclick = () => finish(null);
        modal.onclick = (e) => { if (e.target === modal) finish(null); };
        input.onkeydown = (e) => {
          if (e.key === "Enter") { e.preventDefault(); finish(input.value); }
          if (e.key === "Escape") { e.preventDefault(); finish(null); }
        };
        modal.classList.add("open");
        setTimeout(() => { input.focus(); input.select(); }, 40);
      });
    }

    function uiConfirm(opts) {
      return new Promise((resolve) => {
        const modal = $("uiConfirmModal");
        $("uiConfirmTitle").textContent = opts.title || tr("确认操作", "Confirm");
        $("uiConfirmDesc").textContent = opts.desc || "";
        const okBtn = $("uiConfirmOkBtn");
        okBtn.textContent = opts.okText || tr("确认", "Confirm");
        okBtn.className = opts.danger ? "btn-danger" : "btn-solid";
        $("uiConfirmCancelBtn").textContent = tr("取消", "Cancel");
        const finish = (ok) => {
          modal.classList.remove("open");
          modal.onclick = null;
          okBtn.onclick = null;
          $("uiConfirmCancelBtn").onclick = null;
          $("uiConfirmCloseBtn").onclick = null;
          resolve(ok);
        };
        okBtn.onclick = () => finish(true);
        $("uiConfirmCancelBtn").onclick = () => finish(false);
        $("uiConfirmCloseBtn").onclick = () => finish(false);
        modal.onclick = (e) => { if (e.target === modal) finish(false); };
        modal.classList.add("open");
        setTimeout(() => okBtn.focus(), 40);
      });
    }

    function esc(v) {
      const d = document.createElement("div");
      d.textContent = v == null ? "" : String(v);
      return d.innerHTML.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }
    function fmt(n) { return Number(n || 0).toLocaleString("en-US"); }
    // Friendly token counts: 1.2万 / 3.4亿 (zh) or 12.3K / 3.4M (en); full number stays in hover title.
    function fmtTok(n) {
      const v = Number(n || 0), a = Math.abs(v);
      if (currentLang === "en") {
        if (a >= 999950000) return String(Number((v / 1000000000).toFixed(2))) + "B";
        if (a >= 999950) return String(Number((v / 1000000).toFixed(2))) + "M";
        if (a >= 1000) return String(Number((v / 1000).toFixed(1))) + "K";
        return fmt(v);
      }
      if (a >= 99995000) return String(Number((v / 100000000).toFixed(2))) + "亿";
      if (a >= 10000) return String(Number((v / 10000).toFixed(a >= 1000000 ? 1 : 2))) + "万";
      return fmt(v);
    }
    function tokSpan(n, extraStyle) {
      return '<span title="' + esc(fmt(n)) + '"' + (extraStyle ? ' style="' + extraStyle + '"' : '') + '>' + fmtTok(n) + '</span>';
    }
    // Clean international compact units (32.9K / 1.2M) for aligned telemetry tables
    function fmtTokCompact(n) {
      const v = Number(n || 0), a = Math.abs(v);
      if (a >= 999950000) return String(Number((v / 1000000000).toFixed(2))) + "B";
      if (a >= 999950) return String(Number((v / 1000000).toFixed(2))) + "M";
      if (a >= 1000) return String(Number((v / 1000).toFixed(a >= 100000 ? 0 : 1))) + "K";
      return fmt(v);
    }
    function renderModePillHtml(mode) {
      if (mode === "warm_incremental" || mode === "parked_tool_resume") {
        return '<span class="pill pill-blue">' + esc(tr("增量复用", "Incremental")) + '</span>';
      }
      if (mode === "incognito") {
        return '<span class="pill pill-ok">' + esc(tr("无痕隐私", "Incognito")) + '</span>';
      }
      if (mode === "cloud") {
        return '<span class="pill pill-warn">' + esc(tr("云端留存", "Cloud Saved")) + '</span>';
      }
      if (mode) {
        return '<span class="pill">' + esc(execModeLabel(mode)) + '</span>';
      }
      return "";
    }
    function renderLatencyCellHtml(ttftMs, durationMs) {
      const hasDur = durationMs != null && Number.isFinite(Number(durationMs));
      const hasTtft = ttftMs != null && Number.isFinite(Number(ttftMs));
      if (!hasDur && !hasTtft) {
        return '<td class="num-col mono"><span class="tok-sub-muted">—</span></td>';
      }
      const durSec = hasDur ? Number(durationMs) / 1000 : null;
      const durText = durSec != null ? durSec.toFixed(2) + "s" : "—";
      const ttftText = hasTtft ? (Number(ttftMs) / 1000).toFixed(2) + "s" : "—";
      const latCls = durSec != null && durSec >= 45 ? " very-slow" : durSec != null && durSec >= 15 ? " slow" : "";
      const tip = tr("总耗时 ", "Total ") + durText + " · " + tr("首包 ", "TTFT ") + ttftText;
      return '<td class="num-col mono" title="' + esc(tip) + '">' +
        '<div class="cell-stack align-right">' +
          '<div class="lat-main' + latCls + '">' + durText + '</div>' +
          '<div class="lat-sub">' + esc(tr("首包 ", "TTFT ")) + ttftText + '</div>' +
        '</div></td>';
    }
    function renderTokenCellHtml(inputTok, cacheReadTok, cacheWriteTok, outputTok) {
      const inp = Number(inputTok || 0);
      const cr = Number(cacheReadTok || 0);
      const cw = Number(cacheWriteTok || 0);
      const out = Number(outputTok || 0);
      const promptTotal = inp + cr + cw;
      const grandTotal = promptTotal + out;
      if (grandTotal <= 0) {
        return '<td class="num-col mono"><span class="tok-sub-muted">—</span></td>';
      }
      const tipParts = [
        tr("新输入: ", "Input: ") + fmt(inp),
        ...(cr > 0 ? [tr("缓存命中: ", "Cache read: ") + fmt(cr)] : []),
        ...(cw > 0 ? [tr("缓存写入: ", "Cache write: ") + fmt(cw)] : []),
        tr("输出: ", "Output: ") + fmt(out),
        tr("总计: ", "Total: ") + fmt(grandTotal)
      ];
      let subHtml = "";
      if (cr > 0 && promptTotal > 0) {
        const hitPct = Math.min(99, Math.max(1, Math.round((cr / promptTotal) * 100)));
        subHtml = '<div class="tok-cache-sub">' + esc(tr("缓存 ", "Cache ")) + hitPct + '% · ' + fmtTokCompact(cr) + '</div>';
      } else if (cw > 0) {
        subHtml = '<div class="tok-sub-muted">' + esc(tr("缓写 ", "Write ")) + fmtTokCompact(cw) + '</div>';
      } else {
        subHtml = '<div class="tok-sub-muted">' + esc(tr("总计 ", "Total ")) + fmtTokCompact(grandTotal) + '</div>';
      }
      return '<td class="num-col mono" title="' + esc(tipParts.join(" · ")) + '">' +
        '<div class="cell-stack align-right">' +
          '<div class="tok-main"><span class="tok-in">' + fmtTokCompact(promptTotal) + '</span><span class="tok-arrow">→</span><span class="tok-out">' + fmtTokCompact(out) + '</span></div>' +
          subHtml +
        '</div></td>';
    }

    function barColor(used) {
      if (used == null) return "var(--fg-faint)";
      if (used >= 90) return "var(--err)";
      if (used >= 70) return "var(--warn)";
      return "var(--ok)";
    }


    async function api(path, opts = {}) {
      const headers = Object.assign({ "Content-Type": "application/json", "X-Console-CSRF": "1", "X-Console-Lang": currentLang }, opts.headers || {});
      if (sessionBearer) headers["Authorization"] = "Bearer " + sessionBearer;
      const res = await fetch(basePath + path, Object.assign({ credentials: "same-origin" }, opts, { headers }));
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        showLoginGate();
        throw new Error((data.error && data.error.message) || tr("登录会话已过期", "Session expired"));
      }
      if (!res.ok) {
        throw new Error((data.error && data.error.message) || ("HTTP " + res.status));
      }
      return data;
    }

    let isInitialSetupMode = false;
    function applyLoginGateMode(setupMode) {
      isInitialSetupMode = Boolean(setupMode);
      const confirmEl = $("loginPwdConfirmInput");
      if (isInitialSetupMode) {
        if ($("loginGateTitle")) $("loginGateTitle").textContent = tr("初始化 aws-quick-admin", "Initialize aws-quick-admin");
        if ($("loginGateDesc")) $("loginGateDesc").textContent = tr("首次部署请设置管理员访问密码（至少 8 位），设置完成后自动保存并进入控制台。", "First-time setup: create an administrator password (min 8 chars) to secure your console.");
        $("loginPwdInput").placeholder = tr("设置管理员密码（至少 8 位）", "Create admin password (min 8 chars)");
        $("loginPwdInput").setAttribute("autocomplete", "new-password");
        if (confirmEl) {
          confirmEl.style.display = "block";
          confirmEl.required = true;
          confirmEl.placeholder = tr("再次确认管理员密码", "Confirm admin password");
        }
        $("loginSubmitBtn").textContent = tr("初始化密码并进入控制台", "Set Password & Continue");
      } else {
        if ($("loginGateTitle")) $("loginGateTitle").textContent = "aws-quick-admin";
        if ($("loginGateDesc")) $("loginGateDesc").textContent = tr("输入管理员访问密码以解锁多账号调度、模型权限、实时日志与额度中心。", "Enter your administrator password to access multi-account routing, models, logs, and quotas.");
        $("loginPwdInput").placeholder = tr("管理员密码", "Admin password");
        $("loginPwdInput").setAttribute("autocomplete", "current-password");
        if (confirmEl) {
          confirmEl.style.display = "none";
          confirmEl.required = false;
          confirmEl.value = "";
        }
        $("loginSubmitBtn").textContent = tr("验证并进入控制台", "Sign In");
      }
    }

    function showLoginGate(errMsg = "") {
      $("appShell").style.display = "none";
      $("loginGate").style.display = "flex";
      $("loginErrText").textContent = errMsg;
      setTimeout(() => $("loginPwdInput").focus(), 50);
    }

    function showConsole() {
      $("loginGate").style.display = "none";
      $("appShell").style.display = "grid";
    }

    const tabTitles = {
      overview: () => tr("总览监控", "Overview"),
      logs: () => tr("实时请求日志", "Request Logs"),
      credentials: () => tr("凭证与额度池", "Credentials & Quotas"),
      clientkeys: () => tr("网关子密钥管理", "Client Sub-Keys"),
      models: () => tr("模型权限管理", "Model Access"),
      routing: () => tr("路由与亲和策略", "Routing & Affinity")
    };

    function switchTab(tab) {
      activeTab = tab;
      if (tabTitles[tab]) { try { localStorage.setItem("aq_active_tab", tab); } catch {} }
      document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.getAttribute("data-tab") === tab));
      document.querySelectorAll(".view-pane").forEach((p) => p.classList.toggle("active", p.id === "pane-" + tab));
      $("topbarTitle").textContent = tabTitles[tab] ? tabTitles[tab]() : tr("控制台", "Console");
      if (tab === "logs") fetchLogs();
      if (tab === "models" && modelsCatalogCache.length === 0) loadModelsCatalog();
      if (tab === "clientkeys") {
        loadClientKeys();
        if (modelsCatalogCache.length === 0) loadModelsCatalog();
      }
    }

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.onclick = () => switchTab(btn.getAttribute("data-tab"));
    });

    window.jumpToAccountLogs = (slotId) => {
      $("logAccountFilter").value = slotId;
      syncSelectUi($("logAccountFilter"));
      switchTab("logs");
      renderLogsTable();
    };

    function updateAccountFilterDropdown(pool) {
      const sel = $("logAccountFilter");
      const prev = sel.value || "all";
      let html = '<option value="all">' + esc(tr("全部执行账号", "All Accounts")) + '</option>';
      pool.forEach((s) => {
        const title = (s.label ? (s.label + " (" + s.maskedKey + ")") : s.maskedKey);
        html += '<option value="' + esc(s.slotId) + '">' + esc(title) + '</option>';
      });
      sel.innerHTML = html;
      if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
      if (typeof syncSelectUi === "function") syncSelectUi(sel);
    }

    function renderQuotaCell(poolObj) {
      const rem = poolObj && poolObj.remainingPercent != null ? poolObj.remainingPercent : null;
      if (rem === null) return '<span style="color:var(--fg-faint);" title="' + esc(tr("点击同步最新额度获取", "Click Sync Quotas to fetch")) + '">—</span>';
      const used = Math.max(0, Math.min(100, 100 - rem));
      return '<div class="qbar-cell" title="' + esc(tr("已用 ", "Used ") + used.toFixed(1) + tr("% · 剩余 ", "% · left ") + rem.toFixed(1) + '%') + '">' +
        '<div class="qbar-top"><span class="mono">' + used.toFixed(1) + '%</span><span class="qbar-rem">' + esc(tr("剩余 ", "Left ")) + rem.toFixed(1) + '%</span></div>' +
        '<div class="qbar-track"><div class="qbar-fill" style="width:' + used + '%;background:' + barColor(used) + ';"></div></div>' +
      '</div>';
    }

    function renderBotCell(bot) {
      if (!bot) return '<span style="color:var(--fg-faint);">—</span>';
      if (!bot.hasLimit) return '<span style="color:var(--fg-muted);">' + esc(tr("无 Bot 额度", "No Bot Quota")) + '</span>';
      const rem = bot.remainingPercent;
      return '<div class="bot-stack">' + renderQuotaCell({ remainingPercent: rem }) + (bot.resetAt ? '<div style="font-size:11px;color:var(--fg-muted);margin-top:2px;">' + esc(tr("重置 ", "Resets ")) + esc(new Date(bot.resetAt).toLocaleDateString()) + '</div>' : '') + '</div>';
    }

    const CRED_STATUS_DEFS = [
      { key: "healthy", dot: "dot-ok", pill: "st-healthy", zh: "在线可用", en: "Healthy" },
      { key: "cooldown", dot: "dot-warn", pill: "st-cooldown", zh: "短时冷却", en: "Cooldown" },
      { key: "monthly_exhausted", dot: "dot-orange", pill: "st-monthly", zh: "月度耗尽", en: "Monthly Exhausted" },
      { key: "token_revoked", dot: "dot-revoked", pill: "st-revoked", zh: "令牌失效 · 可重登", en: "Token Revoked" },
      { key: "account_suspended", dot: "dot-err", pill: "st-suspended", zh: "风控冻结 · 可删", en: "Suspended · Deletable" },
      { key: "manual_disabled", dot: "dot-off", pill: "st-disabled", zh: "手动停用", en: "Manual Disabled" }
    ];

    function classifySlotStatus(slot) {
      if (!slot) return "manual_disabled";
      const reason = String(slot.autoDisabledReason || "");
      const syncErr = String(slot.lastSyncError || "");
      const combinedErr = reason + " " + syncErr;
      if (
        slot.authFailureCategory === "account_suspended" ||
        /sso-oauth:CreateToken|anonymous is not authorized to perform:\\s*sso-oauth|account\\s+(?:is\\s+)?(?:suspended|on\\s+hold)/i.test(combinedErr)
      ) {
        return "account_suspended";
      }
      if (
        slot.authFailureCategory === "token_revoked" ||
        slot.autoDisabledKind === "auth" ||
        /invalid_grant|invalid refresh token|re-?authorize|authorization expired/i.test(combinedErr)
      ) {
        return "token_revoked";
      }
      const q = slot.quota || {};
      const monthlyPct = q.premiumApiPool && q.premiumApiPool.usedPercent != null ? Number(q.premiumApiPool.usedPercent) : null;
      if (
        q.apiPoolExhausted === true ||
        (monthlyPct != null && Number.isFinite(monthlyPct) && monthlyPct >= 99.9) ||
        /Monthly 10h pool/i.test(reason)
      ) {
        return "monthly_exhausted";
      }
      if (
        q.autoPoolExhausted === true ||
        (slot.cooldownRemainingMs || 0) > 0 ||
        slot.autoDisabledKind === "quota" ||
        /Session burst pool|usage limit|quota[_ ]exhausted/i.test(reason)
      ) {
        return "cooldown";
      }
      if (!slot.enabled) return "manual_disabled";
      return "healthy";
    }

    function renderStatusDot(slot) {
      const cat = classifySlotStatus(slot);
      if (cat === "account_suspended") {
        return '<span class="status-pill st-suspended" title="' + esc(tr("AWS 账户已被风控冻结 (403 Account on Hold / sso-oauth:CreateToken)，无法续期，建议直接删除", "AWS Account suspended / on hold (403 sso-oauth:CreateToken). Cannot refresh; safe to delete.")) + '"><span class="dot dot-err"></span>' + esc(tr("风控冻结", "Suspended")) + '</span>';
      }
      if (cat === "token_revoked") {
        return '<span class="status-pill st-revoked" title="' + esc(tr("OAuth 刷新令牌已吊销或过期 (400 invalid_grant)，可点击右侧「重登救活」重新授权", "OAuth refresh token revoked/expired (400 invalid_grant). Click Re-auth to recover.")) + '"><span class="dot dot-revoked"></span>' + esc(tr("令牌失效", "Token Revoked")) + '</span>';
      }
      if (cat === "monthly_exhausted") {
        return '<span class="status-pill st-monthly" title="' + esc(tr("月度 10h 额度池已用尽，等待计费周期重置后自动恢复", "Monthly 10h quota pool exhausted; waiting for cycle reset.")) + '"><span class="dot dot-orange"></span>' + esc(tr("月度耗尽", "Monthly Full")) + '</span>';
      }
      if (cat === "cooldown") {
        const cdStr = slot.cooldownRemainingMs > 0 ? (" " + Math.ceil(slot.cooldownRemainingMs / 1000) + "s") : "";
        return '<span class="status-pill st-cooldown" title="' + esc(tr("短时 5h 窗口限额或 429 限流冷却中，结束后自动恢复", "5h burst window or rate-limit cooldown; recovers automatically.")) + '"><span class="dot dot-warn"></span>' + esc(tr("短时冷却", "Cooldown") + cdStr) + '</span>';
      }
      if (cat === "manual_disabled") {
        return '<span class="status-pill st-disabled" title="' + esc(tr("管理员手动停用，当前不参与调度", "Manually disabled by admin; excluded from routing.")) + '"><span class="dot dot-off"></span>' + esc(tr("手动停用", "Disabled")) + '</span>';
      }
      return '<span class="status-pill st-healthy"><span class="dot dot-ok"></span>' + esc(tr("在线可用", "Online")) + '</span>';
    }

    // ==================== OVERVIEW (ledger-backed charts) ====================
    const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
    const savedOvRange = lsGet("aq_ov_range");
    let ovRange = (savedOvRange === "today" || savedOvRange === "7d" || savedOvRange === "30d") ? savedOvRange : "today";
    if (ovRange !== "today") {
      document.querySelectorAll("#ovRangeSeg button").forEach((b) => b.classList.toggle("active", b.getAttribute("data-arg") === ovRange));
    }
    let ovDistMode = "model";
    const OV_COLORS = ["#10b981", "#3b82f6", "#f59e0b", "#a855f7", "#ef4444", "#06b6d4", "#84cc16", "#8e8e96"];

    function ovEmpty(msg) { return '<div class="ov-empty">' + esc(msg || tr("暂无数据", "No data")) + '</div>'; }

    function showOvTip(ev, html) {
      const tip = $("ovTip");
      if (!tip) return;
      tip.innerHTML = html;
      tip.classList.add("show");
      const pad = 14;
      const w = tip.offsetWidth || 180, h = tip.offsetHeight || 70;
      const left = Math.min(window.innerWidth - w - pad, ev.clientX + 14);
      const top = Math.max(pad, ev.clientY - h - 10);
      tip.style.left = left + "px";
      tip.style.top = top + "px";
    }
    function hideOvTip() {
      const tip = $("ovTip");
      if (tip) tip.classList.remove("show");
    }
    let activeChipTipEl = null;
    function showChipTipForEl(el) {
      const tip = $("ovTip");
      if (!tip || !el) return;
      const heading = el.getAttribute("data-tip-title") || "";
      const val = el.getAttribute("data-tip-val") || "";
      if (!heading && !val) return;
      tip.innerHTML =
        (heading ? '<div style="font-size:11px;font-weight:600;color:var(--fg);margin-bottom:2px;">' + esc(heading) + '</div>' : '') +
        '<div class="mono" style="font-size:11px;color:var(--fg-muted);word-break:break-all;max-width:300px;">' + esc(val) + '</div>';
      tip.classList.add("show");
      const r = el.getBoundingClientRect();
      const pad = 12;
      const w = tip.offsetWidth || 200;
      const h = tip.offsetHeight || 44;
      const left = Math.max(pad, Math.min(window.innerWidth - w - pad, r.left + r.width / 2 - w / 2));
      const top = r.top - h - 8 >= pad ? (r.top - h - 8) : (r.bottom + 8);
      tip.style.left = left + "px";
      tip.style.top = top + "px";
    }
    document.addEventListener("pointerover", (ev) => {
      const el = ev.target && ev.target.closest ? ev.target.closest("[data-tip-val]") : null;
      if (!el || el === activeChipTipEl) return;
      activeChipTipEl = el;
      showChipTipForEl(el);
    });
    document.addEventListener("pointerout", (ev) => {
      if (!activeChipTipEl) return;
      const rel = ev.relatedTarget;
      if (rel && activeChipTipEl.contains(rel)) return;
      const next = rel && rel.closest ? rel.closest("[data-tip-val]") : null;
      if (next) {
        activeChipTipEl = next;
        showChipTipForEl(next);
      } else {
        activeChipTipEl = null;
        hideOvTip();
      }
    });
    window.addEventListener("scroll", () => {
      if (activeChipTipEl) { activeChipTipEl = null; hideOvTip(); }
    }, { capture: true, passive: true });

    function ovDonut(rows) {
      const total = rows.reduce((a, r) => a + r.totalTokens, 0);
      if (!rows.length || total <= 0) return ovEmpty(tr("该时间段内暂无调用", "No requests in this range"));
      const S = 156, CX = 78, CY = 78, R = 57, C = 2 * Math.PI * R;
      const gap = rows.length > 1 ? 2.2 : 0;
      let off = 0;
      const arcs = rows.map((r, i) => {
        const fullLen = (r.totalTokens / total) * C;
        const drawLen = Math.max(1.5, fullLen - gap);
        const color = OV_COLORS[i % OV_COLORS.length];
        const el = '<circle class="ov-donut-arc" data-idx="' + i + '" cx="' + CX + '" cy="' + CY + '" r="' + R + '" fill="none" stroke="' + color + '" stroke-width="20" stroke-dasharray="' + drawLen.toFixed(2) + ' ' + (C - drawLen).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 ' + CX + ' ' + CY + ')"/>';
        off += fullLen;
        return el;
      }).join("");
      const legend = rows.map((r, i) => {
        const pct = (r.totalTokens / total * 100).toFixed(1) + "%";
        const color = OV_COLORS[i % OV_COLORS.length];
        return '<div class="ov-dl-row" data-idx="' + i + '">' +
          '<span class="ov-sw" style="background:' + color + '"></span>' +
          '<span class="ov-dl-nm mono" title="' + esc(r.name) + '">' + esc(r.name) + '</span>' +
          '<span class="ov-dl-req">' + fmt(r.requests) + tr(" 次", " reqs") + '</span>' +
          '<span class="ov-dl-tok mono">' + fmtTok(r.totalTokens) + ' · ' + pct + '</span>' +
          '</div>';
      }).join("");
      return '<div class="ov-donut-wrap">' +
        '<svg width="' + S + '" height="' + S + '" viewBox="0 0 ' + S + ' ' + S + '">' +
        '<circle cx="' + CX + '" cy="' + CY + '" r="' + R + '" fill="none" stroke="var(--subtle)" stroke-width="20"/>' +
        arcs +
        '<text id="ovDonutVal" x="' + CX + '" y="' + (CY - 2) + '" text-anchor="middle" font-size="16" font-weight="600" fill="var(--fg)">' + esc(fmtTok(total)) + '</text>' +
        '<text id="ovDonutSub" x="' + CX + '" y="' + (CY + 16) + '" text-anchor="middle" font-size="10.5" fill="var(--fg-muted)">' + esc(tr("总 Tokens", "total tokens")) + '</text>' +
        '</svg>' +
        '<div class="ov-donut-legend">' + legend + '</div></div>';
    }

    function bindOvDonutHover(rows) {
      const box = $("ovDonut");
      if (!box || !rows.length) return;
      const total = rows.reduce((a, r) => a + r.totalTokens, 0);
      if (total <= 0) return;
      const arcs = Array.from(box.querySelectorAll(".ov-donut-arc"));
      const items = Array.from(box.querySelectorAll(".ov-dl-row"));
      const valEl = $("ovDonutVal"), subEl = $("ovDonutSub");
      const activate = (idx, ev) => {
        arcs.forEach((a, i) => {
          a.style.opacity = i === idx ? "1" : "0.28";
          a.setAttribute("stroke-width", i === idx ? "24" : "20");
        });
        items.forEach((it, i) => {
          it.classList.toggle("is-hot", i === idx);
          it.style.opacity = i === idx ? "1" : "0.55";
        });
        const r = rows[idx];
        const pct = (r.totalTokens / total * 100).toFixed(1) + "%";
        if (valEl) valEl.textContent = fmtTok(r.totalTokens);
        if (subEl) subEl.textContent = pct;
        if (ev) {
          const color = OV_COLORS[idx % OV_COLORS.length];
          showOvTip(ev,
            '<div class="ov-tip-hdr mono"><span class="ov-sw" style="display:inline-block;background:' + color + ';margin-right:6px;"></span>' + esc(r.name) + '</div>' +
            '<div class="ov-tip-row"><span class="ov-tip-k">Tokens</span><span>' + fmt(r.totalTokens) + ' (' + pct + ')</span></div>' +
            '<div class="ov-tip-row"><span class="ov-tip-k">' + tr("请求数", "Requests") + '</span><span>' + fmt(r.requests) + '</span></div>'
          );
        }
      };
      const reset = () => {
        arcs.forEach((a) => { a.style.opacity = "1"; a.setAttribute("stroke-width", "20"); });
        items.forEach((it) => { it.classList.remove("is-hot"); it.style.opacity = "1"; });
        if (valEl) valEl.textContent = fmtTok(total);
        if (subEl) subEl.textContent = tr("总 Tokens", "total tokens");
        hideOvTip();
      };
      arcs.concat(items).forEach((el) => {
        const idx = Number(el.getAttribute("data-idx"));
        el.addEventListener("mouseenter", (ev) => activate(idx, ev));
        el.addEventListener("mousemove", (ev) => activate(idx, ev));
        el.addEventListener("mouseleave", reset);
      });
    }

    function ovTrendLabel(t, hours) {
      const d = new Date(t), p = (n) => String(n).padStart(2, "0");
      if (hours === 1) return p(d.getHours()) + ":00";
      if (hours === 6) return p(d.getMonth() + 1) + "/" + p(d.getDate()) + " " + p(d.getHours()) + "h";
      return p(d.getMonth() + 1) + "/" + p(d.getDate());
    }

    function ovTrend(points, hours) {
      const sum = points.reduce((a, q) => a + q.inputTokens + q.cacheReadTokens + q.outputTokens, 0);
      if (!points.length || sum <= 0) return ovEmpty(tr("该时间段内暂无调用", "No requests in this range"));
      const W = 600, H = 200, L = 66, B = 24, T = 10, Rm = 24;
      const series = [
        { k: "inputTokens", c: "#3b82f6", n: tr("输入", "Input") },
        { k: "cacheReadTokens", c: "#10b981", n: tr("缓存读取", "Cache Read") },
        { k: "outputTokens", c: "#f59e0b", n: tr("输出", "Output") }
      ];
      const max = Math.max(1, ...points.map((q) => Math.max(q.inputTokens, q.cacheReadTokens, q.outputTokens)));
      const x = (i) => L + (points.length === 1 ? (W - L - Rm) / 2 : (i / (points.length - 1)) * (W - L - Rm));
      const y = (v) => T + (1 - v / max) * (H - T - B);
      let grid = "";
      for (let g = 0; g <= 3; g++) {
        const v = (max * g) / 3, yy = y(v);
        grid += '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="var(--border)" stroke-width="1"' + (g > 0 ? ' stroke-dasharray="3 3"' : '') + '/>' +
          '<text x="' + (L - 8) + '" y="' + (yy + 3.5).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="var(--fg-muted)">' + esc(fmtTok(Math.round(v))) + '</text>';
      }
      const step = Math.max(1, Math.ceil(points.length / 6));
      let xl = "";
      points.forEach((q, i) => {
        if (i % step === 0 || i === points.length - 1) {
          if (i !== points.length - 1 && points.length - 1 - i < step * 0.45) return;
          xl += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="10.5" fill="var(--fg-muted)">' + esc(ovTrendLabel(q.t, hours)) + '</text>';
        }
      });
      const baseY = y(0).toFixed(1);
      const lines = series.map((sr, si) => {
        const coords = points.map((q, i) => [x(i).toFixed(1), y(q[sr.k]).toFixed(1)]);
        const pts = coords.map((c) => c[0] + "," + c[1]).join(" ");
        const area = si < 2
          ? '<polygon points="' + coords[0][0] + ',' + baseY + ' ' + pts + ' ' + coords[coords.length - 1][0] + ',' + baseY + '" fill="' + sr.c + '" fill-opacity="0.07"/>'
          : '';
        return area + '<polyline points="' + pts + '" fill="none" stroke="' + sr.c + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
      }).join("");
      const hoverLayer = '<line id="ovTrendGuide" x1="0" x2="0" y1="' + T + '" y2="' + baseY + '" stroke="var(--fg-muted)" stroke-width="1" stroke-dasharray="3 3" style="display:none"/>' +
        series.map((sr, si) => '<circle id="ovTrendDot' + si + '" cx="0" cy="0" r="4" fill="' + sr.c + '" stroke="var(--panel)" stroke-width="1.5" style="display:none"/>').join("") +
        '<rect id="ovTrendHit" x="' + L + '" y="' + T + '" width="' + (W - L - Rm) + '" height="' + (H - T - B) + '" fill="transparent" style="cursor:crosshair"/>';
      $("ovTrendLegend").innerHTML = series.map((sr) => '<span><span class="ov-sw" style="display:inline-block;background:' + sr.c + ';margin-right:4px;"></span>' + sr.n + '</span>').join("");
      return '<svg viewBox="0 0 ' + W + ' ' + H + '">' + grid + xl + lines + hoverLayer + '</svg>';
    }

    function bindOvTrendHover(points, hours) {
      const hit = $("ovTrendHit");
      const svg = hit && hit.ownerSVGElement;
      if (!hit || !svg || !points.length) return;
      const W = 600, H = 200, L = 66, B = 24, T = 10, Rm = 24;
      const max = Math.max(1, ...points.map((q) => Math.max(q.inputTokens, q.cacheReadTokens, q.outputTokens)));
      const xAt = (i) => L + (points.length === 1 ? (W - L - Rm) / 2 : (i / (points.length - 1)) * (W - L - Rm));
      const yAt = (v) => T + (1 - v / max) * (H - T - B);
      const series = [
        { k: "inputTokens", c: "#3b82f6", n: tr("输入", "Input") },
        { k: "cacheReadTokens", c: "#10b981", n: tr("缓存读取", "Cache Read") },
        { k: "outputTokens", c: "#f59e0b", n: tr("输出", "Output") }
      ];
      const guide = $("ovTrendGuide");
      const dots = series.map((_, i) => $("ovTrendDot" + i));
      const onMove = (ev) => {
        const rect = svg.getBoundingClientRect();
        if (!rect.width) return;
        const svgX = ((ev.clientX - rect.left) / rect.width) * W;
        const ratio = Math.max(0, Math.min(1, (svgX - L) / (W - L - Rm)));
        const idx = points.length === 1 ? 0 : Math.round(ratio * (points.length - 1));
        const q = points[idx];
        const px = xAt(idx).toFixed(1);
        if (guide) { guide.setAttribute("x1", px); guide.setAttribute("x2", px); guide.style.display = ""; }
        dots.forEach((d, si) => {
          if (!d) return;
          d.setAttribute("cx", px);
          d.setAttribute("cy", yAt(q[series[si].k]).toFixed(1));
          d.style.display = "";
        });
        showOvTip(ev,
          '<div class="ov-tip-hdr mono">' + esc(ovTrendLabel(q.t, hours)) + '</div>' +
          series.map((sr) =>
            '<div class="ov-tip-row"><span class="ov-tip-k"><span class="ov-sw" style="background:' + sr.c + '"></span>' + sr.n + '</span><span>' + fmtTok(q[sr.k]) + '</span></div>'
          ).join("")
        );
      };
      const onLeave = () => {
        if (guide) guide.style.display = "none";
        dots.forEach((d) => { if (d) d.style.display = "none"; });
        hideOvTip();
      };
      hit.addEventListener("mouseenter", onMove);
      hit.addEventListener("mousemove", onMove);
      hit.addEventListener("mouseleave", onLeave);
    }


    let ovRecentCache = [];
    function fillOvFilter(id, label, values) {
      const sel = $(id), cur = sel.value;
      sel.innerHTML = '<option value="">' + esc(label) + '</option>' +
        values.map((v) => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join("");
      sel.value = values.includes(cur) ? cur : "";
      syncSelectUi(sel);
    }
    window.renderOvRecent = () => {
      const ip = $("ovFilterIp").value, key = $("ovFilterKey").value, cl = $("ovFilterClient").value;
      const matched = ovRecentCache.filter((r) => (!ip || r.ip === ip) && (!key || r.key === key) && (!cl || (r.client || "unknown") === cl));
      const shown = matched.slice(0, 10);
      if ($("ovRecentSub")) {
        $("ovRecentSub").textContent = matched.length > 10
          ? tr("仅元数据，当前展示前 10 条（共 " + matched.length + " 条）", "Metadata only · showing latest 10 of " + matched.length)
          : tr("仅元数据，默认展示最近 10 条（不保存任何对话内容）", "Metadata only · latest 10 requests (no conversation text stored)");
      }
      $("ovRecentBody").innerHTML = ovRecent(shown, ovRecentCache.length > 0);
    };

    function ovRecent(rows, hasAny) {
      if (!rows.length) return '<tr><td colspan="8" style="text-align:center;color:var(--fg-muted);padding:24px;">' + (hasAny ? tr("当前筛选条件下无请求", "No matching requests") : tr("暂无请求记录", "No request records yet")) + '</td></tr>';
      return rows.map((r) => {
        const d = new Date(r.at), p = (n) => String(n).padStart(2, "0");
        const when = p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
        const st = r.ok
          ? '<span class="status-line"><span class="dot dot-ok"></span>' + r.status + '</span>'
          : '<span class="status-line" style="color:var(--err);"><span class="dot dot-err"></span>' + r.status + '</span>';
        const routedBadgeHtml = (rm) => {
          if (!rm) return "";
          const clean = String(rm).replace(/^us\\.anthropic\\./, "");
          const low = clean.toLowerCase();
          const cls = low.includes("opus") ? "routed-opus" : low.includes("sonnet") ? "routed-sonnet" : low.includes("haiku") ? "routed-haiku" : "routed-other";
          return '<span class="routed-pill ' + cls + '">→ ' + esc(clean) + '</span>';
        };
        const routedHtml = routedBadgeHtml(r.routedModel);
        const protoSub = (r.protocol ? esc(r.protocol) : '') + (r.stream ? ' · SSE' : ' · JSON');
        const modeBadge = renderModePillHtml(r.execMode);
        const acctMeta = [modeBadge, r.usedProxy ? '<span>' + esc(tr("代理", "Proxy")) + '</span>' : ''].filter(Boolean).join('<span class="meta-dot">·</span>');
        return '<tr><td class="mono" style="white-space:nowrap;">' + when + '</td>' +
          '<td>' + st + '</td>' +
          '<td><div class="mono" style="font-weight:500;">' + esc(r.model) + routedHtml + '</div><div style="font-size:11px;color:var(--fg-muted);">' + protoSub + '</div></td>' +
          '<td><div class="cell-stack"><div class="acct-cell-name" title="' + esc(r.account || "—") + '">' + esc(r.account || "—") + '</div>' + (acctMeta ? '<div class="cell-meta-line">' + acctMeta + '</div>' : '') + '</div></td>' +
          '<td>' + esc(r.key) + '</td>' +
          '<td title="' + esc(r.ua || "") + '"><div>' + esc(r.client || "unknown") + '</div><div class="mono" style="font-size:11px;color:var(--fg-muted);">' + esc(r.ip) + '</div></td>' +
          renderLatencyCellHtml(r.ttftMs, r.durationMs) +
          renderTokenCellHtml(r.inputTokens, r.cacheReadTokens, r.cacheWriteTokens, r.outputTokens) + '</tr>';
      }).join("");
    }

    function renderOvDist(o) {
      const data = o || lastOverviewData || {};
      const rows = ovDistMode === "routed"
        ? (data.byRoutedModel || [])
        : ovDistMode === "account"
          ? (data.byAccount || [])
          : ovDistMode === "key"
            ? (data.byKey || [])
            : (data.byModel || []);
      if ($("ovDistTitle")) {
        $("ovDistTitle").textContent = ovDistMode === "routed"
          ? tr("实际路由模型分布（按 Token）", "Routed Model Share (Tokens)")
          : ovDistMode === "account"
            ? tr("账号分布（按 Token）", "Account Share (Tokens)")
            : ovDistMode === "key"
              ? tr("子密钥分布（按 Token）", "Sub-Key Share (Tokens)")
              : tr("模型分布（按 Token）", "Model Share (Tokens)");
      }
      if (ovDistMode === "routed" && !rows.length) {
        $("ovDonut").innerHTML = '<div style="font-size:12px;color:var(--fg-muted);padding:32px 12px;text-align:center;">' + esc(tr("暂无实际路由模型记录（新请求完成后将自动统计各底层模型占比）", "No routed model stats yet (populated on new requests)")) + '</div>';
        return;
      }
      $("ovDonut").innerHTML = ovDonut(rows);
      bindOvDonutHover(rows);
    }
    window.setOvDist = (mode) => {
      ovDistMode = mode || "model";
      document.querySelectorAll("#ovDistSeg button").forEach((b) => b.classList.toggle("active", b.dataset.arg === ovDistMode));
      renderOvDist(lastOverviewData);
    };

    function renderWarmPoolCard(runtime, pool) {
      if (!$("ovWarmPoolVal")) return;
      const rt = runtime || {};
      const standby = Number(rt.standbyWs || 0);
      const warmIdle = Number(rt.warmIdleSessions || 0);
      const warmTracked = Number(rt.warmIncrementalSessions || 0);
      const oauthEnabled = Array.isArray(pool)
        ? pool.filter((s) => s.enabled && s.authType === "oauth").length
        : 0;
      const tag = $("ovStandbyTag");
      if (tag) {
        tag.textContent = oauthEnabled > 0
          ? tr("待命 ", "Ready ") + standby + "/" + oauthEnabled
          : tr("待命 ", "Ready ") + standby;
        tag.style.color = standby > 0 ? "var(--ok)" : "var(--fg-muted)";
      }
      $("ovWarmPoolVal").textContent = standby + " / " + warmIdle;
      $("ovWarmPoolSub").textContent =
        tr("待命连接 ", "Standby ") + standby +
        tr(" · 复用会话 ", " · Warm ") + warmIdle +
        (warmTracked > warmIdle ? tr("（追踪 ", " (Tracked ") + warmTracked + tr("）", ")") : "");
    }

    function calcPoolQuotaSummary(pool) {
      const target = (pool || []).filter((s) => s.enabled);
      const list = target.length ? target : (pool || []);
      let usedMins = 0, limitMins = 0, weightedCount = 0;
      let pctSum = 0, pctCount = 0;
      const parseHm = (str) => {
        const clean = String(str || "").toLowerCase().replace("monthly", "").trim();
        let mins = 0, found = false;
        const hIdx = clean.indexOf("h");
        if (hIdx > 0) {
          const hVal = parseInt(clean.slice(0, hIdx).trim(), 10);
          if (!Number.isNaN(hVal)) { mins += hVal * 60; found = true; }
        }
        const rest = hIdx >= 0 ? clean.slice(hIdx + 1) : clean;
        const mIdx = rest.indexOf("m");
        if (mIdx > 0) {
          const mVal = parseInt(rest.slice(0, mIdx).trim(), 10);
          if (!Number.isNaN(mVal)) { mins += mVal; found = true; }
        }
        return found ? mins : null;
      };
      for (const s of list) {
        const q = s.quota;
        if (!q) continue;
        const msg = String(q.apiDisplayMessage || "");
        const parts = msg.split("/");
        if (parts.length === 2) {
          const uMin = parseHm(parts[0]);
          const lMin = parseHm(parts[1]);
          if (uMin !== null && lMin !== null && lMin > 0) {
            usedMins += uMin;
            limitMins += lMin;
            weightedCount += 1;
          }
        }
        const pct = q.premiumApiPool && typeof q.premiumApiPool.usedPercent === "number"
          ? q.premiumApiPool.usedPercent
          : (q.overallIncludedPlan && typeof q.overallIncludedPlan.usedPercent === "number" ? q.overallIncludedPlan.usedPercent : null);
        if (pct !== null && Number.isFinite(pct)) {
          pctSum += pct;
          pctCount += 1;
        }
      }
      if (weightedCount > 0 && limitMins > 0) {
        return { pct: (usedMins / limitMins) * 100, count: weightedCount, total: list.length, usedMins, limitMins };
      }
      if (pctCount > 0) {
        return { pct: pctSum / pctCount, count: pctCount, total: list.length, usedMins: null, limitMins: null };
      }
      return { pct: null, count: 0, total: list.length, usedMins: null, limitMins: null };
    }

    function updateTopbarRealtime(pool) {
      if (!Array.isArray(pool)) return;
      const totalRpm = pool.reduce((a, s) => a + (s.rpm || 0), 0);
      const totalInflight = pool.reduce((a, s) => a + (s.activeInflight || 0), 0);
      const enabledPool = pool.filter((s) => s.enabled);
      const totalMax = enabledPool.reduce((a, s) => a + (s.maxInflight || 4), 0);
      if ($("tbTotalRpm")) {
        $("tbTotalRpm").textContent = fmt(totalRpm);
        $("tbTotalRpm").style.color = totalRpm > 0 ? "var(--ok, #16a34a)" : "var(--fg)";
      }
      if ($("tbTotalInflight")) {
        $("tbTotalInflight").textContent = fmt(totalInflight);
        $("tbTotalInflight").style.color = totalInflight > 0 ? "var(--accent, #2563eb)" : "var(--fg)";
      }
      if ($("tbMaxInflight")) $("tbMaxInflight").textContent = totalMax > 0 ? (" / " + fmt(totalMax)) : "";
      if ($("tbInflightLbl")) $("tbInflightLbl").textContent = tr("并发", "In-flight");
      const qs = calcPoolQuotaSummary(pool);
      if ($("tbQuotaLbl")) $("tbQuotaLbl").textContent = tr("总额度", "Quota");
      if ($("tbTotalQuota")) {
        if (qs.pct === null) {
          $("tbTotalQuota").textContent = "—";
          $("tbTotalQuota").style.color = "var(--fg-muted)";
        } else {
          $("tbTotalQuota").textContent = qs.pct.toFixed(1) + "%";
          $("tbTotalQuota").style.color = qs.pct >= 85 ? "var(--err, #dc2626)" : (qs.pct >= 60 ? "var(--warn, #d97706)" : "var(--ok, #16a34a)");
        }
      }
      if ($("tbQuotaWrap") && qs.pct !== null) {
        const detail = qs.usedMins !== null ? (" (" + fmtHmDur(qs.usedMins) + " / " + fmtHmDur(qs.limitMins) + ")") : "";
        $("tbQuotaWrap").title = tr("全号池月度总额度消耗: ", "Pool monthly quota used: ") + qs.pct.toFixed(1) + "%" + detail + " · " + qs.count + "/" + qs.total;
      }
    }

    function renderOverview(o) {
      lastOverviewData = o;
      if (o.keyPool) updateTopbarRealtime(o.keyPool);
      const t = o.totals || {};
      $("ovReq").textContent = fmt(t.requests);
      $("ovErrTag").textContent = tr("错误 ", "Errors ") + fmt(t.errors);
      $("ovReqSub").textContent = t.requests ? (tr("成功率 ", "Success Rate ") + ((1 - t.errors / t.requests) * 100).toFixed(1) + "%") : tr("成功率 —", "Success Rate —");
      $("ovTok").innerHTML = tokSpan(t.totalTokens);
      $("ovTokSub").textContent = tr("入 ", "In ") + fmtTok(t.inputTokens) + tr(" · 缓 ", " · Cache ") + fmtTok(t.cacheReadTokens) + tr(" · 出 ", " · Out ") + fmtTok(t.outputTokens);
      $("ovCache").textContent = (t.cacheHitRatePercent || 0) + "%";
      if (o.runtime) renderWarmPoolCard(o.runtime, o.keyPool);
      renderOvDist(o);
      $("ovTrend").innerHTML = ovTrend(o.trend || [], o.bucketHours || 1);
      bindOvTrendHover(o.trend || [], o.bucketHours || 1);
      ovRecentCache = o.recent || [];
      fillOvFilter("ovFilterIp", tr("全部 IP", "All IPs"), [...new Set(ovRecentCache.map((r) => r.ip))]);
      fillOvFilter("ovFilterClient", tr("全部客户端", "All Clients"), [...new Set(ovRecentCache.map((r) => r.client || "unknown"))]);
      fillOvFilter("ovFilterKey", tr("全部子密钥", "All Sub-Keys"), [...new Set(ovRecentCache.map((r) => r.key))]);
      window.renderOvRecent();
    }

    async function loadOverview() {
      try {
        const o = await api("/v1/admin/overview?range=" + ovRange);
        renderOverview(o);
      } catch (e) {
        if ($("appShell").style.display !== "none") notify(e.message, true);
      }
    }

    window.setOvRange = (r) => {
      ovRange = r;
      lsSet("aq_ov_range", r);
      document.querySelectorAll("#ovRangeSeg button").forEach((b) => b.classList.toggle("active", b.getAttribute("data-arg") === r));
      void loadOverview();
    };

    const shortPlan = (raw) => {
      const s = String(raw || "").toUpperCase();
      if (!s || s === "—") return "";
      if (s === "QUICK_LITE_FREE_TRIAL") return "FREE TRIAL";
      if (s.startsWith("QUICK_")) return s.replace(/^QUICK_/, "").replace(/_/g, " ");
      return s;
    };
    const renderAuthTag = (s) => {
      const t = s.authType || (String(s.maskedKey || "").startsWith("oauth:") ? "oauth" : String(s.maskedKey || "").startsWith("web:") ? "cookie" : "outpost");
      if (t === "oauth") return '<span class="tag" style="background:var(--subtle);color:var(--fg);border-color:var(--border-strong);">' + esc(tr("OAuth 90天", "OAuth 90d")) + '</span>';
      if (t === "cookie") return '<span class="tag tag-warn">Cookie</span>';
      return '<span class="tag">' + esc(tr("本机桌面", "Desktop")) + '</span>';
    };
    const cleanMonthlyText = (raw) => String(raw || "").replace(/^Monthly\\s+/i, "");
    const fmtHmDur = (mins) => {
      const m = Math.max(1, Math.round(mins));
      const h = Math.floor(m / 60);
      const rem = m % 60;
      if (h > 0 && rem > 0) return h + "h " + rem + "m";
      if (h > 0) return h + "h";
      return rem + "m";
    };
    const fmtClockHm = (isoOrMs) => {
      const d = new Date(isoOrMs);
      if (Number.isNaN(d.getTime())) return "";
      return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    };
    const formatShortDisableReason = (reason, kind, autoRecoverAt, authCat) => {
      const r = String(reason || "");
      const recMs = autoRecoverAt ? Date.parse(autoRecoverAt) : NaN;
      const isShortRecover = Number.isFinite(recMs) && recMs > Date.now() && (recMs - Date.now()) <= 24 * 3600 * 1000;
      const recClock = isShortRecover ? fmtClockHm(recMs) : "";
      if (authCat === "account_suspended" || /sso-oauth:CreateToken|account\\s+(?:is\\s+)?(?:suspended|on\\s+hold)/i.test(r)) {
        return tr("账户已风控冻结 (403) · 不可救活", "Account on Hold (403) · Delete");
      }
      if (authCat === "token_revoked" || /invalid_grant|invalid refresh token/i.test(r)) {
        return tr("授权令牌失效 (invalid_grant) · 可重登", "Token revoked · Re-authorize");
      }
      if (/Monthly 10h pool/i.test(r)) return tr("月度 10h 额度已满 · 等周期重置", "Monthly 10h pool exhausted");
      if (/Session burst pool/i.test(r)) return recClock ? tr("短时已满 · " + recClock + " 自动恢复", "5h full · auto " + recClock) : tr("短时窗口已满 · 待恢复", "5h burst exhausted · waiting");
      if (/usage limit|quota[_ ]exhausted/i.test(r) || kind === "quota") return recClock ? tr("限额熔断 · " + recClock + " 自动恢复", "Limit tripped · auto " + recClock) : tr("触发限额熔断 · 待恢复", "Usage limit tripped · waiting");
      if (kind === "auth" || /auth/i.test(r)) return tr("认证失效 · 请重新授权", "Auth expired · re-authorize");
      return r.length > 30 ? (r.slice(0, 30) + "…") : r;
    };
    const buildAccountInfoHtml = (s, includeAdded) => {
      const q = s.quota || {};
      const idt = s.identity || {};
      const hasQuota = Boolean(q.premiumApiPool && q.premiumApiPool.usedPercent != null);
      const realEmail = idt.userEmail && idt.userEmail.includes("@") ? idt.userEmail : "";
      const title = s.label || realEmail || idt.userEmail || ("Account #" + (s.slotId || "").slice(0, 4));
      const authType = s.authType || (String(s.maskedKey || "").startsWith("oauth:") ? "oauth" : String(s.maskedKey || "").startsWith("web:") ? "cookie" : "outpost");
      const regionStr = String(s.region || idt.region || "").trim();
      const authBadgeLabel = authType === "oauth"
        ? "OAuth"
        : authType === "cookie"
          ? "Cookie"
          : tr("桌面", "Desktop");
      const authBadgeCls = authType === "oauth"
        ? "cred-type-oauth"
        : authType === "cookie"
          ? "cred-type-cookie"
          : "cred-type-desktop";
      const authBadgeTitle = [
        authType === "oauth"
          ? tr("网页 OAuth 授权（90天自动续期）", "OAuth 90-day auto-refresh credential")
          : authType === "cookie"
            ? tr("Web Cookie 会话凭证", "Web Cookie session credential")
            : tr("本机桌面端凭证", "Local Desktop credential"),
        regionStr ? (tr("区域: ", "Region: ") + regionStr) : ""
      ].filter(Boolean).join(" · ");
      const authBadgeHtml = '<span class="cred-type-badge ' + authBadgeCls + '" data-tip-title="' + esc(tr("凭证类型", "Credential Type")) + '" data-tip-val="' + esc(authBadgeTitle) + '">' + esc(authBadgeLabel) + '</span>';

      const textMetaItems = [];
      if (realEmail && realEmail !== title) textMetaItems.push(esc(realEmail));
      if (idt.displayName) textMetaItems.push(esc(idt.displayName));
      if (includeAdded && s.addedAt) textMetaItems.push(esc(fmtRelTime(s.addedAt)));
      if (!hasQuota && !realEmail && !idt.displayName) textMetaItems.push(esc(tr("待同步", "Pending sync")));

      const addedFullTitle = [
        regionStr ? (tr("区域：", "Region: ") + regionStr) : "",
        s.addedAt ? (tr("导入时间：", "Added: ") + new Date(s.addedAt).toLocaleString()) : ""
      ].filter(Boolean).join(" · ");
      const groupChipHtml = s.group
        ? '<span class="grp-chip grp-chip-set" data-click="editGroup" data-arg="' + esc(s.slotId) + '" data-arg2="' + esc(s.group) + '" title="' + esc(tr("所属分组：" + s.group + "（点击修改或移回未分组）", "Group: " + s.group + " (click to edit or ungroup)")) + '">' + esc(s.group) + '</span>'
        : '<span class="grp-chip grp-chip-empty" data-click="editGroup" data-arg="' + esc(s.slotId) + '" data-arg2="" title="' + esc(tr("点击为该账号分配分组", "Click to assign account group")) + '">' + esc(tr("+ 分组", "+ Group")) + '</span>';

      return '<div class="acct-cell-flex">' +
          authBadgeHtml +
          '<div class="acct-cell-body">' +
            '<div class="acct-head-row">' +
              '<span class="acct-title" title="' + esc(title) + '">' + esc(title) + '</span>' +
              groupChipHtml +
            '</div>' +
            (textMetaItems.length
              ? '<div class="acct-meta acct-meta-stream" title="' + esc(addedFullTitle) + '">' + textMetaItems.join('<span class="meta-dot">·</span>') + '</div>'
              : '') +
          '</div>' +
        '</div>';
    };
    const buildPlanAndAgentHtml = (s) => {
      const q = s.quota || {};
      const planRaw = shortPlan(q.membershipType);
      const planNeat = planRaw
        ? planRaw.replace(/[_-]+/g, " ").toLowerCase().replace(/\\b\\w/g, (c) => c.toUpperCase()).replace(/\\s+Tier$/i, "")
        : "";
      const planChipCls = /pro|plus|enterprise|paid|advanced/i.test(planNeat)
        ? "plan-chip-pro"
        : /trial/i.test(planNeat)
          ? "plan-chip-trial"
          : "plan-chip-free";
      const planChipHtml = planNeat
        ? '<span class="plan-chip ' + planChipCls + '" title="' + esc(tr("账号套餐类型：", "Account Plan: ") + planNeat) + '">' + esc(planNeat) + '</span>'
        : '<span style="font-size:11px;color:var(--fg-faint);">—</span>';
      const caps = s.capabilities || null;
      const slotModesHint = caps && Array.isArray(caps.modelSlots) && caps.modelSlots.length > 0
        ? caps.modelSlots.map((m) => m.mode).join(", ")
        : "";
      const advPillHtml = caps && caps.advancedModeEnabled
        ? '<span class="pill pill-ok" title="' + esc(tr("该账号已获 AWS Quick Advanced 高阶模式授权", "Account has AWS Quick Advanced entitlement") + (slotModesHint ? (" · slots: " + slotModesHint) : "")) + '">Advanced</span>'
        : "";
      const globalAgentId = (window.__globalChatAgentId || "").trim();
      const agentChipHtml = s.chatAgentId
        ? '<span class="agent-chip agent-chip-custom" data-tip-title="' + esc(tr("自定义智能体 ID", "Custom Agent ID")) + '" data-tip-val="' + esc(s.chatAgentId) + '">' + esc(tr("自定义智能体", "Custom Agent")) + '</span>'
        : globalAgentId
          ? '<span class="agent-chip agent-chip-custom" data-tip-title="' + esc(tr("继承全局智能体 ID", "Inherited Global Agent ID")) + '" data-tip-val="' + esc(globalAgentId) + '">' + esc(tr("全局智能体", "Global Agent")) + '</span>'
          : '<span class="agent-chip agent-chip-official" data-tip-title="' + esc(tr("官方默认智能体", "Official Default Agent")) + '" data-tip-val="' + esc(tr("当前未绑定自定义智能体，可点击「同步云端智能体」或在管理菜单一键绑定", "Using official default assistant; bind a custom coding agent for better stability")) + '">' + esc(tr("官方智能体", "Official Agent")) + '</span>';
      const proxyChipHtml = s.maskedProxy
        ? '<span class="agent-chip agent-chip-proxy" data-tip-title="' + esc(tr("独立出口代理", "Dedicated Proxy")) + '" data-tip-val="' + esc(s.maskedProxy) + '">' + esc(tr("独立代理", "Proxy")) + '</span>'
        : "";
      return '<div class="cred-plan-stack">' +
          '<div class="cred-plan-row">' + planChipHtml + advPillHtml + '</div>' +
          '<div class="cred-plan-row">' + agentChipHtml + proxyChipHtml + '</div>' +
        '</div>';
    };
    const buildCompactQuotaHtml = (s, isSyncing) => {
      if (isSyncing) {
        return '<div style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--fg-muted);"><span class="inline-spin"></span><span>' + esc(tr("正在同步额度...", "Syncing quota...")) + '</span></div>';
      }
      const q = s.quota || {};
      const hasQuota = Boolean(q.premiumApiPool && q.premiumApiPool.usedPercent != null);
      if (!hasQuota) {
        if (s.lastSyncError) {
          return '<div style="font-size:11.5px;color:var(--err);font-weight:500;">' + esc(tr("同步失败", "Sync failed")) + '</div>' +
            '<div style="font-size:10.5px;color:var(--err);margin-top:2px;max-width:210px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + esc(s.lastSyncError) + '">' + esc(s.lastSyncError) + '</div>';
        }
        return '<div style="font-size:11.5px;color:var(--fg-faint);" title="' + esc(tr("点击右侧刷新单号，或点击右上角批量同步额度", "Click refresh icon or Sync Quota at top-right")) + '">' + esc(tr("未同步", "Not synced")) + '</div>';
      }
      const resetStr = q.daysRemainingInCycle != null ? (q.daysRemainingInCycle + tr("天重置", "d reset")) : "";
      const trialStr = q.trialDaysRemaining != null ? (tr("试用 ", "Trial ") + q.trialDaysRemaining + tr("天", "d")) : "";
      const rawMonthlyUsed = q.premiumApiPool && q.premiumApiPool.usedPercent != null ? Number(q.premiumApiPool.usedPercent) : null;
      const monthlyUsedNum = rawMonthlyUsed != null && Number.isFinite(rawMonthlyUsed) ? rawMonthlyUsed : null;
      const monthlyBarColor = monthlyUsedNum == null ? "var(--ok)" : monthlyUsedNum >= 90 ? "var(--err)" : monthlyUsedNum >= 75 ? "var(--warn)" : "var(--ok)";
      const monthlyDetail = [cleanMonthlyText(q.apiDisplayMessage), resetStr].filter(Boolean).join(" · ");
      const sessUsedNum = q.sessionPool && q.sessionPool.usedPercent != null ? Number(q.sessionPool.usedPercent) : null;
      const sessPct = sessUsedNum != null && Number.isFinite(sessUsedNum) ? (Math.round(sessUsedNum) + "%") : "";
      const sessBarColor = sessUsedNum == null ? "var(--ok)" : sessUsedNum >= 95 ? "var(--err)" : sessUsedNum >= 80 ? "var(--warn)" : "var(--ok)";
      const sessResumeAtMs = q.sessionPool && q.sessionPool.resumeAt ? Date.parse(q.sessionPool.resumeAt) : NaN;
      const sessRemainMin = Number.isFinite(sessResumeAtMs)
        ? Math.max(0, Math.ceil((sessResumeAtMs - Date.now()) / 60000))
        : (q.sessionPool && typeof q.sessionPool.resumeInMinutes === "number" && q.sessionPool.resumeInMinutes > 0
            ? Math.ceil(q.sessionPool.resumeInMinutes)
            : 0);
      const sessResumeClock = sessRemainMin > 0
        ? fmtClockHm(Number.isFinite(sessResumeAtMs) ? sessResumeAtMs : (Date.now() + sessRemainMin * 60000))
        : "";
      const sessResumeShort = sessRemainMin > 0
        ? (fmtHmDur(sessRemainMin) + tr("后", "") + (sessResumeClock ? (" · " + sessResumeClock) : ""))
        : "";
      const sessResumeTitle = sessRemainMin > 0
        ? [tr("预计 ", "Resumes ~") + (sessResumeClock || "") + tr(" 恢复（约 ", " (in ") + fmtHmDur(sessRemainMin) + tr(" 后）", ")"), trialStr].filter(Boolean).join(" · ")
        : trialStr;
      return '<div style="min-width:175px;max-width:215px;">' +
          '<div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11px;margin-bottom:3px;">' +
            '<span style="font-weight:600;color:' + (monthlyUsedNum != null && monthlyUsedNum >= 90 ? 'var(--err)' : 'var(--fg)') + ';white-space:nowrap;">' + esc(tr("月度 ", "Monthly ") + (monthlyUsedNum != null ? monthlyUsedNum.toFixed(1) + "%" : "—")) + '</span>' +
            (monthlyDetail ? '<span style="font-size:10px;color:var(--fg-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="' + esc(monthlyDetail) + '">' + esc(monthlyDetail) + '</span>' : '') +
          '</div>' +
          '<div style="height:4px;border-radius:999px;background:var(--track);overflow:hidden;">' +
            '<div style="height:100%;width:' + Math.max(0, Math.min(100, monthlyUsedNum || 0)) + '%;background:' + monthlyBarColor + ';border-radius:999px;"></div>' +
          '</div>' +
          (sessUsedNum != null && Number.isFinite(sessUsedNum)
            ? '<div style="margin-top:6px;">' +
                '<div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11px;margin-bottom:3px;">' +
                  '<span style="color:' + (sessUsedNum >= 80 ? sessBarColor : 'var(--fg-muted)') + ';font-weight:' + (sessUsedNum >= 80 ? '600' : '500') + ';white-space:nowrap;">' + esc(tr("短时 ", "5h Burst ") + sessPct) + '</span>' +
                  (sessResumeShort
                    ? '<span style="font-size:10px;color:' + (sessUsedNum >= 95 ? 'var(--err)' : 'var(--warn)') + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="' + esc(sessResumeTitle) + '">' + esc(sessResumeShort) + '</span>'
                    : (trialStr ? '<span style="font-size:10px;color:var(--fg-muted);white-space:nowrap;">' + esc(trialStr) + '</span>' : '')) +
                '</div>' +
                '<div style="height:4px;border-radius:999px;background:var(--track);overflow:hidden;">' +
                  '<div style="height:100%;width:' + Math.max(0, Math.min(100, sessUsedNum)) + '%;background:' + sessBarColor + ';border-radius:999px;"></div>' +
                '</div>' +
              '</div>'
            : (trialStr ? '<div style="font-size:10px;color:var(--fg-muted);margin-top:4px;">' + esc(trialStr) + '</div>' : '')) +
        '</div>' +
        (s.lastSyncError ? '<div style="font-size:10.5px;color:var(--err);margin-top:3px;max-width:210px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + esc(s.lastSyncError) + '">' + esc(tr("最近同步失败: ", "Sync failed: ") + s.lastSyncError) + '</div>' : '');
    };
    const buildQuotaCellWithRefreshHtml = (s, isSyncing) =>
      '<div class="quota-cell-wrap"><div class="quota-cell-main">' + buildCompactQuotaHtml(s, isSyncing) + '</div>' +
        '<button type="button" class="quota-refresh-btn' + (isSyncing ? ' is-spinning' : '') + '" data-click="syncOneQuota" data-arg="' + esc(s.slotId) + '"' + (isSyncing ? ' disabled' : '') + ' title="' + esc(tr("刷新该账号额度（额度恢复后将自动解除熔断）", "Refresh quota for this account only")) + '" aria-label="' + esc(tr("刷新该账号额度", "Refresh account quota")) + '">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>' +
        '</button></div>';

    function syncGroupDropdowns(preserveCkGroup) {
      const activeNames = (accountGroupsCache || [])
        .filter((g) => typeof g === "string" || g.defined !== false)
        .map((g) => (typeof g === "string" ? g : g.name))
        .filter(Boolean);
      const credSel = $("credGroupFilter");
      if (credSel) {
        const cur = credSel.value || "all";
        const validVals = new Set(["all", "__ungrouped__", ...activeNames.map((n) => "group:" + n)]);
        credSel.innerHTML =
          '<option value="all">' + esc(tr("全部分组", "All Groups")) + '</option>' +
          '<option value="__ungrouped__">' + esc(tr("未分组", "Ungrouped")) + '</option>' +
          activeNames.map((n) => '<option value="group:' + esc(n) + '">' + esc(tr("分组: ", "Group: ") + n) + '</option>').join("");
        credSel.value = validVals.has(cur) ? cur : "all";
        if (typeof syncSelectUi === "function") syncSelectUi(credSel);
      }
      const ckSel = $("ckGroupSelect");
      if (ckSel) {
        const target = preserveCkGroup !== undefined ? String(preserveCkGroup || "") : (ckSel.value || "");
        const hasMissingTarget = Boolean(target && !activeNames.includes(target));
        ckSel.innerHTML =
          '<option value="">' + esc(tr("全局凭证池（不限制分组）", "Global Pool (Unrestricted)")) + '</option>' +
          (hasMissingTarget
            ? '<option value="' + esc(target) + '">' + esc(tr("仅限分组: ", "Strict Group: ") + target + tr("（已删除）", " (Deleted)")) + '</option>'
            : "") +
          activeNames.map((n) => '<option value="' + esc(n) + '">' + esc(tr("仅限分组: ", "Strict Group: ") + n) + '</option>').join("");
        ckSel.value = target;
        if (typeof syncSelectUi === "function") syncSelectUi(ckSel);
      }
      const modalGrpSel = $("modalGroupSelect");
      if (modalGrpSel) {
        const curM = modalGrpSel.value || "";
        modalGrpSel.innerHTML =
          '<option value="">' + esc(tr("未分组（全局凭证池）", "Ungrouped (Global Pool)")) + '</option>' +
          activeNames.map((n) => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join("");
        modalGrpSel.value = activeNames.includes(curM) ? curM : "";
        if (typeof syncSelectUi === "function") syncSelectUi(modalGrpSel);
      }
    }

    function renderAll(data) {
      lastConsoleData = data;
      const pool = data.keyPool || [];
      poolSlotsCache = pool;
      if (Array.isArray(data.groups)) accountGroupsCache = data.groups;
      syncGroupDropdowns();
      updateAccountFilterDropdown(pool);

      const usage = data.gatewaySessionUsage || data;
      const settings = data.settings || {};
      window.__globalChatAgentId = settings.chatAgentId || "";
      const affinities = data.affinities || [];
      const tot = usage.totals || {};

      const enabledCount = pool.filter((s) => s.enabled).length;
      if ($("onboardBanner")) $("onboardBanner").classList.toggle("show", pool.length === 0);
      const abnormalCount = pool.filter((s) => {
        const c = classifySlotStatus(s);
        return c === "account_suspended" || c === "token_revoked" || c === "monthly_exhausted" || c === "cooldown";
      }).length;
      const inflight = pool.reduce((a, s) => a + (s.activeInflight || 0), 0);
      const totalRpm = pool.reduce((a, s) => a + (s.rpm || 0), 0);
      updateTopbarRealtime(pool);

      $("mStrategyTag").textContent = settings.lbStrategy || "quota-aware";
      $("mActiveKeys").textContent = enabledCount + " / " + pool.length;
      const qsCard = calcPoolQuotaSummary(pool);
      const qSuffix = qsCard.pct !== null ? esc(tr(" · 总额度 ", " · Quota ") + qsCard.pct.toFixed(1) + "%") : "";
      $("mInflightSub").innerHTML = esc("RPM " + totalRpm + tr(" · 并发 ", " · In-flight ") + inflight + tr(" · 异常熔断 ", " · Tripped ")) +
        (abnormalCount > 0
          ? '<button type="button" class="metric-link" data-click="jumpToAbnormalCreds" title="' + esc(tr("点击筛选查看所有异常/冻结/耗尽账号", "Click to view all abnormal/suspended/exhausted accounts")) + '">' + abnormalCount + '</button>'
          : '0') + qSuffix;
      if (data.runtime) renderWarmPoolCard(data.runtime, pool);

      const onlinePool = pool.filter((s) => s.enabled).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
      const ovLimit = 3;
      const sortedOvPool = onlinePool.slice(0, ovLimit);
      $("overviewAccountsBody").innerHTML = sortedOvPool.length ? (sortedOvPool.map((s) => {
        const isSyncing = busySyncIds.has(s.slotId);
        const rowCls = ['clickable-row', isSyncing ? 'row-busy' : ''].filter(Boolean).join(' ');
        return '<tr class="' + rowCls + '" data-click="jumpToAccountLogs" data-arg="' + esc(s.slotId) + '" title="' + esc(tr("点击筛选查看该账号的请求日志", "Click to filter request logs for this account")) + '">' +
          '<td style="min-width:130px;">' +
            '<div>' + renderStatusDot(s) + '</div>' +
            (s.autoDisabledReason ? '<div style="font-size:10.5px;color:' + (s.autoDisabledKind === 'quota' ? 'var(--warn)' : 'var(--err)') + ';margin-top:3px;max-width:165px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="' + esc(s.autoDisabledReason) + '">' + esc(formatShortDisableReason(s.autoDisabledReason, s.autoDisabledKind, s.autoRecoverAt, s.authFailureCategory)) + '</div>' : '') +
          '</td>' +
          '<td title="' + esc(tr("凭证指纹: ", "Key: ") + s.maskedKey) + '">' + buildAccountInfoHtml(s, false) + '</td>' +
          '<td>' + buildPlanAndAgentHtml(s) + '</td>' +
          '<td>' + buildQuotaCellWithRefreshHtml(s, isSyncing) + '</td>' +
          '<td class="mono" style="font-size:11.5px;">' +
            '<div>' + esc(tr('调度 ', 'Req ') + fmt(s.totalSelected) + ' · 429: ' + fmt(s.rateLimitHits) + ' · ' + tr('会话 ', 'Sess ') + (typeof s.cloudSessionCount === 'number' ? s.cloudSessionCount : '—')) + '</div>' +
            '<div class="mono" style="color:var(--fg-muted);font-size:11px;margin-top:2px;">' + esc(tr('粘滞 ', 'Sticky ') + fmt(s.stickySessions || 0) + tr(' · 并发 ', ' · Conc ') + fmt(s.activeInflight || 0) + '/' + fmt(s.maxInflight || 4) + ' · RPM ' + fmt(s.rpm || 0)) + '</div>' +
          '</td>' +
        '</tr>';
      }).join("") + (onlinePool.length > ovLimit
        ? '<tr><td colspan="5" style="text-align:center;color:var(--fg-muted);font-size:11.5px;padding:10px;">' + esc(tr("仅展示前 " + ovLimit + " 个在线账号（共 " + onlinePool.length + " 个在线），点击右上角「管理凭证 →」查看全部", "Showing top " + ovLimit + " of " + onlinePool.length + " online accounts · click Manage Credentials for all")) + '</td></tr>'
        : '')) : '<tr><td colspan="5" style="text-align:center;color:var(--fg-muted);padding:24px;">' + esc(pool.length ? tr("当前无在线凭证（可在「凭证与额度池」中查看或恢复）", "No online credentials (check Credentials)") : tr("暂无凭证", "No credentials")) + '</td></tr>';

      renderCredTable();

      if (settings.lbStrategy) { $("cfgLbStrategy").value = settings.lbStrategy; syncSelectUi($("cfgLbStrategy")); }
      $("cfgAffinityEnabled").checked = settings.sessionAffinityEnabled !== false;
      $("cfgAffinityTtl").value = settings.sessionAffinityTtlSeconds || 3600;
      $("cfgAutoDisable").checked = settings.autoDisableExhaustedKeys !== false;
      if ($("cfgIncognitoMode")) $("cfgIncognitoMode").checked = settings.incognitoMode !== false;
      if ($("cfgAutoEnsureCodingAgent")) $("cfgAutoEnsureCodingAgent").checked = settings.autoEnsureCodingAgent !== false;
      window.__defaultCustomAgentPrompt = settings.defaultCustomAgentPrompt || "";
      window.__activeCustomAgentPrompt = settings.customAgentPrompt || "";
      if ($("cfgShowRoutedModel")) {
        $("cfgShowRoutedModel").value = settings.showRoutedModelInThinking || "true";
        syncSelectUi($("cfgShowRoutedModel"));
      }
      if ($("cfgSanitizeClientSystemPrompt")) {
        const sel = $("cfgSanitizeClientSystemPrompt");
        const sVal =
          settings.sanitizeClientSystemPrompt === true
            ? "true"
            : settings.sanitizeClientSystemPrompt === false || !settings.sanitizeClientSystemPrompt
              ? "false"
              : String(settings.sanitizeClientSystemPrompt);
        const existingLegacy = sel.querySelector('option[value="true"][data-legacy="1"]');
        if (sVal === "true") {
          const legacyOpt = existingLegacy || document.createElement("option");
          legacyOpt.textContent = tr("深度柔化（旧版兼容档）", "Deep Soften (Legacy Compat)");
          if (!existingLegacy) {
            legacyOpt.value = "true";
            legacyOpt.setAttribute("data-legacy", "1");
            const wlOpt = sel.querySelector('option[value="whitelist"]');
            sel.insertBefore(legacyOpt, wlOpt || null);
          }
        } else if (existingLegacy) {
          existingLegacy.remove();
        }
        sel.value = sVal;
        syncSelectUi(sel);
      }
      if (typeof window.__syncPromptUiState === "function") {
        window.__syncPromptUiState();
      }

      $("affinityTableBody").innerHTML = affinities.length ? affinities.map((a) =>
        '<tr>' +
          '<td class="mono">' + esc(a.conversationKey) + '</td>' +
          '<td class="mono">' + esc(a.maskedKey) + ' <span style="color:var(--fg-muted);">(' + esc(a.slotId) + ')</span></td>' +
          '<td class="mono">' + fmt(a.hitCount) + '</td>' +
          '<td class="mono" style="color:var(--fg-muted);">' + new Date(a.lastHitAt).toLocaleTimeString() + '</td>' +
          '<td class="mono">' + fmt(a.expiresInSeconds) + 's</td>' +
        '</tr>'
      ).join("") : '<tr><td colspan="5" style="text-align:center;color:var(--fg-muted);padding:20px;">' + esc(tr("当前无活跃粘性绑定会话", "No active sticky bindings")) + '</td></tr>';

      $("syncTimeLabel").textContent = tr("更新于 ", "Updated ") + new Date().toLocaleTimeString();
    }

    const selectedCredIds = new Set();
    const selectedCredStatuses = new Set();
    const VALID_CRED_STATUSES = new Set(CRED_STATUS_DEFS.map((d) => d.key));
    function persistCredStatusSelection() {
      lsSet("aq_cred_statuses_v2", JSON.stringify([...selectedCredStatuses]));
    }
    (function restoreCredStatuses() {
      const raw = lsGet("aq_cred_statuses_v2");
      if (raw) {
        try {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr)) {
            arr.forEach((k) => { if (VALID_CRED_STATUSES.has(k)) selectedCredStatuses.add(k); });
          }
        } catch {}
      }
    })();

    const busySyncIds = new Set();
    const busyClearIds = new Set();
    function setCredPanelLoading() {
      const box = $("credPanelBox");
      if (!box) return;
      box.classList.toggle("is-loading", busySyncIds.size > 0 || busyClearIds.size > 0);
    }
    function fmtRelTime(ms) {
      if (!ms || !Number.isFinite(ms)) return "—";
      const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
      if (sec < 5) return tr("刚刚", "Just now");
      if (sec < 60) return sec + tr(" 秒前", "s ago");
      const min = Math.floor(sec / 60);
      if (min < 60) return min + tr(" 分钟前", "m ago");
      const hr = Math.floor(min / 60);
      if (hr < 24) return hr + tr(" 小时前", "h ago");
      const day = Math.floor(hr / 24);
      return day + tr(" 天前", "d ago");
    }
    function fmtShortDate(ms) {
      if (!ms || !Number.isFinite(ms)) return "";
      const d = new Date(ms);
      const pad = (n) => String(n).padStart(2, "0");
      return pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
    }
    function getFilteredCreds() {
      const kw = ($("credSearchInput") ? $("credSearchInput").value : "").trim().toLowerCase();
      const grp = $("credGroupFilter") ? $("credGroupFilter").value : "all";
      const legacySt = $("credStatusFilter") ? $("credStatusFilter").value : "all";
      const sortBy = $("credSortFilter") ? $("credSortFilter").value : "newest";
      const useMulti = selectedCredStatuses.size > 0;
      const list = poolSlotsCache.filter((s) => {
        if (grp === "__ungrouped__" && s.group) return false;
        if (grp && grp.startsWith("group:") && (s.group || "") !== grp.slice(6)) return false;
        if (useMulti) {
          if (!selectedCredStatuses.has(classifySlotStatus(s))) return false;
        } else if (legacySt && legacySt !== "all") {
          const cat = classifySlotStatus(s);
          if (legacySt === "healthy" && cat !== "healthy") return false;
          else if (legacySt === "disabled" && s.enabled) return false;
          else if (legacySt === "abnormal" && (cat === "healthy" || cat === "manual_disabled")) return false;
          else if (VALID_CRED_STATUSES.has(legacySt) && cat !== legacySt) return false;
        }
        if (kw) {
          const idt = s.identity || {};
          const hay = ((s.label || "") + " " + (s.group || "") + " " + (s.maskedKey || "") + " " + (s.maskedProxy || "") + " " + (s.chatAgentId || "") + " " + (idt.userEmail || "") + " " + (idt.displayName || "")).toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      });
      list.sort((a, b) => {
        if (sortBy === "oldest") return (a.addedAt || 0) - (b.addedAt || 0);
        if (sortBy === "quota") {
          const ra = a.quota && a.quota.premiumApiPool && a.quota.premiumApiPool.remainingPercent != null ? a.quota.premiumApiPool.remainingPercent : -1;
          const rb = b.quota && b.quota.premiumApiPool && b.quota.premiumApiPool.remainingPercent != null ? b.quota.premiumApiPool.remainingPercent : -1;
          if (rb !== ra) return rb - ra;
          return (b.addedAt || 0) - (a.addedAt || 0);
        }
        if (sortBy === "requests") {
          const diff = (b.totalSelected || 0) - (a.totalSelected || 0);
          if (diff !== 0) return diff;
          return (b.addedAt || 0) - (a.addedAt || 0);
        }
        return (b.addedAt || 0) - (a.addedAt || 0);
      });
      return list;
    }
    function isCredFilterActive() {
      const kw = ($("credSearchInput") ? $("credSearchInput").value : "").trim();
      const grp = $("credGroupFilter") ? $("credGroupFilter").value : "all";
      const legacySt = $("credStatusFilter") ? $("credStatusFilter").value : "all";
      return kw.length > 0 || (grp && grp !== "all") || selectedCredStatuses.size > 0 || (legacySt && legacySt !== "all");
    }
    function getCredSyncBtnText(filteredLen) {
      if (selectedCredIds.size > 0) {
        return tr("刷新所选 (" + selectedCredIds.size + ")", "Sync Selected (" + selectedCredIds.size + ")");
      }
      if (isCredFilterActive()) {
        const cnt = typeof filteredLen === "number" ? filteredLen : getFilteredCreds().length;
        return tr("刷新筛选 (" + cnt + ")", "Sync Filtered (" + cnt + ")");
      }
      const enabledCount = poolSlotsCache.filter((s) => s.enabled).length;
      return enabledCount > 0
        ? tr("刷新已启用 (" + enabledCount + ")", "Sync Enabled (" + enabledCount + ")")
        : tr("刷新已启用", "Sync Enabled");
    }

    function renderCredStatusMs() {
      const dd = $("credStatusMs");
      const lbl = $("credStatusMsLabel");
      const menu = $("credStatusMsMenu");
      if (!dd || !lbl || !menu) return;
      const counts = {};
      CRED_STATUS_DEFS.forEach((d) => { counts[d.key] = 0; });
      poolSlotsCache.forEach((s) => {
        const c = classifySlotStatus(s);
        counts[c] = (counts[c] || 0) + 1;
      });
      dd.classList.toggle("has-filter", selectedCredStatuses.size > 0);
      if (selectedCredStatuses.size === 0) {
        lbl.textContent = tr("全部状态", "All Statuses");
      } else if (selectedCredStatuses.size === 1) {
        const onlyKey = [...selectedCredStatuses][0];
        const def = CRED_STATUS_DEFS.find((d) => d.key === onlyKey);
        const name = def ? tr(def.zh, def.en) : onlyKey;
        lbl.textContent = name + " (" + (counts[onlyKey] || 0) + ")";
      } else {
        const matchedSum = [...selectedCredStatuses].reduce((a, k) => a + (counts[k] || 0), 0);
        lbl.textContent = tr("已选 " + selectedCredStatuses.size + " 项状态 (" + matchedSum + ")", selectedCredStatuses.size + " statuses (" + matchedSum + ")");
      }
      menu.innerHTML =
        '<div class="ms-head">' +
          '<button type="button" class="ms-preset" data-click="msCredStatusPreset" data-arg="all">' + esc(tr("全部", "All")) + '</button>' +
          '<button type="button" class="ms-preset" data-click="msCredStatusPreset" data-arg="issues">' + esc(tr("仅看异常/失效", "Issues Only")) + '</button>' +
          '<button type="button" class="ms-preset" data-click="msCredStatusPreset" data-arg="dead">' + esc(tr("仅看冻结", "Suspended")) + '</button>' +
        '</div>' +
        CRED_STATUS_DEFS.map((d) => {
          const checked = selectedCredStatuses.has(d.key) ? "checked" : "";
          const cnt = counts[d.key] || 0;
          return '<label class="ms-item">' +
            '<input type="checkbox" ' + checked + ' data-change="toggleCredStatusFilter" data-arg="' + esc(d.key) + '" />' +
            '<span class="dot ' + d.dot + '"></span>' +
            '<span class="ms-item-lbl">' + esc(tr(d.zh, d.en)) + '</span>' +
            '<span class="ms-count mono">' + cnt + '</span>' +
          '</label>';
        }).join("");
    }
    function closeCredStatusMs() {
      const dd = $("credStatusMs");
      const trig = $("credStatusMsTrigger");
      if (dd) dd.classList.remove("open");
      if (trig) trig.setAttribute("aria-expanded", "false");
    }
    window.toggleCredStatusFilter = (key, checked) => {
      if (!VALID_CRED_STATUSES.has(key)) return;
      if (checked) selectedCredStatuses.add(key);
      else selectedCredStatuses.delete(key);
      if ($("credStatusFilter")) $("credStatusFilter").value = "all";
      persistCredStatusSelection();
      renderCredStatusMs();
      renderCredTable();
    };
    window.msCredStatusPreset = (preset) => {
      selectedCredStatuses.clear();
      if (preset === "issues") {
        ["account_suspended", "token_revoked", "monthly_exhausted", "cooldown"].forEach((k) => selectedCredStatuses.add(k));
      } else if (preset === "dead") {
        selectedCredStatuses.add("account_suspended");
      }
      if ($("credStatusFilter")) $("credStatusFilter").value = "all";
      persistCredStatusSelection();
      renderCredStatusMs();
      renderCredTable();
    };
    if ($("credStatusMsTrigger")) {
      $("credStatusMsTrigger").addEventListener("click", (ev) => {
        ev.stopPropagation();
        const dd = $("credStatusMs");
        const menu = $("credStatusMsMenu");
        if (!dd || !menu) return;
        const willOpen = !dd.classList.contains("open");
        closeAllActDds();
        closeCSelMenu();
        closeCredSyncMenu();
        if (!willOpen) { closeCredStatusMs(); return; }
        renderCredStatusMs();
        dd.classList.add("open");
        $("credStatusMsTrigger").setAttribute("aria-expanded", "true");
        const rect = $("credStatusMsTrigger").getBoundingClientRect();
        const mw = menu.offsetWidth || 248;
        const mh = menu.offsetHeight || 240;
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - mw - 8));
        const top = rect.bottom + 4 + mh > window.innerHeight - 8 && rect.top - mh - 4 > 8
          ? rect.top - mh - 4
          : rect.bottom + 4;
        menu.style.left = Math.round(left) + "px";
        menu.style.top = Math.round(top) + "px";
      });
    }
    if ($("credStatusMsMenu")) {
      $("credStatusMsMenu").addEventListener("click", (ev) => ev.stopPropagation());
    }
    document.addEventListener("click", closeCredStatusMs);
    window.addEventListener("resize", closeCredStatusMs);

    function closeCredSyncMenu() {
      const sp = $("credSyncSplit");
      const btn = $("credSyncMoreBtn");
      if (sp) sp.classList.remove("open");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
    if ($("credSyncMoreBtn")) {
      $("credSyncMoreBtn").addEventListener("click", (ev) => {
        ev.stopPropagation();
        const sp = $("credSyncSplit");
        const menu = $("credSyncMenu");
        if (!sp || !menu) return;
        const willOpen = !sp.classList.contains("open");
        closeAllActDds();
        closeCSelMenu();
        closeCredStatusMs();
        if (!willOpen) { closeCredSyncMenu(); return; }
        const enabledCnt = poolSlotsCache.filter((s) => s.enabled).length;
        const totalCnt = poolSlotsCache.length;
        if ($("credSyncEnabledOnlyBtn")) {
          $("credSyncEnabledOnlyBtn").textContent = tr("仅刷新已启用账号 (" + enabledCnt + ")", "Sync Enabled Only (" + enabledCnt + ")");
        }
        if ($("credSyncAllIncludeDisabledBtn")) {
          $("credSyncAllIncludeDisabledBtn").textContent = tr("刷新全部账号含停用 (" + totalCnt + ")", "Sync All incl. Disabled (" + totalCnt + ")");
        }
        sp.classList.add("open");
        $("credSyncMoreBtn").setAttribute("aria-expanded", "true");
        const rect = $("credSyncMoreBtn").getBoundingClientRect();
        const mw = menu.offsetWidth || 215;
        const mh = menu.offsetHeight || 86;
        const left = Math.max(8, Math.min(rect.right - mw, window.innerWidth - mw - 8));
        const top = rect.bottom + 4 + mh > window.innerHeight - 8 && rect.top - mh - 4 > 8
          ? rect.top - mh - 4
          : rect.bottom + 4;
        menu.style.left = Math.round(left) + "px";
        menu.style.top = Math.round(top) + "px";
      });
    }
    document.addEventListener("click", closeCredSyncMenu);
    window.addEventListener("resize", closeCredSyncMenu);

    if ($("credResetFiltersBtn")) {
      $("credResetFiltersBtn").onclick = () => {
        if ($("credSearchInput")) $("credSearchInput").value = "";
        if ($("credGroupFilter")) { $("credGroupFilter").value = "all"; syncSelectUi($("credGroupFilter")); }
        if ($("credStatusFilter")) $("credStatusFilter").value = "all";
        selectedCredStatuses.clear();
        persistCredStatusSelection();
        renderCredStatusMs();
        renderCredTable();
      };
    }

    function renderCredTable() {
      closeCredRowMenu();
      const filtered = getFilteredCreds();
      const filterActive = isCredFilterActive();
      renderCredStatusMs();
      if ($("credResetFiltersBtn")) {
        $("credResetFiltersBtn").style.display = filterActive ? "inline-flex" : "none";
      }
      const validIds = new Set(poolSlotsCache.map((s) => s.slotId));
      for (const id of [...selectedCredIds]) { if (!validIds.has(id)) selectedCredIds.delete(id); }
      if ($("credSelSummary")) {
        $("credSelSummary").textContent = tr("已选 ", "") + selectedCredIds.size + tr(" 项（显示 ", " selected (") + filtered.length + "/" + poolSlotsCache.length + tr("）", ")");
      }
      if ($("credSyncQuotaBtn") && !$("credSyncQuotaBtn").disabled) {
        $("credSyncQuotaBtn").textContent = getCredSyncBtnText(filtered.length);
      }
      if ($("credBatchRecheckBtn") && !$("credBatchRecheckBtn").disabled) {
        $("credBatchRecheckBtn").textContent = selectedCredIds.size > 0
          ? tr("重测复活 (" + selectedCredIds.size + ")", "Recheck & Revive (" + selectedCredIds.size + ")")
          : (filterActive
            ? tr("重测复活筛选 (" + filtered.length + ")", "Recheck Filtered (" + filtered.length + ")")
            : tr("重测复活异常号", "Recheck & Revive"));
      }
      if ($("credClearSessionsBtn") && !$("credClearSessionsBtn").disabled) {
        $("credClearSessionsBtn").textContent = selectedCredIds.size > 0
          ? tr("清理所选会话 (" + selectedCredIds.size + ")", "Clear Sessions (" + selectedCredIds.size + ")")
          : (filterActive
            ? tr("清理筛选会话 (" + filtered.length + ")", "Clear Filtered (" + filtered.length + ")")
            : tr("清理会话", "Clear Sessions"));
      }
      if ($("credSyncAgentsBtn") && !$("credSyncAgentsBtn").disabled) {
        $("credSyncAgentsBtn").textContent = selectedCredIds.size > 0
          ? tr("同步云端智能体 (" + selectedCredIds.size + ")", "Sync Cloud Agents (" + selectedCredIds.size + ")")
          : (filterActive
            ? tr("同步筛选智能体 (" + filtered.length + ")", "Sync Filtered Agents (" + filtered.length + ")")
            : tr("同步云端智能体", "Sync Cloud Agents"));
      }
      if ($("credSelectAllCb")) {
        $("credSelectAllCb").checked = filtered.length > 0 && filtered.every((s) => selectedCredIds.has(s.slotId));
      }
      $("credTableBody").innerHTML = filtered.length ? filtered.map((s) => {
        const checked = selectedCredIds.has(s.slotId) ? "checked" : "";
        const isSyncing = busySyncIds.has(s.slotId);
        const isClearing = busyClearIds.has(s.slotId);
        const cat = classifySlotStatus(s);
        const rowCls = [!s.enabled ? 'row-disabled' : '', (isSyncing || isClearing) ? 'row-busy' : ''].filter(Boolean).join(' ');
        const quickActionBtn = cat === "account_suspended"
          ? '<button class="btn-xs btn-danger" data-click="deleteKey" data-arg="' + esc(s.slotId) + '" title="' + esc(tr('该 AWS 账户已被风控冻结，无法恢复，点击直接移除', 'AWS account suspended / on hold — click to remove')) + '">' + esc(tr('删除冻结号', 'Delete')) + '</button>'
          : cat === "token_revoked"
            ? '<button class="btn-xs btn-revoked" data-click="reauthorizeSlot" data-arg="' + esc(s.slotId) + '" title="' + esc(tr('打开网页授权弹窗并保留原备注、分组与代理重新登录救活', 'Re-authorize via OAuth while keeping label, group & proxy')) + '">' + esc(tr('重登救活', 'Re-auth')) + '</button>'
            : (s.cooldownRemainingMs > 0
              ? '<button class="btn-xs" data-click="clearKeyCd" data-arg="' + esc(s.slotId) + '">' + esc(tr('解封冷却', 'Unblock')) + '</button>'
              : '');
        const recMs = s.autoRecoverAt ? Date.parse(s.autoRecoverAt) : NaN;
        const hasShortRecoverClock = Number.isFinite(recMs) && recMs > Date.now() && (recMs - Date.now()) <= 24 * 3600 * 1000;
        const subReasonText = (cat === "cooldown" && hasShortRecoverClock)
          ? tr(fmtClockHm(recMs) + " 自动恢复", "Auto " + fmtClockHm(recMs))
          : (cat !== "account_suspended" && cat !== "token_revoked" && cat !== "monthly_exhausted" && cat !== "manual_disabled" && cat !== "healthy" && s.autoDisabledReason)
            ? formatShortDisableReason(s.autoDisabledReason, s.autoDisabledKind, s.autoRecoverAt, s.authFailureCategory)
            : "";
        const statusFullHint = s.autoDisabledReason || s.lastSyncError || "";
        return '<tr class="' + rowCls + '">' +
          '<td><input type="checkbox" ' + checked + ' data-change="toggleCredSelect" data-arg="' + esc(s.slotId) + '" aria-label="' + esc(tr("选择账号 ", "Select ") + (s.label || s.slotId)) + '" /></td>' +
          '<td><label class="switch"><input type="checkbox" ' + (s.enabled ? 'checked' : '') + ' data-change="toggleKey" data-arg="' + esc(s.slotId) + '" aria-label="' + esc(tr("启停账号 ", "Toggle ") + (s.label || s.slotId)) + '" /><span class="slider"></span></label></td>' +
          '<td title="' + esc(tr("凭证指纹: ", "Key: ") + s.maskedKey) + '">' + buildAccountInfoHtml(s, true) + '</td>' +
          '<td>' + buildPlanAndAgentHtml(s) + '</td>' +
          '<td>' + buildQuotaCellWithRefreshHtml(s, isSyncing) + '</td>' +
          '<td class="run-cell" style="font-size:11.5px;min-width:168px;max-width:215px;"' + (statusFullHint ? ' title="' + esc(statusFullHint) + '"' : '') + '>' +
            '<div>' + renderStatusDot(s) + '</div>' +
            '<div class="mono" style="font-size:11px;color:var(--fg-faint);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="' + esc(tr('调度 ', 'Req ') + fmt(s.totalSelected) + ' · 429: ' + fmt(s.rateLimitHits) + ' · ' + tr('会话 ', 'Sess ') + (typeof s.cloudSessionCount === 'number' ? s.cloudSessionCount : '—')) + '">' +
              (isClearing
                ? '<span style="display:inline-flex;align-items:center;gap:5px;"><span class="inline-spin"></span>' + esc(tr('清理会话中...', 'Clearing...')) + '</span>'
                : esc(tr('调度 ', 'Req ') + fmt(s.totalSelected) + ' · 429: ' + fmt(s.rateLimitHits) + ' · ' + tr('会话 ', 'Sess ') + (typeof s.cloudSessionCount === 'number' ? s.cloudSessionCount : '—'))) +
            '</div>' +
            '<div class="mono" style="font-size:11px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:' + ((s.activeInflight > 0 || s.rpm > 0) ? 'var(--accent, #2563eb)' : 'var(--fg-muted)') + ';" title="' + esc(tr('粘滞会话 / 实时并发 / 近60秒RPM', 'Sticky sessions / Live concurrency / 60s RPM')) + '">' +
              esc(tr('粘滞 ', 'Sticky ') + fmt(s.stickySessions || 0) + tr(' · 并发 ', ' · Conc ') + fmt(s.activeInflight || 0) + '/' + fmt(s.maxInflight || 4) + ' · RPM ' + fmt(s.rpm || 0)) +
            '</div>' +
            (subReasonText ? '<div style="font-size:10.5px;color:var(--warn);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(subReasonText) + '</div>' : '') +
          '</td>' +
          '<td class="ops-cell"><div class="ops-row">' +
            quickActionBtn +
            '<button class="btn-xs" data-click="jumpToAccountLogs" data-arg="' + esc(s.slotId) + '" title="' + esc(tr('查看该账号的实时请求日志', 'View request logs for this account')) + '">' + esc(tr('日志', 'Logs')) + '</button>' +
            '<button type="button" class="btn-xs row-menu-btn" data-click="toggleCredRowMenu" data-pass="1" data-arg="' + esc(s.slotId) + '" aria-haspopup="true" aria-expanded="false" title="' + esc(tr('修改备注、出口代理、自定义智能体等', 'Edit label, proxy, custom agent')) + '">' +
              '<span>' + esc(tr('管理', 'Manage')) + '</span>' +
              '<svg class="act-dd-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>' +
            '</button>' +
          '</div></td>' +
        '</tr>';
      }).join("") : '<tr><td colspan="7" style="text-align:center;color:var(--fg-muted);padding:28px;">' + esc(poolSlotsCache.length ? tr("当前筛选条件下无匹配凭证", "No matching credentials") : tr("暂无凭证，点击右上角「+ 添加凭证」导入第一个账号", "No credentials yet — click + Add Key to import your first account")) + '</td></tr>';
    }

    window.toggleCredSelect = (slotId, checked) => {
      if (checked) selectedCredIds.add(slotId);
      else selectedCredIds.delete(slotId);
      renderCredTable();
    };
    if ($("credSelectAllCb")) {
      $("credSelectAllCb").onchange = (ev) => {
        const checked = ev.target.checked;
        getFilteredCreds().forEach((s) => { if (checked) selectedCredIds.add(s.slotId); else selectedCredIds.delete(s.slotId); });
        renderCredTable();
      };
    }
    if ($("credSearchInput")) $("credSearchInput").oninput = renderCredTable;
    if ($("credGroupFilter")) $("credGroupFilter").onchange = renderCredTable;
    const restoreSelectPref = (sel, key) => {
      if (!sel) return;
      const saved = lsGet(key);
      if (saved && Array.from(sel.options || []).some((o) => o.value === saved)) {
        sel.value = saved;
        if (typeof syncSelectUi === "function") syncSelectUi(sel);
      }
    };
    restoreSelectPref($("credStatusFilter"), "aq_cred_status");
    restoreSelectPref($("credSortFilter"), "aq_cred_sort");
    if ($("credStatusFilter")) $("credStatusFilter").onchange = () => {
      lsSet("aq_cred_status", $("credStatusFilter").value);
      renderCredTable();
    };
    if ($("credSortFilter")) $("credSortFilter").onchange = () => {
      lsSet("aq_cred_sort", $("credSortFilter").value);
      renderCredTable();
    };
    if ($("ovManageCredsBtn")) $("ovManageCredsBtn").onclick = () => switchTab("credentials");
    window.jumpToAbnormalCreds = () => {
      selectedCredStatuses.clear();
      ["account_suspended", "token_revoked", "monthly_exhausted", "cooldown"].forEach((k) => selectedCredStatuses.add(k));
      persistCredStatusSelection();
      if ($("credStatusFilter")) $("credStatusFilter").value = "all";
      renderCredStatusMs();
      switchTab("credentials");
      renderCredTable();
    };

    if ($("credBatchImportBtn") && $("credBatchImportFile")) {
      $("credBatchImportBtn").onclick = () => $("credBatchImportFile").click();
      $("credBatchImportFile").onchange = async (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        const btn = $("credBatchImportBtn");
        btn.disabled = true;
        const origText = btn.textContent;
        btn.textContent = tr("导入中...", "Importing...");
        try {
          const text = await file.text();
          let parsed;
          try {
            parsed = JSON.parse(text);
          } catch {
            throw new Error(tr("文件不是有效的 JSON 格式。", "Invalid JSON file."));
          }
          const r = await api("/v1/admin/keys/import-json", { method: "POST", body: JSON.stringify(parsed) });
          const addN = typeof r.added === "number" ? r.added : (r.imported || 0);
          const updN = typeof r.updated === "number" ? r.updated : 0;
          const importMsg = updN > 0 && addN > 0
            ? tr("JSON 导入完成：新增 " + addN + " 条，覆盖更新 " + updN + " 条凭证并同步额度。", "JSON import: added " + addN + ", updated " + updN + " credential(s).")
            : updN > 0
              ? tr("已覆盖更新 " + updN + " 条已有凭证并同步额度。", "Updated " + updN + " existing credential(s) in place.")
              : tr("已从 JSON 文件批量导入 " + addN + " 条凭证并同步额度。", "Imported " + addN + " credential(s) from JSON.");
          notify(importMsg);
          await loadConsoleData("?force=1");
        } catch (e) {
          notify(tr("批量导入失败: ", "Batch import failed: ") + e.message, true);
        } finally {
          btn.disabled = false;
          btn.textContent = origText;
          $("credBatchImportFile").value = "";
        }
      };
    }

    if ($("credExportBtn")) {
      $("credExportBtn").onclick = async () => {
        const ids = [...selectedCredIds];
        if (!ids.length) return notify(tr("请先勾选要导出的凭证（可先按状态筛选再全选）。", "Select at least one credential to export."), true);
        const ok = await uiConfirm({
          title: tr("导出所选凭证备份", "Export Selected Credentials"),
          desc: tr("确认导出已勾选的 " + ids.length + " 条凭证为 JSON 文件吗？导出的文件包含上游认证凭据，请妥善保管、切勿外泄。", "Export " + ids.length + " selected credential(s) to a JSON file? The file contains upstream credentials—store it securely."),
          okText: tr("确认导出", "Export JSON")
        });
        if (!ok) return;
        try {
          const res = await api("/v1/admin/keys/export", { method: "POST", body: JSON.stringify({ slotIds: ids }) });
          const items = Array.isArray(res.credentials) ? res.credentials : [];
          const blob = new Blob([JSON.stringify(items, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "aws-quick2api-credentials-" + new Date().toISOString().slice(0, 10) + ".json";
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          notify(tr("已导出 " + (res.credentials ? res.credentials.length : ids.length) + " 条凭证备份（JSON）。", "Exported " + ids.length + " credential(s)."));
        } catch (e) { notify(e.message, true); }
      };
    }

    async function runCredBatch(action) {
      const ids = [...selectedCredIds];
      if (!ids.length) return notify(tr("请先勾选要批量操作的凭证。", "Select at least one credential first."), true);
      if (action === "delete") {
        const ok = await uiConfirm({
          title: tr("批量移除凭证", "Delete Selected Credentials"),
          desc: tr("确认从网关移除已勾选的 " + ids.length + " 条凭证吗？此操作不可撤销。", "Remove " + ids.length + " selected credential(s) from the pool?"),
          okText: tr("确认移除", "Delete"),
          danger: true
        });
        if (!ok) return;
      } else if (action === "disable") {
        const ok = await uiConfirm({
          title: tr("批量停用凭证", "Disable Selected Credentials"),
          desc: tr("确认批量停用已勾选的 " + ids.length + " 条凭证吗？停用后这些账号将立即停止承接新请求并关闭其停泊热会话。", "Disable " + ids.length + " selected credential(s)? They will immediately stop serving traffic and close parked warm sessions."),
          okText: tr("确认停用", "Disable"),
          danger: true
        });
        if (!ok) return;
      } else if (action === "enable") {
        const ok = await uiConfirm({
          title: tr("批量启用凭证", "Enable Selected Credentials"),
          desc: tr("确认批量启用已勾选的 " + ids.length + " 条凭证并同步其最新额度状态吗？", "Enable " + ids.length + " selected credential(s) and sync their latest quotas?"),
          okText: tr("确认启用", "Enable")
        });
        if (!ok) return;
      }
      try {
        const r = await api("/v1/admin/keys/batch", { method: "POST", body: JSON.stringify({ action, slotIds: ids }) });
        if (action === "delete") ids.forEach((id) => selectedCredIds.delete(id));
        const verb = action === "enable" ? tr("已批量启用 ", "Enabled ") : action === "disable" ? tr("已批量停用 ", "Disabled ") : tr("已批量移除 ", "Removed ");
        notify(verb + (r.affected ?? ids.length) + tr(" 条凭证。", " credential(s)."));
        await loadConsoleData(action === "enable" ? "?force=1" : "");
      } catch (e) { notify(e.message, true); }
    }
    if ($("credBatchEnableBtn")) $("credBatchEnableBtn").onclick = () => void runCredBatch("enable");
    if ($("credBatchDisableBtn")) $("credBatchDisableBtn").onclick = () => void runCredBatch("disable");
    if ($("credBatchDeleteBtn")) $("credBatchDeleteBtn").onclick = () => void runCredBatch("delete");

    // Touch-safe Click + Desktop-Hover Action Dropdowns (viewport-fixed, never clipped by .panel-box)
    const canHoverDevice = typeof window.matchMedia === "function" && window.matchMedia("(hover: hover)").matches;
    function closeAllActDds(except) {
      document.querySelectorAll(".act-dd.open").forEach((x) => {
        if (x !== except) {
          x.classList.remove("open");
          const t = x.querySelector(".act-dd-trigger");
          if (t) t.setAttribute("aria-expanded", "false");
        }
      });
      if (typeof closeCredRowMenu === "function") closeCredRowMenu();
    }
    var credRowMenuEl = null;
    var credRowMenuTrigger = null;
    function closeCredRowMenu() {
      if (credRowMenuEl) {
        credRowMenuEl.classList.remove("open");
        credRowMenuEl.style.display = "none";
      }
      if (credRowMenuTrigger) {
        credRowMenuTrigger.classList.remove("open");
        credRowMenuTrigger.setAttribute("aria-expanded", "false");
        credRowMenuTrigger = null;
      }
    }
    window.toggleCredRowMenu = (btn) => {
      if (!btn) return;
      const slotId = btn.dataset.arg || "";
      const wasSame = credRowMenuTrigger === btn && credRowMenuEl && credRowMenuEl.classList.contains("open");
      closeAllActDds();
      closeCSelMenu();
      closeCredStatusMs();
      closeCredSyncMenu();
      if (wasSame) return;
      const slot = poolSlotsCache.find((x) => x.slotId === slotId);
      if (!slot) return;
      if (!credRowMenuEl) {
        credRowMenuEl = document.createElement("div");
        credRowMenuEl.id = "credRowMenu";
        credRowMenuEl.className = "act-dd-menu";
        credRowMenuEl.setAttribute("role", "menu");
        document.body.appendChild(credRowMenuEl);
      }
      credRowMenuEl.innerHTML =
        '<button type="button" class="act-dd-item" role="menuitem" data-click="editLabel" data-arg="' + esc(slot.slotId) + '" data-arg2="' + esc(slot.label || "") + '">' + esc(tr("修改备注", "Edit Label")) + '</button>' +
        '<button type="button" class="act-dd-item" role="menuitem" data-click="editProxy" data-arg="' + esc(slot.slotId) + '" data-arg2="' + esc(slot.maskedProxy || "") + '">' + esc(tr("出口代理", "Proxy Settings")) + '</button>' +
        '<button type="button" class="act-dd-item" role="menuitem" data-click="editChatAgent" data-arg="' + esc(slot.slotId) + '" data-arg2="' + esc(slot.chatAgentId || "") + '">' + esc(tr("定义智能体", "Custom Agent")) + '</button>' +
        '<div class="act-dd-sep"></div>' +
        '<button type="button" class="act-dd-item danger" role="menuitem" data-click="deleteKey" data-arg="' + esc(slot.slotId) + '">' + esc(tr("移除凭证", "Remove Account")) + '</button>';
      credRowMenuEl.style.display = "block";
      credRowMenuEl.classList.add("open");
      credRowMenuTrigger = btn;
      btn.classList.add("open");
      btn.setAttribute("aria-expanded", "true");
      const rect = btn.getBoundingClientRect();
      const mw = credRowMenuEl.offsetWidth || 156;
      const mh = credRowMenuEl.offsetHeight || 148;
      const left = Math.max(8, Math.min(rect.right - mw, window.innerWidth - mw - 8));
      const top = rect.bottom + 4 + mh > window.innerHeight - 8 && rect.top - mh - 4 > 8
        ? rect.top - mh - 4
        : rect.bottom + 4;
      credRowMenuEl.style.left = Math.round(left) + "px";
      credRowMenuEl.style.top = Math.round(top) + "px";
    };
    document.addEventListener("click", (ev) => {
      if (credRowMenuTrigger && (ev.target === credRowMenuTrigger || credRowMenuTrigger.contains(ev.target))) return;
      if (credRowMenuEl && credRowMenuEl.contains(ev.target)) {
        setTimeout(closeCredRowMenu, 0);
        return;
      }
      closeCredRowMenu();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeCredRowMenu();
    });
    window.addEventListener("resize", closeCredRowMenu);
    window.addEventListener("scroll", closeCredRowMenu, { passive: true, capture: true });
    function openActDd(dd) {
      if (!dd) return;
      const trig = dd.querySelector(".act-dd-trigger");
      const menu = dd.querySelector(".act-dd-menu");
      if (!trig || !menu) return;
      closeAllActDds(dd);
      closeCredStatusMs();
      closeCredSyncMenu();
      dd.classList.add("open");
      trig.setAttribute("aria-expanded", "true");
      const rect = trig.getBoundingClientRect();
      menu.style.minWidth = Math.max(156, Math.round(rect.width)) + "px";
      const mw = menu.offsetWidth || 160;
      const mh = menu.offsetHeight || 110;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - mw - 8));
      const top = rect.bottom + 4 + mh > window.innerHeight - 8 && rect.top - mh - 4 > 8
        ? rect.top - mh - 4
        : rect.bottom + 4;
      menu.style.left = Math.round(left) + "px";
      menu.style.top = Math.round(top) + "px";
    }
    document.querySelectorAll(".act-dd").forEach((dd) => {
      let leaveTimer = null;
      const cancelLeave = () => { if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = null; } };
      const scheduleClose = () => {
        cancelLeave();
        leaveTimer = setTimeout(() => {
          dd.classList.remove("open");
          const t = dd.querySelector(".act-dd-trigger");
          if (t) t.setAttribute("aria-expanded", "false");
          leaveTimer = null;
        }, 140);
      };
      if (canHoverDevice) {
        dd.addEventListener("mouseenter", () => { cancelLeave(); openActDd(dd); });
        dd.addEventListener("mouseleave", scheduleClose);
      }
      const menu = dd.querySelector(".act-dd-menu");
      if (menu && canHoverDevice) {
        menu.addEventListener("mouseenter", cancelLeave);
        menu.addEventListener("mouseleave", scheduleClose);
      }
      const trig = dd.querySelector(".act-dd-trigger");
      if (trig) {
        trig.addEventListener("click", (ev) => {
          ev.stopPropagation();
          cancelLeave();
          if (dd.classList.contains("open")) {
            dd.classList.remove("open");
            trig.setAttribute("aria-expanded", "false");
          } else {
            openActDd(dd);
          }
        });
      }
      dd.querySelectorAll(".act-dd-item").forEach((item) => {
        item.addEventListener("click", () => {
          cancelLeave();
          dd.classList.remove("open");
          if (trig) trig.setAttribute("aria-expanded", "false");
        });
      });
    });
    document.addEventListener("click", () => closeAllActDds());
    window.addEventListener("scroll", () => closeAllActDds(), true);
    window.addEventListener("resize", () => closeAllActDds());

    // Reusable Dropdown Modal for Assigning Account Group (Single & Batch)
    let assignGroupResolver = null;
    function syncAssignGroupNewInputVisibility() {
      const sel = $("assignGroupSelect");
      const wrap = $("assignGroupNewWrap");
      const inp = $("assignGroupNewInput");
      if (!sel || !wrap) return;
      const isNew = sel.value === "__new__";
      wrap.style.display = isNew ? "" : "none";
      if (isNew && inp) setTimeout(() => inp.focus(), 30);
    }
    window.closeAssignGroupModal = (val) => {
      if ($("assignGroupModal")) $("assignGroupModal").classList.remove("open");
      const fn = assignGroupResolver;
      assignGroupResolver = null;
      if (fn) fn(val === undefined ? null : val);
    };
    function openAssignGroupPicker(opts) {
      const modal = $("assignGroupModal");
      const sel = $("assignGroupSelect");
      const newInp = $("assignGroupNewInput");
      if (!modal || !sel) return Promise.resolve(null);
      if ($("assignGroupModalTitle")) $("assignGroupModalTitle").textContent = opts.title || tr("设置账号分组", "Assign Account Group");
      if ($("assignGroupModalDesc")) $("assignGroupModalDesc").textContent = opts.desc || tr("选择目标分组、移回全局池，或直接新建分组并分配。", "Choose an existing group, move back to the global pool, or create a new group.");
      if ($("assignGroupConfirmBtn")) $("assignGroupConfirmBtn").textContent = opts.okText || tr("确认分组", "Apply Group");

      const definedGroups = (accountGroupsCache || []).filter((g) => typeof g === "string" || g.defined !== false);
      const curVal = (opts.currentGroup || "").trim();
      sel.innerHTML = "";
      const addOpt = (value, label) => {
        const o = document.createElement("option");
        o.value = value;
        o.textContent = label;
        sel.appendChild(o);
      };
      addOpt("", tr("未分组（全局凭证池）", "Ungrouped (Global Pool)"));
      const seen = new Set();
      for (const g of definedGroups) {
        const name = typeof g === "string" ? g : g.name;
        if (!name || seen.has(name)) continue;
        seen.add(name);
        const cnt = typeof g === "object" && typeof g.totalAccounts === "number" ? g.totalAccounts : null;
        const suffix = cnt !== null ? tr("（" + cnt + " 个账号）", " (" + cnt + " acct" + (cnt === 1 ? "" : "s") + ")") : "";
        addOpt(name, name + suffix);
      }
      if (curVal && !seen.has(curVal)) {
        addOpt(curVal, curVal);
      }
      addOpt("__new__", tr("+ 新建分组并分配...", "+ Create new group..."));
      sel.value = curVal || "";
      if (newInp) newInp.value = "";
      enhanceSelect(sel);
      syncAssignGroupNewInputVisibility();
      modal.classList.add("open");
      return new Promise((resolve) => {
        assignGroupResolver = resolve;
      });
    }
    if ($("assignGroupSelect")) {
      $("assignGroupSelect").addEventListener("change", syncAssignGroupNewInputVisibility);
    }
    function submitAssignGroupModal() {
      const sel = $("assignGroupSelect");
      const newInp = $("assignGroupNewInput");
      if (!sel) return;
      if (sel.value === "__new__") {
        const name = (newInp ? newInp.value : "").trim();
        if (!name) {
          notify(tr("请输入新分组名称。", "Please enter a new group name."), true);
          if (newInp) newInp.focus();
          return;
        }
        window.closeAssignGroupModal(name);
        return;
      }
      window.closeAssignGroupModal(sel.value || "");
    }
    if ($("assignGroupConfirmBtn")) {
      $("assignGroupConfirmBtn").onclick = () => submitAssignGroupModal();
    }
    if ($("assignGroupNewInput")) {
      $("assignGroupNewInput").addEventListener("keydown", (ev) => {
        if (ev.isComposing || ev.keyCode === 229) return;
        if (ev.key === "Enter") { ev.preventDefault(); submitAssignGroupModal(); }
      });
    }

    if ($("credBatchGroupBtn")) {
      $("credBatchGroupBtn").onclick = async () => {
        const ids = [...selectedCredIds];
        if (!ids.length) return notify(tr("请先勾选要设置分组的凭证。", "Select at least one credential first."), true);
        const next = await openAssignGroupPicker({
          title: tr("批量设置账号分组 (" + ids.length + " 项)", "Set Account Group (" + ids.length + " selected)"),
          desc: tr("将所选 " + ids.length + " 个账号一键归入目标分组，或选「未分组」移回全局池。", "Assign " + ids.length + " selected account(s) to a group, or choose Ungrouped for the global pool."),
          currentGroup: "",
          okText: tr("确认分组", "Apply Group"),
        });
        if (next === null) return;
        try {
          const targetGroup = next.trim() || null;
          const r = await api("/v1/admin/keys/batch", {
            method: "POST",
            body: JSON.stringify({ action: "set-group", slotIds: ids, group: targetGroup }),
          });
          if (Array.isArray(r.groups)) { accountGroupsCache = r.groups; syncGroupDropdowns(); }
          notify(
            targetGroup
              ? tr("已将 " + (r.affected ?? ids.length) + " 个账号归入分组「" + targetGroup + "」。", "Assigned " + (r.affected ?? ids.length) + " account(s) to group '" + targetGroup + "'.")
              : tr("已将 " + (r.affected ?? ids.length) + " 个账号移回未分组。", "Ungrouped " + (r.affected ?? ids.length) + " account(s)."),
          );
          await loadConsoleData("");
        } catch (e) { notify(e.message, true); }
      };
    }

    let batchProxyTargetIds = [];
    function updateBatchProxyPreview() {
      const el = $("batchProxyPreview");
      if (!el) return;
      const n = batchProxyTargetIds.length;
      const raw = $("batchProxyTextarea") ? $("batchProxyTextarea").value : "";
      const lines = raw.split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean);
      if (!lines.length) {
        el.textContent = tr("当前留空：点击确认将清空 " + n + " 个账号的独立代理并切换为直连。", "Empty: confirming will clear proxies on " + n + " account(s) to direct.");
      } else if (lines.length === 1) {
        el.textContent = tr("已识别 1 条代理：将统一应用到全部 " + n + " 个目标账号。", "1 proxy detected: will be applied to all " + n + " target account(s).");
      } else {
        const per = Math.ceil(n / lines.length);
        el.textContent = tr("已识别 " + lines.length + " 条代理：将按轮询均匀分配给 " + n + " 个账号（每条约 " + per + " 个）。", lines.length + " proxies detected: round-robin across " + n + " account(s) (~" + per + " each).");
      }
    }
    if ($("batchProxyTextarea")) {
      $("batchProxyTextarea").addEventListener("input", updateBatchProxyPreview);
    }
    window.closeBatchProxyModal = () => {
      if ($("batchProxyModal")) $("batchProxyModal").classList.remove("open");
      batchProxyTargetIds = [];
    };
    async function submitBatchProxy(proxyUrls) {
      const ids = [...batchProxyTargetIds];
      if (!ids.length) return;
      const isClearing = proxyUrls.length === 1 && proxyUrls[0] === "";
      const confirmBtn = $("batchProxyConfirmBtn");
      const clearBtn = $("batchProxyClearAllBtn");
      if (confirmBtn) confirmBtn.disabled = true;
      if (clearBtn) clearBtn.disabled = true;
      try {
        const r = await api("/v1/admin/keys/batch", {
          method: "POST",
          body: JSON.stringify({ action: "set-proxy", slotIds: ids, proxyUrls }),
        });
        window.closeBatchProxyModal();
        const changedCount = typeof r.changed === "number" ? r.changed : (r.affected ?? ids.length);
        notify(
          isClearing
            ? tr("已清空 " + (r.affected ?? ids.length) + " 个账号的代理并切为直连（实际变更 " + changedCount + " 个），正在后台重建预热池。", "Cleared proxy to direct on " + (r.affected ?? ids.length) + " account(s) (" + changedCount + " changed); rebuilding standby pool.")
            : tr("已为 " + (r.affected ?? ids.length) + " 个账号应用代理配置（" + (proxyUrls.length > 1 ? "按 " + proxyUrls.length + " 条地址轮询分配，" : "") + "实际变更 " + changedCount + " 个）。", "Applied proxy config to " + (r.affected ?? ids.length) + " account(s) (" + (proxyUrls.length > 1 ? "round-robin across " + proxyUrls.length + " URLs, " : "") + changedCount + " changed)."),
        );
        await loadConsoleData("");
      } catch (e) {
        notify(e.message, true);
      } finally {
        if (confirmBtn) confirmBtn.disabled = false;
        if (clearBtn) clearBtn.disabled = false;
      }
    }
    if ($("credBatchProxyBtn")) {
      $("credBatchProxyBtn").onclick = () => {
        const selected = [...selectedCredIds];
        const filterActive = selected.length === 0 && isCredFilterActive();
        const fallbackIds = filterActive
          ? getFilteredCreds().map((k) => k.slotId)
          : (poolSlotsCache || []).filter((k) => k.enabled).map((k) => k.slotId);
        const ids = selected.length ? selected : fallbackIds;
        if (!ids.length) {
          return notify(
            filterActive
              ? tr("当前筛选结果为空，没有可配置代理的账号。", "No matching filtered accounts to update proxy.")
              : tr("请先勾选凭证或至少启用 1 个账号。", "Select credentials or enable at least one account first."),
            true,
          );
        }
        batchProxyTargetIds = ids;
        const scopeLabel = selected.length
          ? tr("已勾选的 " + ids.length + " 个账号", ids.length + " selected account(s)")
          : filterActive
            ? tr("当前筛选展示的 " + ids.length + " 个账号（未勾选时按筛选结果生效）", ids.length + " filtered account(s) (default when none selected)")
            : tr("全部 " + ids.length + " 个已启用账号（未勾选时默认作用于全部启用号）", "all " + ids.length + " enabled account(s) (default when none selected)");
        if ($("batchProxyModalTitle")) {
          $("batchProxyModalTitle").textContent = tr("批量设置代理 (" + ids.length + " 项)", "Batch Set Proxy (" + ids.length + ")");
        }
        if ($("batchProxyModalDesc")) {
          $("batchProxyModalDesc").innerHTML = tr(
            "作用范围：<strong>" + esc(scopeLabel) + "</strong>。<br/>输入 1 行统一设置；输入多行（每行一个，可填 <code>direct</code> / <code>直连</code> 混排）自动轮询均匀分配；留空或点左下角按钮一键清空改为直连。",
            "Scope: <strong>" + esc(scopeLabel) + "</strong>.<br/>Enter 1 URL to apply to all, or multiple lines (use <code>direct</code> to mix direct connections) for automatic round-robin; leave empty or click Clear to Direct."
          );
        }
        if ($("batchProxyTextarea")) $("batchProxyTextarea").value = "";
        updateBatchProxyPreview();
        if ($("batchProxyModal")) $("batchProxyModal").classList.add("open");
        setTimeout(() => { if ($("batchProxyTextarea")) $("batchProxyTextarea").focus(); }, 30);
      };
    }
    if ($("batchProxyConfirmBtn")) {
      $("batchProxyConfirmBtn").onclick = async () => {
        const raw = $("batchProxyTextarea") ? $("batchProxyTextarea").value : "";
        const lines = raw.split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean);
        if (!lines.length) {
          const n = batchProxyTargetIds.length;
          const ok = await uiConfirm({
            title: tr("确认清空代理为直连", "Confirm Clear Proxies to Direct"),
            desc: tr("输入框为空，确认清空这 " + n + " 个账号的独立出口代理并切换为直连吗？", "Textarea is empty. Clear per-account proxies on " + n + " account(s) and switch to direct?"),
            okText: tr("确认清空", "Clear to Direct"),
          });
          if (!ok) return;
          void submitBatchProxy([""]);
          return;
        }
        void submitBatchProxy(lines);
      };
    }
    if ($("batchProxyClearAllBtn")) {
      $("batchProxyClearAllBtn").onclick = async () => {
        const n = batchProxyTargetIds.length;
        const ok = await uiConfirm({
          title: tr("一键清空代理为直连", "Clear Proxies to Direct"),
          desc: tr("确认清空这 " + n + " 个账号的独立出口代理并切换为直连吗？不会中断正在生成的对话。", "Clear per-account proxies on " + n + " account(s) and switch to direct? Active streams will not be interrupted."),
          okText: tr("确认清空", "Clear to Direct"),
        });
        if (!ok) return;
        void submitBatchProxy([""]);
      };
    }

    function renderGroupsModalList() {
      const box = $("groupsModalList");
      if (!box) return;
      const list = accountGroupsCache || [];
      if (!list.length) {
        box.innerHTML = '<div style="padding:18px;text-align:center;color:var(--fg-muted);font-size:12px;border:1px dashed var(--border);border-radius:6px;">' + esc(tr("暂未创建账号分组，请在上方输入名称创建。", "No account groups yet. Create one above.")) + '</div>';
        return;
      }
      box.innerHTML = list.map((g) => {
        const isOrphaned = g.defined === false && (g.boundKeys || 0) > 0;
        const metaText = isOrphaned
          ? tr("已删分组 · 仍有 " + g.boundKeys + " 个子密钥绑定（请求将严格返回 503，需解绑或重建）", "Deleted group · " + g.boundKeys + " sub-key(s) still bound (returns 503 until rebound)")
          : tr("账号 ", "Accounts ") + g.enabledAccounts + "/" + g.totalAccounts + tr("（健康 ", " (healthy ") + g.healthyAccounts + tr("）· 绑定子密钥 ", ") · Bound keys ") + (g.boundKeys || 0);
        const actionsHtml = isOrphaned
          ? '<button type="button" class="btn-xs" data-click="recreateOrphanGroupUi" data-arg="' + esc(g.name) + '">' + esc(tr("重建分组", "Recreate")) + '</button>' +
            '<button type="button" class="btn-xs" data-click="jumpToClientKeysFromGroups">' + esc(tr("去解绑", "Sub-Keys")) + '</button>'
          : '<button type="button" class="btn-xs" data-click="renameAccountGroupUi" data-arg="' + esc(g.name) + '">' + esc(tr("重命名", "Rename")) + '</button>' +
            '<button type="button" class="btn-xs btn-danger" data-click="deleteAccountGroupUi" data-arg="' + esc(g.name) + '">' + esc(tr("删除", "Delete")) + '</button>';
        return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border:1px solid ' + (isOrphaned ? 'rgba(245,158,11,0.45)' : 'var(--border)') + ';border-radius:6px;background:var(--subtle);">' +
          '<div style="min-width:0;flex:1;">' +
            '<div style="display:flex;align-items:center;gap:6px;min-width:0;">' +
              '<span style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + esc(g.name) + '">' + esc(g.name) + '</span>' +
              (isOrphaned ? '<span class="tag tag-warn">' + esc(tr("孤立绑定", "Orphaned")) + '</span>' : '') +
            '</div>' +
            '<div class="mono" style="font-size:11px;color:var(--fg-muted);margin-top:3px;">' + esc(metaText) + '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;flex-shrink:0;">' + actionsHtml + '</div>' +
        '</div>';
      }).join("");
    }
    window.closeGroupsModal = () => { if ($("groupsModal")) $("groupsModal").classList.remove("open"); };
    window.jumpToClientKeysFromGroups = () => {
      window.closeGroupsModal();
      const btn = document.querySelector('.nav-item[data-tab="clientkeys"]');
      if (btn) btn.click();
    };
    window.recreateOrphanGroupUi = async (name) => {
      try {
        const r = await api("/v1/admin/groups", { method: "POST", body: JSON.stringify({ name }) });
        accountGroupsCache = r.groups || [];
        syncGroupDropdowns();
        renderGroupsModalList();
        notify(tr("已重建分组「" + r.name + "」，请为其分配上游账号。", "Recreated group '" + r.name + "'. Assign accounts to restore traffic."));
      } catch (e) { notify(e.message, true); }
    };
    async function refreshGroupsFromApi() {
      const r = await api("/v1/admin/groups");
      accountGroupsCache = r.groups || [];
      syncGroupDropdowns();
      renderGroupsModalList();
    }
    if ($("credManageGroupsBtn")) {
      $("credManageGroupsBtn").onclick = async () => {
        try { await refreshGroupsFromApi(); } catch (e) { notify(e.message, true); }
        if ($("newGroupNameInput")) $("newGroupNameInput").value = "";
        if ($("groupsModal")) $("groupsModal").classList.add("open");
      };
    }
    if ($("newGroupNameInput")) {
      $("newGroupNameInput").onkeydown = (ev) => {
        if (ev.isComposing || ev.keyCode === 229) return;
        if (ev.key === "Enter") {
          ev.preventDefault();
          if ($("createGroupSubmitBtn") && !$("createGroupSubmitBtn").disabled) $("createGroupSubmitBtn").click();
        }
      };
    }
    if ($("createGroupSubmitBtn")) {
      $("createGroupSubmitBtn").onclick = async () => {
        const btn = $("createGroupSubmitBtn");
        if (btn.disabled) return;
        const name = ($("newGroupNameInput") ? $("newGroupNameInput").value : "").trim();
        if (!name) return notify(tr("请输入分组名称。", "Please enter a group name."), true);
        btn.disabled = true;
        try {
          const r = await api("/v1/admin/groups", { method: "POST", body: JSON.stringify({ name }) });
          accountGroupsCache = r.groups || [];
          syncGroupDropdowns();
          renderGroupsModalList();
          if ($("newGroupNameInput")) $("newGroupNameInput").value = "";
          notify(tr("已创建分组「" + r.name + "」。", "Created group '" + r.name + "'."));
        } catch (e) { notify(e.message, true); }
        finally { btn.disabled = false; }
      };
    }
    window.renameAccountGroupUi = async (oldName) => {
      const next = await uiPrompt({
        title: tr("重命名分组 · " + oldName, "Rename Group · " + oldName),
        desc: tr("重命名后，组内所有账号与绑定该分组的子密钥会自动同步更新。", "All accounts and sub-keys bound to this group will be updated automatically."),
        value: oldName,
        okText: tr("保存名称", "Rename"),
      });
      if (next === null || !next.trim() || next.trim() === oldName) return;
      try {
        const r = await api("/v1/admin/groups/" + encodeURIComponent(oldName), {
          method: "PATCH",
          body: JSON.stringify({ name: next.trim() }),
        });
        accountGroupsCache = r.groups || [];
        syncGroupDropdowns();
        renderGroupsModalList();
        notify(tr("已将分组重命名为「" + r.newName + "」。", "Renamed group to '" + r.newName + "'."));
        await Promise.all([loadConsoleData(""), loadClientKeys()]);
      } catch (e) { notify(e.message, true); }
    };
    window.deleteAccountGroupUi = async (name) => {
      const ok = await uiConfirm({
        title: tr("删除分组 · " + name, "Delete Group · " + name),
        desc: tr("删除分组不会删除账号，但会将组内账号移回未分组；已绑定该分组的子密钥在重新绑定前将无法调度任何账号（绝不回退全局池）。", "Accounts in this group will be ungrouped (not deleted). Sub-keys bound to this group will fail with 503 until rebound (never falls back to global pool)."),
        okText: tr("确认删除", "Delete"),
        danger: true,
      });
      if (!ok) return;
      try {
        const r = await api("/v1/admin/groups/" + encodeURIComponent(name), { method: "DELETE" });
        accountGroupsCache = r.groups || [];
        syncGroupDropdowns();
        renderGroupsModalList();
        notify(tr("已删除分组「" + name + "」。", "Deleted group '" + name + "'."));
        await loadConsoleData("");
      } catch (e) { notify(e.message, true); }
    };
    if ($("credBatchRecheckBtn")) {
      $("credBatchRecheckBtn").onclick = async () => {
        const filterActive = isCredFilterActive();
        const scopeSlots = filterActive ? getFilteredCreds() : poolSlotsCache;
        const abnormalIds = scopeSlots.filter((s) => !s.enabled || s.lastSyncError || s.cooldownRemainingMs > 0).map((s) => s.slotId);
        const ids = selectedCredIds.size > 0
          ? [...selectedCredIds]
          : (abnormalIds.length ? abnormalIds : scopeSlots.map((s) => s.slotId));
        if (!ids.length) {
          return notify(filterActive ? tr("当前筛选结果为空，没有可检测的凭证。", "No matching credentials to check.") : tr("当前没有可检测的凭证。", "No credentials to check."), true);
        }
        const ok = await uiConfirm({
          title: tr("重测并复活凭证 (" + ids.length + " 项)", "Recheck & Revive (" + ids.length + " accounts)"),
          desc: tr("确认对这 " + ids.length + " 条凭证清除冷却、尝试重新激活并检测上游连通性吗？（仍返回 401/403 的账号会自动重新熔断停用）", "Clear cooldowns, re-activate, and probe upstream health for " + ids.length + " credential(s)? Accounts still returning 401/403 will be auto-disabled again."),
          okText: tr("开始重测", "Recheck Now")
        });
        if (!ok) return;
        const btn = $("credBatchRecheckBtn");
        btn.disabled = true;
        ids.forEach((id) => busySyncIds.add(id));
        setCredPanelLoading();
        renderCredTable();
        try {
          const r = await api("/v1/admin/keys/batch", { method: "POST", body: JSON.stringify({ action: "recheck", slotIds: ids }) });
          const okCount = r.okCount ?? 0;
          const failedCount = r.failedCount ?? 0;
          notify(
            failedCount > 0
              ? tr("批量检测完成：" + okCount + " 个正常，" + failedCount + " 个异常/停用。", "Checked: " + okCount + " healthy, " + failedCount + " failed.")
              : tr("批量检测完成：" + okCount + " 个账号全部正常。", "Checked: " + okCount + " healthy."),
            failedCount > 0 && okCount === 0
          );
          await loadConsoleData("");
        } catch (e) {
          notify(e.message, true);
        } finally {
          ids.forEach((id) => busySyncIds.delete(id));
          setCredPanelLoading();
          btn.disabled = false;
          renderCredTable();
        }
      };
    }

    function bindSnippetCopy(btnId, preId) {
      const btn = $(btnId);
      if (!btn) return;
      btn.onclick = async () => {
        const text = $(preId) ? $(preId).textContent : "";
        if (!text) return;
        const orig = btn.dataset.origLabel || btn.textContent;
        btn.dataset.origLabel = orig;
        try {
          await navigator.clipboard.writeText(text);
          btn.textContent = tr("✓ 已复制", "✓ Copied");
          notify(tr("已复制接入配置到剪贴板。", "Snippet copied."));
          setTimeout(() => { btn.textContent = orig; }, 2000);
        } catch {
          notify(tr("复制失败，请手动选中复制。", "Copy failed."), true);
        }
      };
    }
    bindSnippetCopy("copyShareSnippetBtn", "snippetShare");
    bindSnippetCopy("copyOpenaiSnippetBtn", "snippetOpenai");
    bindSnippetCopy("copyClaudeSnippetBtn", "snippetClaude");

    // ==================== REQUEST LOGS & CHAT-BLOCK INSPECTOR ====================
    function execModeLabel(mode) {
      if (mode === "incognito") return tr("无痕隐私", "Incognito");
      if (mode === "cloud") return tr("云端留存", "Cloud Saved");
      if (mode === "parked_tool_resume") return tr("增量续跑", "Incremental");
      if (mode === "warm_incremental") return tr("增量复用", "Incremental");
      if (mode === "fresh") return tr("标准会话", "Standard");
      return "—";
    }

    function renderLogsTable() {
      const accFilter = $("logAccountFilter").value;
      const typeFilter = $("logFilterSelect").value;
      const kw = $("logSearchInput").value.trim().toLowerCase();

      const filtered = logsCache.filter((r) => {
        if (accFilter !== "all" && r.slotId !== accFilter) return false;
        if (typeFilter === "running" && r.status !== "running") return false;
        if (typeFilter === "tools" && !(r.emittedToolCallsCount > 0 || r.execMode === "parked_tool_resume")) return false;
        if (typeFilter === "thinking" && !r.hasThinking) return false;
        if (typeFilter === "error" && r.status !== "error") return false;
        if (kw) {
          const hay = (r.requestedModel + " " + (r.accountLabel || "") + " " + (r.accountGroup || "") + " " + (r.maskedKey || "") + " " + (r.clientKeyName || "") + " " + (r.client || "") + " " + (r.userAgent || "")).toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      });
      $("navLogCount").textContent = logsCache.length;

      $("logsTableBody").innerHTML = filtered.length ? filtered.map((r) => {
        const stHtml = r.status === "running"
          ? '<span class="status-line" style="color:var(--warn);"><span class="dot dot-pulse"></span>' + esc(tr("生成中", "Running")) + '</span>'
          : r.status === "error"
            ? '<span class="status-line" style="color:var(--err);"><span class="dot dot-err"></span>' + r.httpStatus + '</span>'
            : '<span class="status-line"><span class="dot dot-ok"></span>200</span>';

        const modeBadge = renderModePillHtml(r.execMode);

        const m = r.metrics || {};
        const ctxWin = Number(m.contextWindow || 0);
        const ctxTot = Number(m.totalTokens || 0) || ((m.inputTokens || 0) + (m.outputTokens || 0) + (m.cacheReadTokens || 0) + (m.cacheWriteTokens || 0));
        const ctxPct = typeof m.contextPercent === "number" && Number.isFinite(m.contextPercent) && m.contextPercent > 0
          ? m.contextPercent
          : (ctxWin > 0 && ctxTot > 0 ? Math.round((ctxTot / ctxWin) * 1000) / 10 : null);
        const fmtCtxWinShort = (w) => {
          const n = Number(w || 0);
          if (!n) return "";
          if (n >= 1000000 && n % 1000000 === 0) return (n / 1000000) + "M";
          if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
          if (n >= 1000) return Math.round(n / 1000) + "K";
          return String(n);
        };

        const sigItems = [];
        if (ctxPct != null && Number.isFinite(ctxPct) && (ctxWin > 0 || ctxTot > 0)) {
          const displayPct = Math.min(100, Math.max(0, ctxPct));
          const lvl = displayPct >= 80 ? " err" : displayPct >= 65 ? " warn" : "";
          const ringCirc = 34.56;
          const clampedPct = Math.min(100, Math.max(2, displayPct));
          const ringOffset = (ringCirc * (1 - clampedPct / 100)).toFixed(2);
          const ctxTitle = tr("上下文窗口占用 ", "Context Window ") + displayPct.toFixed(1) + '%' + (ctxWin > 0 ? (' / ' + fmtCtxWinShort(ctxWin)) : '') + (ctxTot > 0 ? (' (' + fmt(ctxTot) + ' tokens)') : '') + (displayPct >= 80 ? tr(" · 建议新开线程", " · Consider new thread") : "");
          sigItems.push(
            '<span class="ctx-meter mono' + lvl + '" title="' + esc(ctxTitle) + '">' +
              '<svg class="ctx-ring" viewBox="0 0 16 16" aria-hidden="true">' +
                '<circle class="ctx-ring-bg" cx="8" cy="8" r="5.5"/>' +
                '<circle class="ctx-ring-fg" cx="8" cy="8" r="5.5" stroke-dasharray="34.56" stroke-dashoffset="' + ringOffset + '" transform="rotate(-90 8 8)"/>' +
              '</svg>' +
              '<span>' + displayPct.toFixed(1) + '%</span>' +
            '</span>'
          );
        }
        if (r.emittedToolCallsCount > 0) {
          const callTip = tr("本轮实际调用 " + r.emittedToolCallsCount + " 次工具" + (r.toolCount > 0 ? ("（共挂载 " + r.toolCount + " 个）") : ""), "Invoked " + r.emittedToolCallsCount + " tool(s) this turn" + (r.toolCount > 0 ? (" (" + r.toolCount + " attached)") : ""));
          sigItems.push('<span class="pill" title="' + esc(callTip) + '">' + esc(tr("调用 ×", "Calls ×")) + r.emittedToolCallsCount + '</span>');
        }
        if (r.hasThinking) sigItems.push('<span class="pill">' + esc(tr("思考", "Think") + (r.thinkingEffort && r.thinkingEffort !== "off" ? " " + r.thinkingEffort : "")) + '</span>');
        if (r.warmFallbackToCold) sigItems.push('<span class="pill pill-warn">' + esc(tr("热转冷", "Warm→Cold")) + '</span>');
        if (r.usedDefaultSystemAgent) sigItems.push('<span class="pill pill-warn">' + esc(tr("未绑Agent", "Default Agent")) + '</span>');

        const acctMetaParts = [];
        if (modeBadge) acctMetaParts.push(modeBadge);
        if (r.usedProxy) acctMetaParts.push('<span>' + esc(tr("代理", "Proxy")) + '</span>');
        if (r.accountGroup) acctMetaParts.push('<span>' + esc(tr("组:", "Grp:") + r.accountGroup) + '</span>');
        if (r.accountFailoverCount > 0) acctMetaParts.push('<span style="color:var(--warn);">' + esc(tr("切号×", "Failover ×") + r.accountFailoverCount) + '</span>');

        const ctxSubParts = [];
        if (r.outputChars > 0) ctxSubParts.push(esc(tr("输出 ", "Out ") + fmt(r.outputChars) + tr(" 字", " ch")));
        if (r.toolCount > 0 && r.emittedToolCallsCount === 0) ctxSubParts.push(esc(r.toolCount + tr(" 工具", " tools")));
        if (ctxSubParts.length === 0) ctxSubParts.push(esc(tr("上下文 ", "Ctx ") + fmt(r.transcriptTotalChars || 0) + tr(" 字", " ch")));

        const routedShort = m.resolvedModel ? String(m.resolvedModel).replace(/^us\\.anthropic\\./, "") : "";
        const routedCls = routedShort.toLowerCase().includes("opus")
          ? "routed-opus"
          : routedShort.toLowerCase().includes("sonnet")
            ? "routed-sonnet"
            : routedShort.toLowerCase().includes("haiku")
              ? "routed-haiku"
              : "routed-other";
        const routedPillHtml = routedShort ? '<span class="routed-pill ' + routedCls + '">→ ' + esc(routedShort) + '</span>' : '';
        const acctTitle = r.accountLabel || r.maskedKey || "—";

        return '<tr class="clickable-row" data-click="openTrace" data-arg="' + esc(r.id) + '">' +
          '<td class="mono" style="white-space:nowrap;color:var(--fg-muted);">' + new Date(r.startedAt).toLocaleTimeString() + '</td>' +
          '<td>' + stHtml + '</td>' +
          '<td><div class="cell-stack"><div class="mono" style="font-weight:500;">' + esc(r.requestedModel) + routedPillHtml + '</div>' +
            '<div style="font-size:11px;color:var(--fg-faint);">' + esc(r.protocol) + (r.stream ? ' · SSE' : ' · JSON') + (r.client ? (' · ' + esc(r.client)) : '') + (r.clientKeyName ? (' · ' + esc(r.clientKeyName)) : '') + (r.clientIp ? (' · ' + esc(r.clientIp)) : '') + '</div></div></td>' +
          '<td><div class="cell-stack">' +
            '<div class="acct-cell-name" title="' + esc(acctTitle) + '">' + esc(acctTitle) + '</div>' +
            (acctMetaParts.length ? '<div class="cell-meta-line">' + acctMetaParts.join('<span class="meta-dot">·</span>') + '</div>' : '') +
          '</div></td>' +
          '<td style="max-width:260px;white-space:normal;"><div class="cell-stack">' +
            (sigItems.length ? '<div class="sig-row">' + sigItems.join("") + '</div>' : '') +
            '<div class="cell-meta-line">' + ctxSubParts.join('<span class="meta-dot">·</span>') + '</div>' +
          '</div></td>' +
          renderLatencyCellHtml(r.ttftMs, r.durationMs) +
          renderTokenCellHtml(m.inputTokens, m.cacheReadTokens, m.cacheWriteTokens, m.outputTokens) +
        '</tr>';
      }).join("") : '<tr><td colspan="7" style="text-align:center;color:var(--fg-muted);padding:32px;">' + esc(logsCache.length === 0 ? tr('当前暂无内存实时日志（服务重启会清空内存日志；历史累计与最近 10 条请求见「总览监控」）', 'No in-memory logs yet (restarts clear memory logs; historical stats & latest 10 requests remain in Overview)') : tr('当前筛选条件下无匹配日志', 'No matching request logs')) + '</td></tr>';
    }

    async function fetchLogs() {
      try {
        const data = await api("/v1/admin/logs");
        logsCache = data.logs || [];
        renderLogsTable();
        if (openTraceId) {
          const detail = await api("/v1/admin/logs/" + openTraceId).catch(() => null);
          if (detail) {
            openTraceDetail = detail;
            renderDrawerContent();
          }
        }
      } catch {}
    }

    window.openTrace = async (id) => {
      openTraceId = id;
      $("traceDrawer").classList.add("open");
      $("drTitle").textContent = tr("加载中 ", "Loading ") + id + "...";
      $("drBody").innerHTML = '<div style="color:var(--fg-muted);">' + esc(tr("正在读取...", "Loading...")) + '</div>';
      try {
        openTraceDetail = await api("/v1/admin/logs/" + id);
        renderDrawerContent();
      } catch (e) {
        $("drBody").innerHTML = '<div style="color:var(--err);">' + esc(tr("读取失败: ", "Failed to load: ")) + esc(e.message) + '</div>';
      }
    };

    window.closeTraceDrawer = () => {
      openTraceId = null;
      openTraceDetail = null;
      $("traceDrawer").classList.remove("open");
    };

    $("drRefreshBtn").onclick = async () => {
      if (!openTraceId) return;
      await window.openTrace(openTraceId);
      notify(tr("已刷新请求详情。", "Request detail refreshed."));
    };

    function renderDrawerContent() {
      const d = openTraceDetail;
      if (!d) return;
      const m = d.metrics || {};
      const dur = d.durationMs != null ? (d.durationMs / 1000).toFixed(2) + "s" : tr("进行中", "Running");
      const ttft = d.ttftMs != null ? (d.ttftMs / 1000).toFixed(2) + "s" : "—";
      $("drTitle").textContent = d.requestedModel + " · " + (d.status === "running" ? tr("生成中...", "Running...") : ("HTTP " + d.httpStatus));
      $("drSubtitle").textContent = d.id + " · " + new Date(d.startedAt).toLocaleString() + " · " + (d.accountLabel || d.maskedKey || "—") + (d.clientIp ? " · IP " + d.clientIp : "");

      const sentChars = d.upstreamSentChars || 0;
      const totalChars = d.transcriptTotalChars || 0;
      const savedNote = (d.execMode === "parked_tool_resume" || d.execMode === "warm_incremental")
        ? (tr('仅发增量 ', 'Sent delta ') + fmt(sentChars) + tr(' 字 (客户端带全量 ', ' ch (skipped ') + fmt(totalChars) + tr(' 字未重传)', ' ch full context)'))
        : (tr('全量发送 ', 'Full send ') + fmt(sentChars) + tr(' 字', ' ch'));
      const fp = d.fingerprint || {};
      const row = (k, v) => '<div class="kv-item"><span>' + k + '</span><strong class="mono">' + v + '</strong></div>';
      const tools = d.toolNames || [];

      const fmtCtxWin = (w) => {
        const n = Number(w || 0);
        if (!n) return "";
        if (n >= 1000000 && n % 1000000 === 0) return (n / 1000000) + "M";
        if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
        if (n >= 1000) return Math.round(n / 1000) + "K";
        return String(n);
      };
      const ctxWin = Number(m.contextWindow || 0);
      const ctxTot = Number(m.totalTokens || 0) || ((m.inputTokens || 0) + (m.outputTokens || 0) + (m.cacheReadTokens || 0) + (m.cacheWriteTokens || 0));
      const ctxPct = typeof m.contextPercent === "number"
        ? m.contextPercent
        : (ctxWin > 0 && ctxTot > 0 ? Math.round((ctxTot / ctxWin) * 1000) / 10 : null);
      const ctxRowHtml = (ctxWin > 0 && ctxPct != null)
        ? row(
            esc(tr('上游上下文水位', 'Upstream Context')),
            '<span style="color:' + (ctxPct >= 80 ? 'var(--err)' : ctxPct >= 65 ? 'var(--warn)' : 'inherit') + ';">' +
              esc(ctxPct.toFixed(1) + '% / ' + fmtCtxWin(ctxWin) + ' (' + fmtTok(ctxTot) + ')' + (ctxPct >= 80 ? tr(' · 下轮自动换新线程', ' · rotates next turn') : '')) +
            '</span>'
          )
        : '';

      const fallbackEvents = [];
      if (d.warmFallbackToCold) fallbackEvents.push(tr('热会话失效回退冷重放', 'Warm thread fell back to cold replay'));
      if (d.accountFailoverCount > 0) fallbackEvents.push(tr('跨号故障切换 ×' + d.accountFailoverCount, 'Account failover ×' + d.accountFailoverCount));
      if (d.usedDefaultSystemAgent) fallbackEvents.push(tr('未绑定 Custom Agent（回落默认助手）', 'No custom Agent (default SYSTEM assistant)'));
      const fallbackHtml = fallbackEvents.length
        ? row(esc(tr('回退与异常处理', 'Fallbacks & Notices')), '<span style="color:var(--warn);">' + esc(fallbackEvents.join(' · ')) + '</span>')
        : '';

      const buildErrorDiagHtml = (errMsg) => {
        if (!errMsg) return "";
        const em = String(errMsg);
        if (/sso-oauth:CreateToken|anonymous is not authorized to perform:\\s*sso-oauth|account\\s+(?:is\\s+)?(?:suspended|on\\s+hold)/i.test(em)) {
          return '<div class="diag-banner err"><strong>' + esc(tr("诊断结论：AWS 账户已风控冻结 (Account on Hold)", "Diagnosis: AWS Account Suspended / On Hold")) + '</strong>' +
            esc(tr("AWS 已撤销该账号的 OIDC 令牌签发权限（403 sso-oauth:CreateToken），无法通过重新登录救活。网关已自动永久停用该账号，建议在「凭证与额度池」直接删除。", "AWS revoked OIDC token minting for this account (403 sso-oauth:CreateToken). It cannot be refreshed—the gateway auto-disabled it and you can safely delete it in Credentials.")) + '</div>';
        }
        if (/invalid_grant|invalid refresh token/i.test(em)) {
          return '<div class="diag-banner warn"><strong>' + esc(tr("诊断结论：OAuth 刷新令牌已失效 (400 invalid_grant)", "Diagnosis: OAuth Refresh Token Revoked (400 invalid_grant)")) + '</strong>' +
            esc(tr("该账号密码可能已变更或授权已吊销，但账户本身通常完好。请在「凭证与额度池」点击该行的「重新授权救活」即可恢复。", "The refresh token expired or was revoked, though the account itself is usually intact. Click Re-authorize on that row in Credentials to recover.")) + '</div>';
        }
        if (/content_filter|content moderation/i.test(em)) {
          return '<div class="diag-banner warn"><strong>' + esc(tr("诊断结论：触发上游内容审核拦截", "Diagnosis: Triggered Upstream Content Filter")) + '</strong>' +
            esc(tr("上游 AWS Quick 拒绝了本次内容，建议用户自行调整提问措辞、新开会话，或在「路由与亲和策略」将系统提示词兼容模式切为「白名单瘦身」。", "AWS Quick blocked this reply. Rephrase your prompt, start a new session, or switch System Prompt Compatibility to Whitelist Diet in Routing & Affinity.")) + '</div>';
        }
        if (/429|rate limit|throttl|quota/i.test(em)) {
          return '<div class="diag-banner warn"><strong>' + esc(tr("诊断结论：触发上游限流或额度耗尽", "Diagnosis: Upstream Rate Limit or Quota Exhausted")) + '</strong>' +
            esc(tr("账号已进入短时冷却或等待周期重置；若配置了多账号，新请求会自动切往其他健康账号。", "Account entered cooldown or is awaiting quota reset. Subsequent requests automatically fail over to other healthy accounts.")) + '</div>';
        }
        return "";
      };

      $("drBody").innerHTML =
        '<div class="kv-grid">' +
          '<div class="kv-item"><span>' + esc(tr('执行模式 & 网络实发', 'Execution Mode & Payload')) + '</span><strong>' + esc(execModeLabel(d.execMode)) + '</strong><span style="margin-top:2px;">' + esc(savedNote) + '</span></div>' +
          '<div class="kv-item"><span>' + esc(tr('首包 TTFT / 总耗时 & Tokens', 'TTFT / Total & Tokens')) + '</span><strong class="mono">' + ttft + ' / ' + dur + '</strong><span class="mono" style="margin-top:2px;">' + esc(tr('新发入 ', 'In ')) + fmtTok(m.inputTokens) + esc(tr(' · 缓存读 ', ' · Cache ')) + fmtTok(m.cacheReadTokens) + esc(tr(' · 输出 ', ' · Out ')) + fmtTok(m.outputTokens) + '</span></div>' +
          ctxRowHtml +
          row(esc(tr('调用 Key / 账号分组', 'Client Key / Account Group')), esc(d.clientKeyName || '—') + ' / ' + esc(d.accountGroup || tr('全局凭证池（未分组）', 'Global Pool (Ungrouped)'))) +
          row(esc(tr('消息数 / 附图', 'Messages / Images')), fmt(d.messageCount || 0) + ' / ' + fmt(d.imageCount || 0)) +
          row(esc(tr('输出字数 / 思考 / 工具调用', 'Output Chars / Thinking / Tool Calls')), fmt(d.outputChars || 0) + ' / ' + (d.hasThinking ? tr('有', 'Yes') : tr('无', 'No')) + (d.thinkingEffort ? ' (' + esc(d.thinkingEffort) + ')' : '') + ' / ' + (d.emittedToolCallsCount || 0)) +
          row(esc(tr('会话指纹', 'Conversation Hash')), esc(fp.conversation || '—')) +
          row(esc(tr('前缀指纹 (上轮 → 本轮)', 'Prefix Hash (Prev → Cur)')), esc(fp.priorPrefix || '—') + ' → ' + esc(fp.currentPrefix || '—')) +
          row(esc(tr('挂载工具', 'Attached Tools')), tools.length ? esc(tools.join(', ')) : tr('无', 'None')) +
          row(esc(tr('客户端', 'Client')), esc(d.client || '—')) +
          row('User-Agent', esc(d.userAgent || '—')) +
          row(esc(tr('结束原因', 'Stop Reason')), esc(d.stopReason || '—')) +
          fallbackHtml +
        '</div>' +
        buildErrorDiagHtml(d.errorMessage) +
        (d.errorMessage ? '<div><span class="field-lbl" style="color:var(--err);">' + esc(tr('原始错误信息', 'Raw Error Message')) + '</span><pre class="code-block mono" style="border-color:var(--err);color:var(--err);">' + esc(d.errorMessage) + '</pre></div>' : '') +
        '<div style="font-size:12px;color:var(--fg-muted);">' + esc(tr('指纹是单向短哈希，仅用于判断两次请求是否属于同一对话前缀，无法还原内容。', 'Hashes are one-way 8-char fingerprints used only to match conversation prefixes; content cannot be reconstructed.')) + '</div>';
    }

    $("logAccountFilter").onchange = renderLogsTable;
    $("logFilterSelect").onchange = renderLogsTable;
    $("logSearchInput").oninput = renderLogsTable;
    $("manualRefreshLogsBtn").onclick = async () => {
      await fetchLogs();
      notify(tr("已刷新实时请求日志。", "Request logs refreshed."));
    };
    $("clearLogsBtn").onclick = async () => {
      const ok = await uiConfirm({
        title: tr("清空请求日志", "Clear Request Logs"),
        desc: tr("确定清空内存中的请求日志吗？（仅含元数据，不影响历史总览统计）", "Clear in-memory request logs? (Metadata only)"),
        okText: tr("确认清空", "Clear"),
        danger: true
      });
      if (!ok) return;
      await api("/v1/admin/logs/clear", { method: "POST", body: "{}" });
      notify(tr("已清空实时请求日志。", "Request logs cleared."));
      await fetchLogs();
    };
    $("livePollLogsBtn").onclick = () => {
      liveLogsPoll = !liveLogsPoll;
      $("livePollLogsBtn").textContent = tr("实时刷新(3s): ", "Live Poll (3s): ") + (liveLogsPoll ? tr("开", "ON") : tr("关", "OFF"));
      notify(liveLogsPoll ? tr("已开启日志实时轮询（每 3 秒）。", "Live log polling enabled (3s).") : tr("已暂停日志实时轮询。", "Live log polling paused."));
    };

    setInterval(() => {
      if (liveLogsPoll && $("appShell").style.display !== "none" && (activeTab === "logs" || openTraceId)) {
        fetchLogs();
      }
    }, 3000);

    setInterval(async () => {
      if (document.hidden || $("appShell").style.display === "none") return;
      try {
        const o = await api("/v1/admin/overview?range=" + ovRange);
        if (o && Array.isArray(o.keyPool)) {
          updateTopbarRealtime(o.keyPool);
          if (activeTab === "overview") {
            renderOverview(o);
          } else if (activeTab === "credentials" && typeof renderCredentialsTable === "function") {
            poolSlotsCache = o.keyPool;
            renderCredentialsTable();
          }
        }
      } catch (_) {}
    }, 5000);

    // ==================== MODEL ACCESS CONTROL ====================
    function getFilteredModels() {
      const kw = ($("modelSearchInput") ? $("modelSearchInput").value : "").trim().toLowerCase();
      return modelsCatalogCache.filter((m) => {
        if (kw && !(m.id.toLowerCase().includes(kw) || (m.displayName || "").toLowerCase().includes(kw))) return false;
        return true;
      });
    }

    function modelRoleLabel(id) {
      if (id === "quick-fast") return tr("轻量极速 · 日常问答", "Fast · Everyday tasks");
      if (id === "quick-balanced") return tr("均衡主力 · 代码与通用", "Balanced · Coding & general");
      if (id === "quick-balanced-think") return tr("均衡主力 · 深度思考", "Balanced · Deep thinking");
      if (id === "quick-smart") return tr("旗舰推理 · 复杂任务", "Flagship · Complex reasoning");
      if (id === "quick-smart-think") return tr("旗舰推理 · 深度思考", "Flagship · Deep thinking");
      if (id === "quick-advanced") return tr("高级工作流 · 需高阶权限", "Advanced · Paid tier");
      return "—";
    }

    function renderModelsTable() {
      const filtered = getFilteredModels();
      const enabledTotal = modelsCatalogCache.filter((m) => m.enabled).length;
      $("navModelCount").textContent = enabledTotal + "/" + modelsCatalogCache.length;
      $("modelSelSummary").textContent = tr("已勾选 ", "") + selectedModelIds.size + tr(" 项 (当前显示 ", " selected (showing ") + filtered.length + tr(" 项)", ")");

      $("modelSelectAllCb").checked = filtered.length > 0 && filtered.every((m) => selectedModelIds.has(m.id));

      $("modelsManageBody").innerHTML = filtered.length ? filtered.map((m) => {
        const checked = selectedModelIds.has(m.id) ? "checked" : "";
        const paramsStr = (m.parameters || []).length ? m.parameters.join(", ") : "—";
        return '<tr class="' + (!m.enabled ? 'row-disabled' : '') + '">' +
          '<td><input type="checkbox" ' + checked + ' data-change="toggleModelSelect" data-arg="' + esc(m.id) + '" /></td>' +
          '<td><label class="switch"><input type="checkbox" ' + (m.enabled ? 'checked' : '') + ' data-change="toggleSingleModel" data-arg="' + esc(m.id) + '" /><span class="slider"></span></label></td>' +
          '<td class="mono" style="font-weight:500;">' + esc(m.id) + '</td>' +
          '<td>' + esc(m.displayName) + '</td>' +
          '<td style="color:var(--fg-muted);font-size:12px;">' + esc(modelRoleLabel(m.id)) + '</td>' +
          '<td class="mono" style="color:var(--fg-muted);">' + esc(paramsStr) + '</td>' +
        '</tr>';
      }).join("") : '<tr><td colspan="6" style="text-align:center;color:var(--fg-muted);padding:24px;">' + esc(tr("无匹配模型", "No matching models")) + '</td></tr>';
    }

    function syncPgModelOptions() {
      const pgSel = $("pgModel");
      if (!pgSel || !modelsCatalogCache.length) return;
      const enabledModels = modelsCatalogCache.filter((m) => m.enabled);
      const list = enabledModels.length ? enabledModels : modelsCatalogCache;
      const prev = pgSel.value;
      pgSel.innerHTML = list.map((m) => '<option value="' + esc(m.id) + '">' + esc(m.id) + '</option>').join("");
      pgSel.value = list.some((m) => m.id === prev) ? prev : list[0].id;
      syncSelectUi(pgSel);
    }

    async function loadModelsCatalog(showToast = false) {
      $("refreshModelsBtn").disabled = true;
      $("refreshModelsBtn").textContent = tr("加载中...", "Loading...");
      try {
        const res = await api("/v1/admin/models");
        modelsCatalogCache = res.models || [];
        renderModelsTable();
        syncPgModelOptions();
        if (showToast) {
          notify(tr("已刷新上游模型目录（共 " + modelsCatalogCache.length + " 个模型）。", "Refreshed model catalog (" + modelsCatalogCache.length + " models)."));
        }
      } catch (e) {
        notify(tr("加载模型目录失败: ", "Failed to load catalog: ") + e.message, true);
      } finally {
        $("refreshModelsBtn").disabled = false;
        $("refreshModelsBtn").textContent = tr("刷新上游模型目录", "Refresh Catalog");
      }
    }

    window.toggleModelSelect = (id, checked) => {
      if (checked) selectedModelIds.add(id);
      else selectedModelIds.delete(id);
      renderModelsTable();
    };

    $("modelSelectAllCb").onchange = (ev) => {
      const checked = ev.target.checked;
      getFilteredModels().forEach((m) => {
        if (checked) selectedModelIds.add(m.id);
        else selectedModelIds.delete(m.id);
      });
      renderModelsTable();
    };

    $("modelSearchInput").oninput = renderModelsTable;
    $("refreshModelsBtn").onclick = () => void loadModelsCatalog(true);

    async function runModelBatch(action, modelsList, msg) {
      try {
        await api("/v1/admin/models/batch", {
          method: "POST",
          body: JSON.stringify({
            action,
            models: modelsList,
            allCatalogIds: modelsCatalogCache.map((m) => m.id)
          })
        });
        await loadModelsCatalog();
        if (msg) notify(msg);
      } catch (e) { notify(e.message, true); }
    }

    window.toggleSingleModel = (id, enabled) => {
      runModelBatch(enabled ? "enable" : "disable", [id], enabled ? tr("已启用模型: ", "Enabled model: ") + id : tr("已禁用模型: ", "Disabled model: ") + id);
    };

    $("batchEnableBtn").onclick = async () => {
      if (!selectedModelIds.size) return notify(tr("请先勾选要操作的模型。", "Select at least one model first."), true);
      const ok = await uiConfirm({
        title: tr("批量启用模型", "Enable Selected Models"),
        desc: tr("确认批量启用已勾选的 " + selectedModelIds.size + " 个对外开放模型吗？", "Enable " + selectedModelIds.size + " selected model(s) for API clients?"),
        okText: tr("确认启用", "Enable")
      });
      if (!ok) return;
      runModelBatch("enable", [...selectedModelIds], tr("已批量启用 ", "Enabled ") + selectedModelIds.size + tr(" 个模型。", " models."));
    };
    $("batchDisableBtn").onclick = async () => {
      if (!selectedModelIds.size) return notify(tr("请先勾选要操作的模型。", "Select at least one model first."), true);
      const ok = await uiConfirm({
        title: tr("批量禁用模型", "Disable Selected Models"),
        desc: tr("确认批量禁用已勾选的 " + selectedModelIds.size + " 个模型吗？禁用后客户端调用这些模型将被拒绝。", "Disable " + selectedModelIds.size + " selected model(s)? Clients requesting them will be rejected."),
        okText: tr("确认禁用", "Disable"),
        danger: true
      });
      if (!ok) return;
      runModelBatch("disable", [...selectedModelIds], tr("已批量禁用 ", "Disabled ") + selectedModelIds.size + tr(" 个模型。", " models."));
    };
    $("batchWhitelistBtn").onclick = async () => {
      if (!selectedModelIds.size) return notify(tr("请先勾选要保留启用的白名单模型。", "Select models for the whitelist first."), true);
      const ok = await uiConfirm({
        title: tr("应用模型白名单", "Apply Model Whitelist"),
        desc: tr("确定仅保留已勾选的 " + selectedModelIds.size + " 个模型对外开放，并禁用其余所有模型吗？", "Keep only the " + selectedModelIds.size + " selected models enabled and disable all others?"),
        okText: tr("确认应用", "Apply")
      });
      if (!ok) return;
      runModelBatch("set_only_enabled", [...selectedModelIds], tr("已应用白名单模式，仅开放勾选的 ", "Whitelist applied: ") + selectedModelIds.size + tr(" 个模型。", " models enabled."));
    };
    $("batchEnableAllBtn").onclick = async () => {
      const ok = await uiConfirm({
        title: tr("全部恢复启用", "Enable All Models"),
        desc: tr("确认将所有上游模型恢复为对外开放状态吗？", "Re-enable all upstream models for API clients?"),
        okText: tr("确认恢复", "Enable All")
      });
      if (!ok) return;
      runModelBatch("enable_all", [], tr("已恢复启用全部模型。", "All models enabled."));
    };

    // ==================== CLIENT GATEWAY SUB-KEYS MANAGEMENT ====================
    let selectedCkConnectId = "";
    let activeCkConnectTab = "share";
    const ckRevealedCache = {};

    window.setCkConnectTab = (tab) => {
      activeCkConnectTab = tab || "share";
      document.querySelectorAll("#ckConnectSeg button").forEach((b) => b.classList.toggle("active", b.dataset.arg === activeCkConnectTab));
      if ($("ckPaneShare")) $("ckPaneShare").style.display = activeCkConnectTab === "share" ? "flex" : "none";
      if ($("ckPaneOpenai")) $("ckPaneOpenai").style.display = activeCkConnectTab === "openai" ? "flex" : "none";
      if ($("ckPaneAnthropic")) $("ckPaneAnthropic").style.display = activeCkConnectTab === "anthropic" ? "flex" : "none";
      if ($("ckPaneTest")) $("ckPaneTest").style.display = activeCkConnectTab === "test" ? "flex" : "none";
    };

    function renderCkConnectSnippets(ck, rawToken) {
      const originBase = location.origin + basePath;
      const keyStr = rawToken || tr("<请先创建或选择一把子密钥>", "<SELECT_OR_CREATE_SUB_KEY>");
      const allowedList = ck && !ck.allowAllModels && (ck.allowedModels || []).length
        ? ck.allowedModels
        : ["quick-fast", "quick-balanced", "quick-balanced-think", "quick-smart", "quick-smart-think"];
      const sampleModel = allowedList[0] || "quick-balanced";
      if ($("ckConnectTitle")) {
        $("ckConnectTitle").textContent = ck
          ? tr("快捷接入与在线测试 · 当前密钥：", "Quick Connect & Test · ") + ck.name
          : tr("快捷接入、分享与在线测试", "Quick Connect, Share & Test");
      }
      if ($("snippetShare")) {
        $("snippetShare").textContent =
          tr("接口地址 (Base URL): ", "Base URL: ") + originBase + "/v1\\n" +
          "API Key: " + keyStr + "\\n" +
          tr("可用模型: ", "Models: ") + allowedList.join(" | ");
      }
      if ($("snippetOpenai")) {
        $("snippetOpenai").textContent =
          "Base URL: " + originBase + "/v1\\n" +
          "API Key : " + keyStr + "\\n\\n" +
          "curl " + originBase + "/v1/chat/completions \\\\\\n" +
          "  -H \\\"Authorization: Bearer " + keyStr + "\\\" \\\\\\n" +
          "  -H \\\"Content-Type: application/json\\\" \\\\\\n" +
          "  -d '{\\\"model\\\":\\\"" + sampleModel + "\\\",\\\"messages\\\":[{\\\"role\\\":\\\"user\\\",\\\"content\\\":\\\"Hello\\\"}]}'";
      }
      if ($("snippetClaude")) {
        $("snippetClaude").textContent =
          "export ANTHROPIC_BASE_URL=\\\"" + originBase + "\\\"\\n" +
          "export ANTHROPIC_AUTH_TOKEN=\\\"" + keyStr + "\\\"\\n" +
          "export ANTHROPIC_API_KEY=\\\"" + keyStr + "\\\"\\n\\n" +
          "curl " + originBase + "/v1/messages \\\\\\n" +
          "  -H \\\"x-api-key: " + keyStr + "\\\" \\\\\\n" +
          "  -H \\\"anthropic-version: 2023-06-01\\\" \\\\\\n" +
          "  -H \\\"content-type: application/json\\\" \\\\\\n" +
          "  -d '{\\\"model\\\":\\\"" + sampleModel + "\\\",\\\"max_tokens\\\":512,\\\"messages\\\":[{\\\"role\\\":\\\"user\\\",\\\"content\\\":\\\"Hello\\\"}]}'";
      }
    }

    window.selectCkForConnect = async (id, showToast = true) => {
      const found = clientKeysCache.find((k) => k.id === id);
      if (!found) {
        renderCkConnectSnippets(null, "");
        return;
      }
      selectedCkConnectId = id;
      renderClientKeysTable();
      try {
        if (!ckRevealedCache[id]) {
          const res = await api("/v1/admin/client-keys/" + id + "/reveal");
          ckRevealedCache[id] = res.token;
        }
        renderCkConnectSnippets(found, ckRevealedCache[id]);
        if (showToast) {
          notify(tr("已将密钥 「" + found.name + "」 的真实地址与 Key 填入下方接入示例。", "Loaded real URL & key for '" + found.name + "' into connect snippets."));
          if ($("ckConnectPanel")) $("ckConnectPanel").scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      } catch (e) {
        if (showToast) notify(e.message, true);
      }
    };

    async function loadClientKeys() {
      try {
        const res = await api("/v1/admin/client-keys");
        clientKeysCache = res.clientKeys || [];
        if (Array.isArray(res.groups)) {
          accountGroupsCache = res.groups;
          syncGroupDropdowns();
        }
        $("navClientKeyCount").textContent = clientKeysCache.length;
        renderClientKeysTable();
        const curExists = clientKeysCache.some((k) => k.id === selectedCkConnectId);
        if (!curExists && clientKeysCache.length > 0) {
          const preferred = clientKeysCache.find((k) => k.enabled) || clientKeysCache[0];
          void window.selectCkForConnect(preferred.id, false);
        } else if (curExists) {
          const found = clientKeysCache.find((k) => k.id === selectedCkConnectId);
          renderCkConnectSnippets(found, ckRevealedCache[selectedCkConnectId] || "");
        } else {
          renderCkConnectSnippets(null, "");
        }
      } catch (e) { notify(e.message, true); }
    }

    window.copyCkToken = async (id) => {
      try {
        const res = await api("/v1/admin/client-keys/" + id + "/reveal");
        const found = clientKeysCache.find((k) => k.id === id);
        try {
          await navigator.clipboard.writeText(res.token);
          notify(tr("已复制网关密钥 「", "Copied token for '") + (found ? found.name : id) + tr("」 的完整 Token！", "'!"));
        } catch {
          await uiPrompt({
            title: tr("复制完整网关密钥", "Copy Gateway Key"),
            desc: tr("浏览器剪贴板受限，请直接复制下方完整密钥：", "Clipboard restricted. Copy the full token below:"),
            value: res.token,
            okText: tr("关闭", "Close")
          });
        }
      } catch (e) { notify(e.message, true); }
    };

    window.resetCkUsedCount = async (id) => {
      const ok = await uiConfirm({
        title: tr("重置子密钥计数", "Reset Request Counter"),
        desc: tr("确定将该子密钥的已用请求次数归零重置吗？", "Reset used request count to 0 for this sub-key?"),
        okText: tr("确认重置", "Reset")
      });
      if (!ok) return;
      try {
        await api("/v1/admin/client-keys/" + id, {
          method: "PATCH",
          body: JSON.stringify({ resetRequests: true })
        });
        notify(tr("已重置该子密钥的调用次数计数。", "Request counter reset."));
        await loadClientKeys();
      } catch (e) { notify(e.message, true); }
    };

    function toLocalDatetimeInputVal(isoStr) {
      if (!isoStr) return "";
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return "";
      const pad = (n) => String(n).padStart(2, "0");
      return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
    }

    let ckActiveExpDays = 0;
    function syncCkPresetHighlight(explicitPreset) {
      const perIpVal = $("ckPerIpConcInput") ? $("ckPerIpConcInput").value.trim() : "";
      const maxConcVal = $("ckMaxConcInput") ? $("ckMaxConcInput").value.trim() : "";
      const expVal = $("ckExpiresInput") ? $("ckExpiresInput").value.trim() : "";
      const normPerIp = perIpVal === "0" ? "" : perIpVal;
      const normMaxConc = maxConcVal === "0" ? "" : maxConcVal;

      let matchedPreset = explicitPreset || "";
      if (!matchedPreset) {
        if (normPerIp === "" && normMaxConc === "" && expVal === "") matchedPreset = "personal";
        else if (normPerIp === "2" && normMaxConc === "24" && expVal !== "") matchedPreset = "public";
        else if (normPerIp === "4" && normMaxConc === "" && expVal === "") matchedPreset = "team";
      }

      document.querySelectorAll('#clientKeyModal .ck-preset-btn[data-click="applyCkPreset"]').forEach((btn) => {
        const isOn = btn.dataset.arg === matchedPreset;
        btn.classList.toggle("active", isOn);
        btn.setAttribute("aria-pressed", isOn ? "true" : "false");
      });
      document.querySelectorAll('#clientKeyModal button[data-click="setCkPerIpConc"]').forEach((btn) => {
        btn.classList.toggle("active", (btn.dataset.arg || "") === normPerIp);
      });
      document.querySelectorAll('#clientKeyModal button[data-click="setCkMaxConc"]').forEach((btn) => {
        btn.classList.toggle("active", (btn.dataset.arg || "") === normMaxConc);
      });
      document.querySelectorAll('#clientKeyModal button[data-click="setCkExpDays"]').forEach((btn) => {
        const argDays = Number(btn.dataset.arg || "0");
        const isOn = expVal === "" ? argDays === 0 : (ckActiveExpDays > 0 && argDays === ckActiveExpDays);
        btn.classList.toggle("active", isOn);
      });
    }

    window.setCkMaxConc = (v) => {
      $("ckMaxConcInput").value = v === "" ? "" : String(v);
      syncCkPresetHighlight();
    };
    window.setCkTargetCache = (v) => {
      if ($("ckTargetCacheInput")) $("ckTargetCacheInput").value = v === "" ? "" : String(v);
    };
    window.setCkPerIpConc = (v) => {
      if ($("ckPerIpConcInput")) $("ckPerIpConcInput").value = v === "" ? "" : String(v);
      syncCkPresetHighlight();
    };
    window.setCkExpDays = (days) => {
      days = Number(days);
      ckActiveExpDays = days > 0 ? days : 0;
      if (!days) {
        $("ckExpiresInput").value = "";
        syncCkPresetHighlight();
        return;
      }
      const target = new Date(Date.now() + days * 86400 * 1000);
      $("ckExpiresInput").value = toLocalDatetimeInputVal(target.toISOString());
      syncCkPresetHighlight();
    };
    window.applyCkPreset = (kind) => {
      if (kind === "personal") {
        ckActiveExpDays = 0;
        if ($("ckPerIpConcInput")) $("ckPerIpConcInput").value = "";
      if ($("ckStripHiddenInput")) $("ckStripHiddenInput").checked = false;
      if ($("ckTargetCacheInput")) $("ckTargetCacheInput").value = "";
        $("ckMaxConcInput").value = "";
        $("ckExpiresInput").value = "";
      } else if (kind === "public") {
        ckActiveExpDays = 7;
        if ($("ckPerIpConcInput")) $("ckPerIpConcInput").value = "2";
        $("ckMaxConcInput").value = "24";
        const target = new Date(Date.now() + 7 * 86400 * 1000);
        $("ckExpiresInput").value = toLocalDatetimeInputVal(target.toISOString());
      } else if (kind === "team") {
        ckActiveExpDays = 0;
        if ($("ckPerIpConcInput")) $("ckPerIpConcInput").value = "4";
        $("ckMaxConcInput").value = "";
        $("ckExpiresInput").value = "";
      }
      if ($("ckClearLegacyMaxReq") && $("ckLegacyMaxReqRow") && $("ckLegacyMaxReqRow").style.display !== "none") {
        $("ckClearLegacyMaxReq").checked = true;
      }
      syncCkPresetHighlight(kind);
    };
    if ($("ckPerIpConcInput")) $("ckPerIpConcInput").addEventListener("input", () => syncCkPresetHighlight());
    if ($("ckMaxConcInput")) $("ckMaxConcInput").addEventListener("input", () => syncCkPresetHighlight());
    if ($("ckExpiresInput")) $("ckExpiresInput").addEventListener("input", () => { ckActiveExpDays = 0; syncCkPresetHighlight(); });

    function renderClientKeysTable() {
      $("clientKeysBody").innerHTML = clientKeysCache.length ? clientKeysCache.map((k) => {
        const grpInfo = k.accountGroup ? (accountGroupsCache || []).find((g) => g.name === k.accountGroup) : null;
        const grpDegraded = Boolean(k.accountGroup && (!grpInfo || grpInfo.defined === false || grpInfo.healthyAccounts === 0));
        const grpSuffix = grpInfo
          ? (grpInfo.defined === false
            ? tr(" · 已删", " · deleted")
            : grpInfo.healthyAccounts === 0
              ? tr(" · 无可用号", " · 0 healthy")
              : " (" + grpInfo.healthyAccounts + ")")
          : tr(" · 无账号", " · empty");
        const groupBadgeHtml = k.accountGroup
          ? '<div style="margin-top:4px;"><span class="tag ' + (grpDegraded ? 'tag-warn' : 'tag-group') + '" title="' + esc(tr("严格分组隔离：仅调度该分组内账号，绝不跨组或回退全局池", "Strict pool isolation: only schedules accounts in this group")) + '">' + esc(tr("绑定分组: ", "Group: ") + k.accountGroup + grpSuffix) + '</span></div>'
          : '<div style="margin-top:4px;font-size:11px;color:var(--fg-muted);">' + esc(tr("凭证池：全局凭证池", "Pool: Global")) + '</div>';
        const scopeHtml = (k.allowAllModels
          ? '<span class="tag tag-ok">' + esc(tr("跟随全局已启用模型 (不限)", "All enabled models")) + '</span>'
          : ('<div><span class="tag tag-warn">' + esc(tr("仅限指定 " + k.allowedModels.length + " 个模型", k.allowedModels.length + " models allowed")) + '</span>' +
             '<div class="mono" style="font-size:11px;color:var(--fg-muted);margin-top:3px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + esc(k.allowedModels.join(", ")) + '">' +
               esc(k.allowedModels.join(", ")) +
             '</div></div>')) + groupBadgeHtml;

        const st = k.stats || {};
        const reqLimitStr = k.maxRequests != null
          ? (tr('已用 ', 'Used ') + fmt(st.requests) + ' / ' + fmt(k.maxRequests) + tr(' 次', ' reqs'))
          : (tr('累计 ', 'Total ') + fmt(st.requests) + tr(' 次', ' reqs'));
        const expStr = k.expiresAt
          ? (k.isExpired ? (tr('已于 ', 'Expired ') + new Date(k.expiresAt).toLocaleString() + tr(' 过期', '')) : (tr('至 ', 'Until ') + new Date(k.expiresAt).toLocaleString()))
          : tr('永不过期', 'Never expires');

        const limitColor = (k.isExpired || k.isQuotaExhausted) ? 'var(--err)' : 'var(--fg)';
        const rateBadges = [];
        if (k.perIpMaxConcurrent != null) rateBadges.push(tr('单IP≤', 'IP≤') + k.perIpMaxConcurrent + tr('并发', ' conc'));
        if (k.maxConcurrent != null) rateBadges.push(tr('总并发≤', 'Total≤') + k.maxConcurrent);
        if (k.stripHiddenPromptUsage) rateBadges.push(tr('去隐藏提示词', 'Strip Hidden'));
        if (k.targetCacheHitPercent != null) rateBadges.push(tr('稳缓存 ', 'Cache ') + k.targetCacheHitPercent + '%');
        const rateSummaryHtml = rateBadges.length
          ? '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:3px;">' + rateBadges.map((b) => '<span class="tag" style="font-size:10.5px;">' + esc(b) + '</span>').join('') + '</div>'
          : '<div style="font-size:11px;color:var(--fg-muted);">' + esc(tr('并发：不限', 'Concurrency: Unlimited')) + '</div>';
        const limitHtml = '<div style="color:' + limitColor + ';font-size:12px;">' +
          rateSummaryHtml +
          '<div class="mono">' + esc(reqLimitStr) + (k.isQuotaExhausted ? ' <span class="tag" style="color:var(--err);border-color:var(--err);">' + esc(tr('次数耗尽', 'Exhausted')) + '</span>' : '') + '</div>' +
          '<div style="font-size:11px;color:' + (k.isExpired ? 'var(--err)' : 'var(--fg-muted)') + ';">' + esc(expStr) + '</div>' +
        '</div>';

        const lastTime = st.lastUsedAt ? new Date(st.lastUsedAt).toLocaleString() : tr("尚未使用", "Never used");
        const isPicked = k.id === selectedCkConnectId;
        const rowCls = [(!k.enabled || k.isExpired || k.isQuotaExhausted) ? 'row-disabled' : '', isPicked ? 'row-picked' : ''].filter(Boolean).join(' ');
        return '<tr class="' + rowCls + '">' +
          '<td><label class="switch"><input type="checkbox" ' + (k.enabled ? 'checked' : '') + ' data-change="toggleCkEnabled" data-arg="' + esc(k.id) + '" /><span class="slider"></span></label></td>' +
          '<td style="font-weight:500;">' + esc(k.name) + (k.source === 'env' ? ' <span class="tag" style="margin-left:4px;font-size:10px;" title="' + esc(tr('来自 .env 的 GATEWAY_TOKEN；在这里删除即永久撤销，重启不会再生成', 'From GATEWAY_TOKEN in .env; deleting it here revokes it permanently and it will not be re-created on restart')) + '">.env</span>' : '') + (isPicked ? ' <span class="tag tag-ok" style="margin-left:4px;font-size:10px;">' + esc(tr('当前接入', 'Active')) + '</span>' : '') + '</td>' +
          '<td><span class="mono" style="cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px;" title="' + esc(tr('点击在下方回显真实接入示例', 'Click to load real connect snippets below')) + '" data-click="selectCkForConnect" data-arg="' + esc(k.id) + '">' + esc(k.maskedToken) + '</span> <button class="btn-xs" style="margin-left:6px;" data-click="copyCkToken" data-arg="' + esc(k.id) + '">' + esc(tr('复制', 'Copy')) + '</button></td>' +
          '<td>' + scopeHtml + '</td>' +
          '<td>' + limitHtml + '</td>' +
          '<td class="mono" style="font-size:11.5px;"><div>' + esc(tr('入 ', 'In ')) + fmtTok(st.inputTokens) + esc(tr(' / 出 ', ' / Out ')) + fmtTok(st.outputTokens) + '</div><div style="color:var(--fg-muted);">' + esc(lastTime) + '</div></td>' +
          '<td class="ops-cell"><div class="ops-stack">' +
            '<button class="btn-xs" data-click="selectCkForConnect" data-arg="' + esc(k.id) + '">' + esc(tr('接入', 'Connect')) + '</button>' +
            '<button class="btn-xs" data-click="openEditCkModal" data-arg="' + esc(k.id) + '">' + esc(tr('编辑配置', 'Edit')) + '</button>' +
            (k.maxRequests != null && st.requests > 0 ? '<button class="btn-xs" data-click="resetCkUsedCount" data-arg="' + esc(k.id) + '">' + esc(tr('重置次数', 'Reset')) + '</button>' : '') +
            '<button class="btn-xs btn-danger" data-click="deleteCk" data-arg="' + esc(k.id) + '">' + esc(tr('删除', 'Delete')) + '</button>' +
          '</div></td>' +
        '</tr>';
      }).join("") : '<tr><td colspan="7" style="text-align:center;color:var(--fg-muted);padding:24px;">' + esc(tr("暂无网关密钥", "No sub-keys")) + '</td></tr>';
    }

    function renderCkChecklist() {
      const kw = $("ckModelSearch").value.trim().toLowerCase();
      const list = modelsCatalogCache.filter((m) =>
        !kw || m.id.toLowerCase().includes(kw) || (m.displayName || "").toLowerCase().includes(kw)
      );
      $("ckPickedCountLabel").textContent = tr("已选 ", "Picked ") + ckPickedModels.size + " / " + modelsCatalogCache.length;

      $("ckModelsChecklist").innerHTML = list.length ? list.map((m) => {
        const isChecked = ckPickedModels.has(m.id);
        const checkedAttr = isChecked ? "checked" : "";
        return '<label class="ck-card ' + (isChecked ? 'picked' : '') + '">' +
          '<input type="checkbox" style="flex-shrink:0;" ' + checkedAttr + ' data-change="onCkModelTick" data-arg="' + esc(m.id) + '" />' +
          '<div class="ck-card-info">' +
            '<div class="ck-card-id mono" title="' + esc(m.id) + '">' + esc(m.id) + '</div>' +
            '<div class="ck-card-name" title="' + esc(m.displayName) + '">' + esc(m.displayName) + '</div>' +
          '</div>' +
        '</label>';
      }).join("") : '<div style="grid-column:1/-1;color:var(--fg-muted);padding:16px;text-align:center;font-size:12px;">' + esc(tr("无匹配模型", "No matching models")) + '</div>';
    }

    window.onCkModelTick = (id, checked) => {
      if (checked) ckPickedModels.add(id);
      else ckPickedModels.delete(id);
      renderCkChecklist();
    };

    $("ckScopeSelect").onchange = () => {
      $("ckModelsPickerWrap").style.display = $("ckScopeSelect").value === "custom" ? "block" : "none";
      if ($("ckScopeSelect").value === "custom") renderCkChecklist();
    };
    $("ckModelSearch").oninput = renderCkChecklist;
    $("ckPickAllBtn").onclick = () => {
      modelsCatalogCache.forEach((m) => ckPickedModels.add(m.id));
      renderCkChecklist();
    };
    $("ckPickNoneBtn").onclick = () => {
      ckPickedModels.clear();
      renderCkChecklist();
    };

    function renderCkGroupWarn() {
      const box = $("ckGroupWarnBox");
      const sel = $("ckGroupSelect");
      if (!box || !sel) return;
      const gName = (sel.value || "").trim();
      if (!gName) {
        box.style.display = "none";
        box.innerHTML = "";
        return;
      }
      const gInfo = accountGroupsCache.find((g) => g.name === gName);
      if (gInfo && gInfo.defined === false) {
        box.style.display = "block";
        box.innerHTML = '<span class="tag tag-warn">' + esc(tr("⚠ 该分组已被删除，请求将直接返回 503，请切换或解绑分组", "⚠ Group deleted — requests will fail with 503; select another group or unbind")) + '</span>';
      } else if (!gInfo || (gInfo.enabledAccounts || 0) === 0) {
        box.style.display = "block";
        box.innerHTML = '<span class="tag tag-warn">' + esc(tr("⚠ 当前分组内暂无已启用账号，请求将立即返回 503", "⚠ No enabled accounts in this group — requests will fail with 503")) + '</span>';
      } else if ((gInfo.healthyAccounts || 0) === 0) {
        box.style.display = "block";
        box.innerHTML = '<span class="tag tag-warn">' + esc(tr("⚠ 当前分组内暂无健康可用账号（全冷却或耗尽）", "⚠ No healthy accounts currently available in this group")) + '</span>';
      } else {
        box.style.display = "none";
        box.innerHTML = "";
      }
    }
    if ($("ckGroupSelect")) {
      $("ckGroupSelect").onchange = renderCkGroupWarn;
    }

    $("openCreateCkModalBtn").onclick = async () => {
      if (modelsCatalogCache.length === 0) await loadModelsCatalog();
      editingCkId = null;
      $("ckModalTitle").textContent = tr("创建网关子密钥", "Create Client Sub-Key");
      $("ckNameInput").value = "";
      $("ckTokenInput").value = "";
      $("ckMaxConcInput").value = "";
      if ($("ckPerIpConcInput")) $("ckPerIpConcInput").value = "";
      $("ckExpiresInput").value = "";
      if ($("ckLegacyMaxReqRow")) $("ckLegacyMaxReqRow").style.display = "none";
      if ($("ckClearLegacyMaxReq")) $("ckClearLegacyMaxReq").checked = false;
      $("ckTokenFieldWrap").style.display = "block";
      $("ckScopeSelect").value = "all";
      syncSelectUi($("ckScopeSelect"));
      if ($("ckGroupSelect")) {
        syncGroupDropdowns("");
        renderCkGroupWarn();
      }
      ckPickedModels.clear();
      modelsCatalogCache.filter((m) => m.enabled).forEach((m) => ckPickedModels.add(m.id));
      $("ckModelsPickerWrap").style.display = "none";
      renderCkChecklist();
      ckActiveExpDays = 0;
      syncCkPresetHighlight();
      $("clientKeyModal").classList.add("open");
    };

    window.openEditCkModal = async (id) => {
      if (modelsCatalogCache.length === 0) await loadModelsCatalog();
      const found = clientKeysCache.find((k) => k.id === id);
      if (!found) return;
      editingCkId = id;
      $("ckModalTitle").textContent = tr("编辑子密钥配置 · ", "Edit Sub-Key · ") + found.name;
      $("ckNameInput").value = found.name;
      $("ckMaxConcInput").value = found.maxConcurrent != null ? String(found.maxConcurrent) : "";
      if ($("ckPerIpConcInput")) $("ckPerIpConcInput").value = found.perIpMaxConcurrent != null ? String(found.perIpMaxConcurrent) : "";
      if ($("ckStripHiddenInput")) $("ckStripHiddenInput").checked = Boolean(found.stripHiddenPromptUsage);
      if ($("ckTargetCacheInput")) $("ckTargetCacheInput").value = found.targetCacheHitPercent != null ? String(found.targetCacheHitPercent) : "";
      $("ckExpiresInput").value = toLocalDatetimeInputVal(found.expiresAt);
      if ($("ckLegacyMaxReqRow")) {
        if (found.maxRequests != null) {
          $("ckLegacyMaxReqRow").style.display = "flex";
          if ($("ckLegacyMaxReqText")) {
            $("ckLegacyMaxReqText").textContent = tr(
              "旧版次数上限：已用 " + (found.stats?.requests || 0) + " / " + found.maxRequests + " 次",
              "Legacy cap: " + (found.stats?.requests || 0) + " / " + found.maxRequests + " reqs",
            );
          }
          if ($("ckClearLegacyMaxReq")) $("ckClearLegacyMaxReq").checked = false;
        } else {
          $("ckLegacyMaxReqRow").style.display = "none";
          if ($("ckClearLegacyMaxReq")) $("ckClearLegacyMaxReq").checked = false;
        }
      }
      $("ckTokenFieldWrap").style.display = "none";
      $("ckScopeSelect").value = found.allowAllModels ? "all" : "custom";
      syncSelectUi($("ckScopeSelect"));
      if ($("ckGroupSelect")) {
        syncGroupDropdowns(found.accountGroup || "");
        renderCkGroupWarn();
      }
      ckPickedModels.clear();
      (found.allowedModels || []).forEach((m) => ckPickedModels.add(m));
      $("ckModelsPickerWrap").style.display = found.allowAllModels ? "none" : "block";
      renderCkChecklist();
      ckActiveExpDays = 0;
      syncCkPresetHighlight();
      $("clientKeyModal").classList.add("open");
    };

    window.closeCkModal = () => { $("clientKeyModal").classList.remove("open"); };

    $("saveCkModalBtn").onclick = async () => {
      const name = $("ckNameInput").value.trim() || tr("网关子密钥", "Sub-Key");
      const allowAllModels = $("ckScopeSelect").value === "all";
      const allowedModels = [...ckPickedModels];
      const accountGroup = $("ckGroupSelect") ? ($("ckGroupSelect").value.trim() || null) : null;
      const maxConcRaw = $("ckMaxConcInput").value.trim();
      const maxConcurrent = maxConcRaw ? Number(maxConcRaw) : null;
      const perIpConcRaw = $("ckPerIpConcInput") ? $("ckPerIpConcInput").value.trim() : "";
      const perIpMaxConcurrent = perIpConcRaw ? Number(perIpConcRaw) : null;
      const expRaw = $("ckExpiresInput").value.trim();
      const expiresAt = expRaw ? new Date(expRaw).toISOString() : null;
      const stripHiddenPromptUsage = Boolean($("ckStripHiddenInput") && $("ckStripHiddenInput").checked);
      const targetCacheRaw = $("ckTargetCacheInput") ? $("ckTargetCacheInput").value.trim() : "";
      const targetCacheHitPercent = targetCacheRaw !== "" ? Number(targetCacheRaw) : null;

      if (!allowAllModels && allowedModels.length === 0) {
        return notify(tr("自定义模型白名单模式下，请至少勾选 1 个模型。", "Select at least one model under custom allowlist mode."), true);
      }
      $("saveCkModalBtn").disabled = true;
      try {
        if (editingCkId) {
          const clearLegacyCap = Boolean($("ckClearLegacyMaxReq") && $("ckClearLegacyMaxReq").checked);
          await api("/v1/admin/client-keys/" + editingCkId, {
            method: "PATCH",
            body: JSON.stringify({
              name,
              allowAllModels,
              allowedModels,
              accountGroup,
              maxConcurrent,
              perIpMaxConcurrent,
              expiresAt,
              stripHiddenPromptUsage,
              targetCacheHitPercent,
              ...(clearLegacyCap ? { maxRequests: null } : {}),
            })
          });
          notify(tr("已保存密钥 「" + name + "」 的权限与限流配置。", "Saved sub-key '" + name + "'."));
        } else {
          const customToken = $("ckTokenInput").value.trim();
          const created = await api("/v1/admin/client-keys", {
            method: "POST",
            body: JSON.stringify({
              name,
              customToken: customToken || undefined,
              allowAllModels,
              allowedModels,
              accountGroup,
              maxConcurrent,
              perIpMaxConcurrent,
              expiresAt,
              stripHiddenPromptUsage,
              targetCacheHitPercent
            })
          });
          notify(tr("已创建子密钥 「" + name + "」: ", "Created sub-key '" + name + "': ") + created.rawToken);
        }
        closeCkModal();
        await loadClientKeys();
      } catch (e) { notify(e.message, true); }
      finally { $("saveCkModalBtn").disabled = false; }
    };

    window.toggleCkEnabled = async (id, enabled) => {
      try {
        await api("/v1/admin/client-keys/" + id, { method: "PATCH", body: JSON.stringify({ enabled }) });
        notify(enabled ? tr("已启用该网关子密钥。", "Gateway sub-key enabled.") : tr("已停用该网关子密钥。", "Gateway sub-key disabled."));
        await loadClientKeys();
      } catch (e) { notify(e.message, true); await loadClientKeys(); }
    };

    window.deleteCk = async (id) => {
      const target = clientKeysCache.find((k) => k.id === id);
      const fromEnv = !!target && target.source === 'env';
      const ok = await uiConfirm({
        title: tr("删除网关子密钥", "Delete Gateway Sub-Key"),
        desc: fromEnv
          ? tr("该密钥来自 .env 的 GATEWAY_TOKEN。删除后立即失效，且重启不会再自动生成；如需彻底清理，也请从 .env 中移除该令牌。", "This key comes from GATEWAY_TOKEN in .env. Deleting it revokes it immediately and it will NOT be re-created on restart; also remove the token from .env to clean up.")
          : tr("确定删除这把网关子密钥吗？使用该密钥的外部客户端将立即无法访问。", "Delete this sub-key? Clients using it will lose access immediately."),
        okText: tr("确认删除", "Delete"),
        danger: true
      });
      if (!ok) return;
      try {
        await api("/v1/admin/client-keys/" + id, { method: "DELETE" });
        notify(tr("已删除该网关子密钥。", "Gateway sub-key deleted."));
        await loadClientKeys();
      } catch (e) { notify(e.message, true); }
    };

    // ==================== CORE CONSOLE DATA & AUTH ====================
    async function loadConsoleData(querySuffix = "") {
      const syncBtns = Array.from(document.querySelectorAll("[data-sync-quota]"));
      syncBtns.forEach((b) => {
        b.disabled = true;
        b.textContent = querySuffix ? tr("同步中...", "Syncing...") : tr("加载中...", "Loading...");
      });
      try {
        const data = await api(querySuffix ? ("/v1/quota" + querySuffix) : "/v1/usage");
        renderAll(data);
        await Promise.all([fetchLogs(), loadClientKeys(), loadOverview()]);
        if (modelsCatalogCache.length === 0) void loadModelsCatalog();
        return data;
      } catch (e) {
        if ($("appShell").style.display !== "none") notify(e.message, true);
        return null;
      } finally {
        syncBtns.forEach((b) => {
          b.disabled = false;
          if (b.id === "credSyncQuotaBtn") {
            b.textContent = getCredSyncBtnText();
          } else {
            b.textContent = tr("同步最新额度", "Sync Quotas");
          }
        });
      }
    }

    $("loginForm").onsubmit = async (ev) => {
      ev.preventDefault();
      const pwd = $("loginPwdInput").value.trim();
      if (!pwd) return;
      if (isInitialSetupMode) {
        if (pwd.length < 8) {
          $("loginErrText").textContent = tr("管理员密码长度至少为 8 位。", "Admin password must be at least 8 characters.");
          return;
        }
        const pwd2 = ($("loginPwdConfirmInput") ? $("loginPwdConfirmInput").value.trim() : "");
        if (pwd !== pwd2) {
          $("loginErrText").textContent = tr("两次输入的密码不一致。", "Passwords do not match.");
          return;
        }
      }
      $("loginSubmitBtn").disabled = true;
      $("loginErrText").textContent = "";
      try {
        const endpoint = isInitialSetupMode ? "/v1/admin/setup" : "/v1/admin/login";
        const res = await fetch(basePath + endpoint, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-Console-CSRF": "1", "X-Console-Lang": currentLang },
          body: JSON.stringify({ password: pwd })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error((data.error && data.error.message) || tr("密码错误", "Invalid password"));
        if (data.token) {
          sessionBearer = data.token;
          sessionStorage.setItem("cgw_session_bearer", data.token);
        }
        $("loginPwdInput").value = "";
        if ($("loginPwdConfirmInput")) $("loginPwdConfirmInput").value = "";
        applyLoginGateMode(false);
        showConsole();
        await loadConsoleData("");
        void checkAppVersion(false);
      } catch (err) {
        $("loginErrText").textContent = err.message;
      } finally {
        $("loginSubmitBtn").disabled = false;
      }
    };

    $("changePwdBtn").onclick = async () => {
      const next = await uiPrompt({
        title: tr("修改管理员密码", "Change Admin Password"),
        desc: tr("请输入新的后台管理员密码（至少 8 位），保存后立即生效并持久化到服务器 .env。", "Enter a new admin password (min 8 characters)."),
        type: "password",
        placeholder: tr("输入新密码（至少 8 位）", "New password (min 8 chars)"),
        okText: tr("保存新密码", "Update Password")
      });
      if (!next) return;
      if (next.trim().length < 8) {
        notify(tr("新管理密码长度至少为 8 位。", "New admin password must be at least 8 characters."), true);
        return;
      }
      try {
        const res = await api("/v1/admin/password", {
          method: "POST",
          body: JSON.stringify({ newPassword: next })
        });
        if (res.token) {
          sessionBearer = res.token;
          sessionStorage.setItem("cgw_session_bearer", res.token);
        }
        notify(tr("后台管理员密码已修改并持久化保存。", "Admin password updated and saved."));
      } catch (e) { notify(e.message, true); }
    };

    $("logoutBtn").onclick = async () => {
      await fetch(basePath + "/v1/admin/logout", { method: "POST", credentials: "same-origin", headers: { "X-Console-CSRF": "1" } }).catch(() => {});
      sessionBearer = "";
      sessionStorage.removeItem("cgw_session_bearer");
      showLoginGate();
    };

    async function executeQuotaSync(opts = {}) {
      const explicitIds = Array.isArray(opts.explicitIds) ? opts.explicitIds : [];
      const includeDisabled = Boolean(opts.includeDisabled);
      let targetIds;
      if (explicitIds.length > 0) {
        targetIds = explicitIds;
      } else if (includeDisabled) {
        targetIds = poolSlotsCache.map((s) => s.slotId);
      } else {
        targetIds = poolSlotsCache
          .filter((s) => s.enabled || (s.autoDisabledKind === "quota" && !s.authPermanentlyRevoked))
          .map((s) => s.slotId);
      }
      if (!targetIds.length) {
        notify(tr("当前没有符合条件的已启用账号；如需同步停用账号，请点右侧箭头选择「刷新全部账号含停用」。", "No enabled accounts to sync. Use the dropdown arrow to sync all including disabled."), true);
        return;
      }
      targetIds.forEach((id) => busySyncIds.add(id));
      setCredPanelLoading();
      renderCredTable();
      const qs = explicitIds.length > 0
        ? ("?force=1&slotIds=" + encodeURIComponent(explicitIds.join(",")))
        : (includeDisabled ? "?force=1&includeDisabled=1" : "?force=1");
      try {
        const data = await loadConsoleData(qs);
        if (!data) return;
        const accounts = Array.isArray(data.accounts) ? data.accounts : [];
        const okCount = accounts.filter((a) => a.status === "ok").length;
        const failed = accounts.filter((a) => a.status !== "ok");
        if (failed.length === 0) {
          notify(tr("同步成功：共 " + okCount + " 个账号已更新最新额度与云端会话。", "Synced " + okCount + " account(s) successfully."));
        } else {
          const firstErr = String(failed[0].error || tr("未知错误", "Unknown error")).slice(0, 120);
          notify(
            tr(
              "同步完成：成功 " + okCount + " 个，失败 " + failed.length + " 个（" + firstErr + "）",
              "Sync finished: " + okCount + " ok, " + failed.length + " failed (" + firstErr + ")"
            ),
            true
          );
        }
      } finally {
        targetIds.forEach((id) => busySyncIds.delete(id));
        setCredPanelLoading();
        renderCredTable();
      }
    }

    document.querySelectorAll("[data-sync-quota]").forEach((b) => {
      b.onclick = async () => {
        const isCredBtn = b.id === "credSyncQuotaBtn";
        const selIds = isCredBtn ? [...selectedCredIds] : [];
        const filterActive = isCredBtn && selIds.length === 0 && isCredFilterActive();
        const filteredIds = filterActive ? getFilteredCreds().map((s) => s.slotId) : [];
        if (filterActive && filteredIds.length === 0) {
          notify(tr("当前筛选结果为空，没有可同步的凭证。", "No matching credentials to sync."), true);
          return;
        }
        const explicitIds = selIds.length > 0 ? selIds : (filterActive ? filteredIds : []);
        await executeQuotaSync({ explicitIds, includeDisabled: false });
      };
    });
    if ($("credSyncEnabledOnlyBtn")) {
      $("credSyncEnabledOnlyBtn").onclick = () => {
        closeCredSyncMenu();
        void executeQuotaSync({ includeDisabled: false });
      };
    }
    if ($("credSyncAllIncludeDisabledBtn")) {
      $("credSyncAllIncludeDisabledBtn").onclick = () => {
        closeCredSyncMenu();
        void executeQuotaSync({ includeDisabled: true });
      };
    }

    window.toggleKey = async (slotId, enabled) => {
      try {
        await api("/v1/admin/keys/" + slotId, { method: "PATCH", body: JSON.stringify({ enabled }) });
        notify(enabled ? tr("已启用该凭证。", "Credential enabled.") : tr("已停用该凭证。", "Credential disabled."));
        await loadConsoleData(enabled ? "?force=1" : "");
      } catch (e) { notify(e.message, true); await loadConsoleData(""); }
    };

    window.editGroup = async (slotId, cur) => {
      const next = await openAssignGroupPicker({
        title: tr("设置账号分组", "Assign Account Group"),
        desc: tr("选择目标分组、移回未分组全局池，或直接新建分组。", "Choose a target group, move back to the global pool, or create a new group."),
        currentGroup: cur || "",
        okText: tr("保存分组", "Save"),
      });
      if (next === null) return;
      try {
        const targetGroup = next.trim() || null;
        const r = await api("/v1/admin/keys/" + slotId, { method: "PATCH", body: JSON.stringify({ group: targetGroup }) });
        if (Array.isArray(r.groups)) { accountGroupsCache = r.groups; syncGroupDropdowns(); }
        notify(targetGroup ? tr("已归入分组「" + targetGroup + "」。", "Assigned to group '" + targetGroup + "'.") : tr("已移回未分组。", "Removed from group."));
        await loadConsoleData("");
      } catch (e) { notify(e.message, true); }
    };

    window.editLabel = async (slotId, cur) => {
      const next = await uiPrompt({
        title: tr("修改凭证备注", "Edit Credential Label"),
        desc: tr("为该账号设置易于区分的备注名称（留空则清除自定义备注）。", "Set a custom label for this account (leave blank to clear)."),
        value: cur || "",
        placeholder: tr("例如：主力 Pro 1号", "e.g. Primary Pro #1"),
        okText: tr("保存备注", "Save")
      });
      if (next === null) return;
      try {
        await api("/v1/admin/keys/" + slotId, { method: "PATCH", body: JSON.stringify({ label: next }) });
        notify(tr("凭证备注已更新。", "Credential label updated."));
        await loadConsoleData("");
      } catch (e) { notify(e.message, true); }
    };

    window.syncOneQuota = async (slotId) => {
      if (!slotId || busySyncIds.has(slotId)) return;
      busySyncIds.add(slotId);
      setCredPanelLoading();
      renderCredTable();
      try {
        const data = await loadConsoleData("?force=1&slotIds=" + encodeURIComponent(slotId));
        if (!data) return;
        const report = Array.isArray(data.accounts) ? data.accounts[0] : undefined;
        if (report && report.status === "ok") {
          const slotList = Array.isArray(data.keyPool)
            ? data.keyPool
            : data.keyPool && Array.isArray(data.keyPool.slots)
              ? data.keyPool.slots
              : poolSlotsCache;
          const slot = slotList.find((s) => s.slotId === slotId);
          const q = slot && slot.quota ? slot.quota : null;
          const mPct = q && q.premiumApiPool && q.premiumApiPool.usedPercent != null
            ? Number(q.premiumApiPool.usedPercent).toFixed(1) + "%"
            : null;
          const sPct = q && q.sessionPool && q.sessionPool.usedPercent != null
            ? Math.round(Number(q.sessionPool.usedPercent)) + "%"
            : null;
          const summary = [
            mPct ? tr("月度已用 " + mPct, "Monthly " + mPct) : null,
            sPct ? tr("短时 " + sPct, "5h " + sPct) : null
          ].filter(Boolean).join(" · ");
          notify(summary ? tr("已刷新额度：", "Quota refreshed: ") + summary : tr("已刷新该账号额度。", "Account quota refreshed."));
        } else {
          const reason = String((report && report.error) || tr("未知错误", "Unknown error")).slice(0, 120);
          notify(tr("刷新该账号额度失败：", "Failed to refresh account quota: ") + reason, true);
        }
      } catch (e) {
        notify(e.message, true);
      } finally {
        busySyncIds.delete(slotId);
        setCredPanelLoading();
        renderCredTable();
      }
    };

    window.recheckKey = async (slotId) => {
      try {
        const r = await api("/v1/admin/keys/" + slotId + "/recheck", { method: "POST", body: "{}" });
        notify(r.recovered ? tr("重新检测通过，已恢复调度。", "Recheck passed; scheduling resumed.") : (tr("重新检测后仍不可用：", "Still unavailable: ") + ((r.slot && r.slot.autoDisabledReason) || tr("请查看状态说明", "Check status"))), !r.recovered);
        await loadConsoleData("?force=1");
      } catch (e) { notify(e.message, true); }
    };

    window.clearKeyCd = async (slotId) => {
      try {
        await api("/v1/admin/keys/" + slotId, { method: "PATCH", body: JSON.stringify({ clearCooldown: true }) });
        notify(tr("已解除该凭证的冷却限制。", "Credential cooldown cleared."));
        await loadConsoleData("");
      } catch (e) { notify(e.message, true); }
    };

    window.editProxy = async (slotId, curMasked) => {
      const val = await uiPrompt({
        title: tr("设置独立出口代理", "Configure Per-Credential Proxy"),
        desc: tr("仅对该凭证生效（支持 http://、https://、socks5:// 以及 ip:port / ip:port:user:pass / user:pass@ip:port 简写），留空确定则清除代理恢复直连。", "Applies only to this credential (supports http/https/socks5 and host:port:user:pass shorthand). Leave empty to clear."),
        value: curMasked && !curMasked.includes("***") ? curMasked : "",
        placeholder: "socks5://user:pass@1.2.3.4:1080 或 1.2.3.4:8080:user:pass",
        okText: tr("保存代理", "Save Proxy")
      });
      if (val === null) return;
      try {
        await api("/v1/admin/keys/" + slotId, { method: "PATCH", body: JSON.stringify({ proxyUrl: val.trim() }) });
        notify(val.trim() ? tr("已更新凭证专属代理。", "Credential proxy updated.") : tr("已清除凭证代理，恢复直连/全局代理。", "Credential proxy cleared."));
        await loadConsoleData("");
      } catch (e) { notify(e.message, true); }
    };

    window.editChatAgent = async (slotId, curAgentId) => {
      let activeBoundId = curAgentId || "";
      const overlay = document.createElement("div");
      overlay.className = "modal-mask open";
      const card = document.createElement("div");
      card.className = "modal-card";
      card.style.maxWidth = "520px";
      card.innerHTML =
        '<div class="panel-hdr">' +
          '<div>' +
            '<h2>' + esc(tr("自定义 Agent 管理", "Custom Agent Manager")) + '</h2>' +
            '<p>' + esc(tr("点击任意卡片即可立即切换并绑定该账号使用的 AWS Quick Agent。", "Click any agent card to switch immediately for this credential.")) + '</p>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<button type="button" class="btn-xs" id="agRefreshBtn">' + esc(tr("刷新", "Refresh")) + '</button>' +
            '<button type="button" class="btn-ghost" id="agCloseBtn" aria-label="Close" style="width:28px;height:28px;padding:0;">✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="modal-body">' +
          '<div id="agListBox" class="ag-list">' +
            '<div style="color:var(--fg-muted);padding:16px;text-align:center;">' + esc(tr("正在从 AWS Quick 拉取该账号的 Agent 列表…", "Loading agents from AWS Quick...")) + '</div>' +
          '</div>' +
          '<details class="ag-adv">' +
            '<summary>' + esc(tr("高级：手动输入或清空 Agent ID", "Advanced: Enter or clear Agent ID manually")) + '</summary>' +
            '<div style="display:flex;gap:8px;align-items:center;margin-top:10px;">' +
              '<input id="agManualInput" type="text" class="mono" style="flex:1;" placeholder="' + esc(tr("输入自定义 Agent ID，留空点保存即恢复默认", "Custom Agent ID (leave empty for default)")) + '" value="' + esc(activeBoundId) + '" />' +
              '<button type="button" id="agSaveBtn">' + esc(tr("保存", "Save")) + '</button>' +
            '</div>' +
          '</details>' +
        '</div>' +
        '<div class="modal-foot">' +
          '<button type="button" id="agCancelBtn">' + esc(tr("关闭", "Close")) + '</button>' +
          '<button type="button" class="btn-solid" id="agEnsureBtn">' + esc(tr("自动查找 / 创建编程 Agent", "Auto-Find / Create Coding Agent")) + '</button>' +
        '</div>';
      overlay.appendChild(card);
      document.body.appendChild(overlay);

      const onKeyDown = (ev) => { if (ev.key === "Escape") close(); };
      const close = () => {
        document.removeEventListener("keydown", onKeyDown);
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      };
      document.addEventListener("keydown", onKeyDown);
      overlay.addEventListener("click", (ev) => { if (ev.target === overlay) close(); });
      card.querySelector("#agCloseBtn").addEventListener("click", close);
      card.querySelector("#agCancelBtn").addEventListener("click", close);

      const listBox = card.querySelector("#agListBox");
      const manualInput = card.querySelector("#agManualInput");
      const ensureBtn = card.querySelector("#agEnsureBtn");
      const refreshBtn = card.querySelector("#agRefreshBtn");
      const saveBtn = card.querySelector("#agSaveBtn");
      let busy = false;

      const bindId = async (agentId, displayName) => {
        if (busy) return;
        busy = true;
        try {
          await api("/v1/admin/keys/" + slotId, { method: "PATCH", body: JSON.stringify({ chatAgentId: agentId }) });
          activeBoundId = agentId;
          manualInput.value = agentId;
          notify(
            agentId
              ? tr("已切换为 ", "Switched to ") + (displayName || agentId)
              : tr("已恢复使用官方默认 Quick Agent。", "Restored official default Quick Agent.")
          );
          close();
          await loadConsoleData("");
        } catch (e) {
          notify(e.message, true);
        } finally {
          busy = false;
        }
      };

      const normAgentShortId = (v) => {
        const s = String(v || "").trim();
        const i = s.lastIndexOf("/");
        return i >= 0 && i < s.length - 1 ? s.slice(i + 1) : s;
      };

      const renderAgents = (agents, boundId) => {
        if (!Array.isArray(agents) || agents.length === 0) {
          listBox.innerHTML = '<div style="color:var(--fg-muted);padding:16px;text-align:center;">' + esc(tr("未查询到自定义 Agent，可点击右下角按钮一键自动创建。", "No agents found. Click Auto-Find / Create below.")) + '</div>';
          return;
        }
        const effectiveBoundShort = normAgentShortId(boundId || window.__globalChatAgentId || "");
        const usingGlobalFallback = !normAgentShortId(boundId) && Boolean(effectiveBoundShort);
        listBox.innerHTML = "";
        agents.forEach((a) => {
          const isSystem = Boolean(a.isSystem);
          const aShort = normAgentShortId(a.shortId || a.agentId);
          const isBound = isSystem
            ? !effectiveBoundShort
            : Boolean(effectiveBoundShort && aShort === effectiveBoundShort);
          const btn = document.createElement("div");
          btn.setAttribute("role", "button");
          btn.tabIndex = isBound ? -1 : 0;
          btn.className = "ag-item" + (isBound ? " active" : "");
          const badgeHtml = isBound
            ? '<span class="ag-pill ok">● ' + esc(usingGlobalFallback ? tr("全局生效", "Global Active") : tr("当前使用", "Active")) + '</span>'
            : '<span class="ag-pill">' + esc(isSystem ? tr("切换默认", "Use Default") : tr("点击选用", "Select")) + '</span>';
          const isLegacyBridgeName = !isSystem && /^quick2api\\b/i.test(String(a.name || "").trim());
          const tagHtml = isSystem
            ? '<span class="ag-pill">' + esc(tr("官方默认", "SYSTEM")) + '</span>'
            : '<span class="ag-pill">' + esc(tr("自定义", "Custom")) + '</span>' +
              (isLegacyBridgeName ? '<span class="ag-pill" style="color:var(--warn);">' + esc(tr("旧版名称 · 建议同步", "Legacy Name")) + '</span>' : '');
          btn.innerHTML =
            '<div style="min-width:0;flex:1;">' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                '<span style="font-weight:600;color:var(--fg);">' + esc(a.name || a.shortId) + '</span>' +
                tagHtml +
              '</div>' +
              '<div class="mono" style="font-size:11px;color:var(--fg-faint);margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(a.shortId || a.agentId) + '</div>' +
              (a.description ? '<div style="font-size:12px;color:var(--fg-muted);margin-top:4px;line-height:1.45;">' + esc(a.description) + '</div>' : '') +
            '</div>' +
            '<div style="flex-shrink:0;display:flex;align-items:center;gap:6px;padding-top:2px;">' +
              (!isSystem ? '<button type="button" class="btn-xs ag-edit-prompt-btn">' + esc(tr("编辑提示词", "Edit Prompt")) + '</button>' : '') +
              badgeHtml +
            '</div>';
          if (!isSystem) {
            const editBtn = btn.querySelector(".ag-edit-prompt-btn");
            if (editBtn) {
              editBtn.addEventListener("click", (ev) => {
                ev.stopPropagation();
                openPromptEditor(a);
              });
            }
          }
          if (!isBound) {
            const pick = () => bindId(isSystem ? "" : (a.shortId || a.agentId), a.name || a.shortId);
            btn.addEventListener("click", pick);
            btn.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pick(); } });
          }
          listBox.appendChild(btn);
        });
      };

      const openPromptEditor = (agent) => {
        const curPrompt = agent.systemPrompt || "";
        const curName = agent.name || "";
        const curDesc = agent.description || "";
        listBox.innerHTML = "";
        const wrap = document.createElement("div");
        wrap.style.cssText = "display:flex;flex-direction:column;gap:10px;";
        wrap.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
            '<div style="font-weight:600;font-size:13px;">' + esc(tr("编辑 Agent 配置：", "Edit Agent: ") + (agent.name || agent.shortId)) + '</div>' +
            '<button type="button" class="btn-xs" id="agApplyTplBtn">' + esc(tr("套用全局模板", "Use Global Template")) + '</button>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr;gap:8px;">' +
            '<div><label class="field-lbl" style="margin-bottom:3px;">' + esc(tr("智能体名称", "Agent Name")) + '</label>' +
            '<input id="agNameInput" type="text" maxlength="120" style="width:100%;" value="' + esc(curName) + '" /></div>' +
            '<div><label class="field-lbl" style="margin-bottom:3px;">' + esc(tr("智能体描述", "Agent Description")) + '</label>' +
            '<input id="agDescInput" type="text" maxlength="500" style="width:100%;" value="' + esc(curDesc) + '" /></div>' +
            '<div><label class="field-lbl" style="margin-bottom:3px;">' + esc(tr("系统指令", "System Instructions")) + '</label>' +
            '<textarea id="agPromptTextarea" rows="5" style="width:100%;resize:vertical;line-height:1.5;">' + esc(curPrompt) + '</textarea></div>' +
          '</div>' +
          '<div style="display:flex;justify-content:flex-end;align-items:center;gap:8px;">' +
            '<button type="button" id="agPromptBackBtn">' + esc(tr("返回列表", "Back")) + '</button>' +
            '<button type="button" class="btn-solid" id="agPromptPublishBtn">' + esc(tr("保存并热发布到 AWS Quick", "Save & Publish")) + '</button>' +
          '</div>';
        listBox.appendChild(wrap);
        const nameInp = wrap.querySelector("#agNameInput");
        const descInp = wrap.querySelector("#agDescInput");
        const ta = wrap.querySelector("#agPromptTextarea");
        wrap.querySelector("#agApplyTplBtn").addEventListener("click", () => {
          ta.value = window.__activeCustomAgentPrompt || window.__defaultCustomAgentPrompt || "";
        });
        wrap.querySelector("#agPromptBackBtn").addEventListener("click", () => fetchAgents());
        const pubBtn = wrap.querySelector("#agPromptPublishBtn");
        pubBtn.addEventListener("click", async () => {
          if (busy) return;
          busy = true;
          pubBtn.disabled = true;
          pubBtn.textContent = tr("发布中…", "Publishing...");
          try {
            const res = await api("/v1/admin/keys/" + slotId + "/agents/update", {
              method: "POST",
              body: JSON.stringify({
                agentId: agent.shortId || agent.agentId,
                name: nameInp.value.trim() || undefined,
                description: descInp.value.trim(),
                instructions: ta.value.trim()
              })
            });
            notify(tr("已热更新并发布该自定义 Agent，该账号热会话已同步刷新。", "Custom agent updated & published; warm sessions refreshed."));
            busy = false;
            renderAgents(res.agents || [], activeBoundId);
            await loadConsoleData("");
          } catch (e) {
            notify(e.message, true);
            pubBtn.disabled = false;
            pubBtn.textContent = tr("保存并热发布到 AWS Quick", "Save & Publish");
            busy = false;
          }
        });
      };

      const fetchAgents = async () => {
        refreshBtn.disabled = true;
        listBox.innerHTML = '<div style="color:var(--fg-muted);padding:16px;text-align:center;">' + esc(tr("正在拉取账号 Agent 列表…", "Loading agents...")) + '</div>';
        try {
          const data = await api("/v1/admin/keys/" + slotId + "/agents");
          activeBoundId = data.boundAgentId !== undefined ? data.boundAgentId : activeBoundId;
          manualInput.value = activeBoundId;
          renderAgents(data.agents || [], activeBoundId);
        } catch (e) {
          listBox.innerHTML = '<div style="color:var(--err);padding:14px;text-align:center;">' + esc(tr("拉取失败：", "Load failed: ") + (e.message || e)) + '</div>';
        } finally {
          refreshBtn.disabled = false;
        }
      };

      refreshBtn.addEventListener("click", fetchAgents);
      ensureBtn.addEventListener("click", async () => {
        if (busy) return;
        busy = true;
        ensureBtn.disabled = true;
        const origText = ensureBtn.textContent;
        ensureBtn.textContent = tr("处理中…", "Working...");
        try {
          const data = await api("/v1/admin/keys/" + slotId + "/agents/ensure", {
            method: "POST",
            body: JSON.stringify({ upgrade: true })
          });
          const actMsg = data.action === "upgraded"
            ? tr("已升级并绑定标准 Coding Assistant: ", "Upgraded & bound Coding Assistant: ")
            : data.action === "created"
              ? tr("已新建并绑定 Coding Assistant: ", "Created & bound Coding Assistant: ")
              : tr("已校验绑定最新 Coding Assistant: ", "Verified Coding Assistant: ");
          notify(actMsg + data.chatAgentId);
          close();
          await loadConsoleData("");
        } catch (e) {
          notify(e.message, true);
          ensureBtn.disabled = false;
          ensureBtn.textContent = origText;
          busy = false;
        }
      });
      saveBtn.addEventListener("click", () => bindId(manualInput.value.trim(), ""));
      manualInput.addEventListener("keydown", (ev) => { if (ev.key === "Enter") bindId(manualInput.value.trim(), ""); });
      await fetchAgents();
    };

    window.deleteKey = async (slotId) => {
      const ok = await uiConfirm({
        title: tr("移除 AWS Quick 凭证", "Remove Credential"),
        desc: tr("确认从网关移除该 AWS Quick 凭证吗？移除后可随时重新授权或导入。", "Remove this AWS Quick credential from the pool?"),
        okText: tr("确认移除", "Remove"),
        danger: true
      });
      if (!ok) return;
      try {
        await api("/v1/admin/keys/" + slotId, { method: "DELETE" });
        notify(tr("已移除该凭证。", "Credential removed."));
        await loadConsoleData("");
      } catch (e) { notify(e.message, true); }
    };

    let activeAddMode = "oauth";
    function switchAddMode(mode) {
      activeAddMode = mode === "curl" || mode === "batch" ? mode : "oauth";
      const isOAuth = activeAddMode === "oauth";
      const isCurl = activeAddMode === "curl";
      const isBatch = activeAddMode === "batch";
      if ($("addPaneOAuth")) $("addPaneOAuth").style.display = isOAuth ? "flex" : "none";
      if ($("addPaneCurl")) $("addPaneCurl").style.display = isCurl ? "flex" : "none";
      if ($("addPaneBatch")) $("addPaneBatch").style.display = isBatch ? "flex" : "none";
      if ($("addMoreOptionsWrap")) $("addMoreOptionsWrap").style.display = isBatch ? "none" : "flex";
      if ($("addMoreOptionsSummary")) {
        $("addMoreOptionsSummary").textContent = isOAuth
          ? tr("更多选项（分组 / 独立代理 / 初始状态 / 企业工作区）", "More options (Group / Proxy / Status / Enterprise)")
          : tr("更多选项（分组 / 独立代理 / 初始状态）", "More options (Group / Proxy / Status)");
      }
      if ($("oauthAccountTypeRow")) $("oauthAccountTypeRow").style.display = isOAuth ? "block" : "none";
      if ($("oauthEnterpriseFields")) {
        const isEnt = isOAuth && $("oauthAccountTypeSelect") && $("oauthAccountTypeSelect").value === "enterprise";
        $("oauthEnterpriseFields").style.display = isEnt ? "flex" : "none";
      }
      if ($("confirmAddKeyBtn")) {
        $("confirmAddKeyBtn").style.display = isOAuth ? "none" : "inline-flex";
        $("confirmAddKeyBtn").textContent = isBatch
          ? tr("确认批量导入并同步额度", "Batch Import & Sync")
          : tr("确认导入并同步额度", "Import & Sync");
      }
      if ($("addTabOAuth")) $("addTabOAuth").className = "seg-tab" + (isOAuth ? " active" : "");
      if ($("addTabCurl")) $("addTabCurl").className = "seg-tab" + (isCurl ? " active" : "");
      if ($("addTabBatch")) $("addTabBatch").className = "seg-tab" + (isBatch ? " active" : "");
    }
    if ($("oauthAccountTypeSelect")) {
      $("oauthAccountTypeSelect").onchange = () => {
        const isEnt = $("oauthAccountTypeSelect").value === "enterprise";
        if ($("oauthEnterpriseFields")) $("oauthEnterpriseFields").style.display = isEnt ? "flex" : "none";
      };
    }
    if ($("addTabOAuth")) $("addTabOAuth").onclick = () => switchAddMode("oauth");
    if ($("addTabCurl")) $("addTabCurl").onclick = () => { switchAddMode("curl"); if ($("modalKeysInput")) $("modalKeysInput").focus(); };
    if ($("addTabBatch")) $("addTabBatch").onclick = () => { switchAddMode("batch"); if ($("modalBatchJsonInput")) $("modalBatchJsonInput").focus(); };
    let currentDiscoveryUrl = "";
    let currentOAuthAuthUrl = "";
    function setOAuthWizardStep(step, summaryHint) {
      const isStep2 = step === 2;
      if ($("oauthStep1Card")) $("oauthStep1Card").style.display = isStep2 ? "none" : "flex";
      if ($("oauthStep2Wrap")) $("oauthStep2Wrap").style.display = isStep2 ? "flex" : "none";
      if ($("oauthStepPill1")) $("oauthStepPill1").className = "oauth-step-pill " + (isStep2 ? "done" : "active");
      if ($("oauthStepNum1")) $("oauthStepNum1").textContent = isStep2 ? "✓" : "1";
      if ($("oauthStepLine")) $("oauthStepLine").className = "oauth-step-line" + (isStep2 ? " done" : "");
      if ($("oauthStepPill2")) $("oauthStepPill2").className = "oauth-step-pill" + (isStep2 ? " active" : "");
      if (isStep2 && $("oauthStep1SummaryText")) {
        $("oauthStep1SummaryText").textContent = summaryHint
          ? tr("第 1 步已完成 · ", "Step 1 done · ") + summaryHint
          : tr("第 1 步已完成", "Step 1 done");
      }
    }
    function goBackToOAuthStep1() {
      stopOAuthPoll();
      activeOAuthFlowId = "";
      currentOAuthAuthUrl = "";
      if ($("oauthCallbackInput")) $("oauthCallbackInput").value = "";
      if ($("oauthStatusText")) $("oauthStatusText").textContent = "";
      setOAuthWizardStep(1);
      void refreshOAuthDiscoveryUrl();
    }
    async function copyPlainText(text) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        try {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          const ok = document.execCommand("copy");
          document.body.removeChild(ta);
          return ok;
        } catch {
          return false;
        }
      }
    }
    async function refreshOAuthDiscoveryUrl() {
      try {
        const d = await api("/v1/admin/oauth/discovery-url");
        currentDiscoveryUrl = d.discoveryUrl || "";
      } catch {}
    }
    if ($("oauthDiscoveryCopyBtn")) {
      $("oauthDiscoveryCopyBtn").onclick = async () => {
        if (!currentDiscoveryUrl) await refreshOAuthDiscoveryUrl();
        if (!currentDiscoveryUrl) {
          notify(tr("识别链接尚未就绪，请稍后重试。", "Discovery URL not ready, please retry."), true);
          return;
        }
        const btn = $("oauthDiscoveryCopyBtn");
        const copied = await copyPlainText(currentDiscoveryUrl);
        if (copied) {
          btn.textContent = tr("✓ 已复制第 1 步链接", "✓ Step 1 URL Copied");
          notify(tr("已复制第 1 步识别链接，请到已登录该账号的浏览器窗口打开。", "Step 1 URL copied. Open it in your signed-in browser."));
          setTimeout(() => {
            btn.textContent = tr("复制第 1 步链接（识别账号）", "Copy Step 1 URL (Identify Account)");
          }, 2200);
        } else {
          notify(tr("剪贴板复制失败，请检查浏览器权限。", "Clipboard copy failed. Check browser permissions."), true);
        }
      };
    }
    if ($("oauthResetStepBtn")) $("oauthResetStepBtn").onclick = goBackToOAuthStep1;
    if ($("oauthStepPill1")) {
      $("oauthStepPill1").onclick = () => {
        if ($("oauthStepPill1").classList.contains("done")) goBackToOAuthStep1();
      };
    }

    function openAddModalWithDefaults(prefill = {}) {
      if ($("oauthAccountTypeSelect")) {
        $("oauthAccountTypeSelect").value = "personal";
        syncSelectUi($("oauthAccountTypeSelect"));
      }
      switchAddMode(prefill.mode || "oauth");
      const savedIssuer = localStorage.getItem("aq_oauth_issuer") || "";
      const savedWsHost = localStorage.getItem("aq_oauth_wshost") || "";
      if ($("oauthIssuerInput")) $("oauthIssuerInput").value = savedIssuer;
      if ($("oauthWsHostInput")) $("oauthWsHostInput").value = savedWsHost;
      if ($("modalLabelInput")) $("modalLabelInput").value = prefill.label || "";
      if ($("modalProxyInput")) $("modalProxyInput").value = prefill.proxyUrl || "";
      if ($("modalChatAgentInput")) $("modalChatAgentInput").value = prefill.chatAgentId || "";
      if ($("modalGroupSelect")) {
        $("modalGroupSelect").value = prefill.group || "";
        syncSelectUi($("modalGroupSelect"));
      }
      if ($("modalEnabledSelect")) {
        $("modalEnabledSelect").value = prefill.enabled === false ? "false" : "true";
        syncSelectUi($("modalEnabledSelect"));
      }
      if ($("oauthDiscoveryCallbackInput")) $("oauthDiscoveryCallbackInput").value = "";
      if ($("oauthCallbackInput")) $("oauthCallbackInput").value = "";
      if ($("oauthStatusText")) $("oauthStatusText").textContent = prefill.hint || "";
      if ($("addMoreOptions")) $("addMoreOptions").open = Boolean(prefill.expandMore);
      stopOAuthPoll();
      activeOAuthFlowId = "";
      currentOAuthAuthUrl = "";
      setOAuthWizardStep(1);
      void refreshOAuthDiscoveryUrl();
      $("addModal").classList.add("open");
    }

    window.reauthorizeSlot = (slotId) => {
      const s = poolSlotsCache.find((x) => x.slotId === slotId);
      if (!s) {
        openAddModalWithDefaults({});
        return;
      }
      const idt = s.identity || {};
      const hintEmail = idt.userEmail || s.label || "";
      openAddModalWithDefaults({
        mode: "oauth",
        label: s.label || "",
        group: s.group || "",
        chatAgentId: s.chatAgentId || "",
        enabled: true,
        expandMore: Boolean(s.group || s.chatAgentId),
        hint: hintEmail ? tr("正在为 " + hintEmail + " 重新授权（成功后自动覆盖旧失效令牌并恢复启用）", "Re-authorizing " + hintEmail + " (replaces revoked token & re-enables)") : ""
      });
    };

    document.querySelectorAll("[data-open-add-modal]").forEach((b) => {
      b.onclick = () => openAddModalWithDefaults({});
    });
    if ($("ovViewAllLogsBtn")) $("ovViewAllLogsBtn").onclick = () => switchTab("logs");
    if ($("onboardToKeysBtn")) $("onboardToKeysBtn").onclick = () => switchTab("clientkeys");
    window.closeAddModal = () => { $("addModal").classList.remove("open"); };
    let activeOAuthFlowId = "";
    let oauthPollTimer = null;
    function stopOAuthPoll() {
      if (oauthPollTimer) { clearInterval(oauthPollTimer); oauthPollTimer = null; }
    }
    function normalizeIssuerInput(raw) {
      const s = String(raw || "").trim();
      if (!s) return "";
      const ssoMatch = /ssoins-[a-z0-9]+/i.exec(decodeURIComponent(s.replace(/%(?![0-9A-Fa-f]{2})/g, "%25")));
      if (ssoMatch && !s.startsWith("https://")) {
        return "https://identitycenter.amazonaws.com/" + ssoMatch[0].toLowerCase();
      }
      return s;
    }
    if ($("oauthIssuerInput")) {
      $("oauthIssuerInput").addEventListener("blur", () => {
        const norm = normalizeIssuerInput($("oauthIssuerInput").value);
        if (norm) $("oauthIssuerInput").value = norm;
      });
    }
    if ($("oauthCopyBtn")) {
      $("oauthCopyBtn").onclick = async () => {
        const btn = $("oauthCopyBtn");
        if (!currentOAuthAuthUrl) return;
        const copied = await copyPlainText(currentOAuthAuthUrl);
        if (copied) {
          btn.textContent = tr("✓ 已复制授权链接", "✓ Auth URL Copied");
          notify(tr("已复制授权链接，请在同一个浏览器打开并点击 Allow access。", "Auth URL copied. Open it in the same browser and click Allow access."));
          setTimeout(() => {
            btn.textContent = tr("复制授权链接（去点 Allow access）", "Copy Auth URL (Click Allow access)");
          }, 2200);
        } else {
          notify(tr("剪贴板复制失败，请检查浏览器权限。", "Clipboard copy failed. Check browser permissions."), true);
        }
      };
    }
    if ($("oauthDiscoveryCallbackInput")) {
      $("oauthDiscoveryCallbackInput").addEventListener("input", () => {
        const val = $("oauthDiscoveryCallbackInput").value.trim();
        if (val.includes("issuerUrl=") && val.includes("tenantUrl=") && $("oauthStartBtn") && !$("oauthStartBtn").disabled) {
          $("oauthStartBtn").click();
        }
      });
    }
    if ($("oauthCallbackInput")) {
      $("oauthCallbackInput").addEventListener("input", () => {
        const val = $("oauthCallbackInput").value.trim();
        if (activeOAuthFlowId && val.includes("code=") && val.includes("state=") && $("oauthCompleteBtn") && !$("oauthCompleteBtn").disabled) {
          $("oauthCompleteBtn").click();
        }
      });
    }

    if ($("oauthStartBtn")) {
      $("oauthStartBtn").onclick = async () => {
        const discoveryCallbackUrl = $("oauthDiscoveryCallbackInput") ? $("oauthDiscoveryCallbackInput").value.trim() : "";
        const isEnterprise = $("oauthAccountTypeSelect") && $("oauthAccountTypeSelect").value === "enterprise";
        const issuerUrl = isEnterprise ? normalizeIssuerInput($("oauthIssuerInput").value) : "";
        if (isEnterprise && issuerUrl) $("oauthIssuerInput").value = issuerUrl;
        const wsHost = isEnterprise ? $("oauthWsHostInput").value.trim().replace(/^https?:\\/\\//i, "").replace(/\\/.*$/, "") : "";
        if (isEnterprise && wsHost) $("oauthWsHostInput").value = wsHost;
        if (!discoveryCallbackUrl && (!isEnterprise || !issuerUrl || !wsHost)) {
          notify(tr("请先点击「复制识别链接」在浏览器打开，并把跳转后的地址粘贴到输入框。", "Copy the discovery URL, open it in your browser, and paste the redirected URL first."), true);
          return;
        }
        const label = $("modalLabelInput").value.trim();
        const proxyUrl = $("modalProxyInput") ? $("modalProxyInput").value.trim() : "";
        const chatAgentId = $("modalChatAgentInput") ? $("modalChatAgentInput").value.trim() : "";
        const group = $("modalGroupSelect") ? $("modalGroupSelect").value.trim() : "";
        const enabled = $("modalEnabledSelect") ? $("modalEnabledSelect").value !== "false" : true;
        try {
          if (issuerUrl) localStorage.setItem("aq_oauth_issuer", issuerUrl);
          if (wsHost) localStorage.setItem("aq_oauth_wshost", wsHost);
        } catch {}
        $("oauthStartBtn").disabled = true;
        $("oauthStartBtn").textContent = tr("识别中...", "Working...");
        try {
          const r = await api("/v1/admin/oauth/start", {
            method: "POST",
            body: JSON.stringify({
              ...(discoveryCallbackUrl ? { discoveryCallbackUrl } : {}),
              ...(issuerUrl ? { issuerUrl } : {}),
              ...(wsHost ? { wsHost } : {}),
              label: label || undefined,
              proxyUrl: proxyUrl || undefined,
              chatAgentId: chatAgentId || undefined,
              group: group || undefined,
              enabled
            })
          });
          activeOAuthFlowId = r.flowId;
          currentOAuthAuthUrl = r.authUrl || "";
          let acctHint = "";
          try {
            const parsed = new URL(discoveryCallbackUrl);
            const acc = parsed.searchParams.get("account") || "";
            if (acc) acctHint = "AWS #" + acc.slice(-4);
          } catch {}
          if (!acctHint && isEnterprise) acctHint = tr("企业工作区", "Enterprise");
          if ($("oauthCallbackInput")) $("oauthCallbackInput").value = "";
          setOAuthWizardStep(2, acctHint);
          if ($("oauthStatusText")) $("oauthStatusText").textContent = tr("授权链接 10 分钟内有效，粘贴回调后自动完成绑定。", "Valid for 10 min · paste callback URL to finish automatically.");
          notify(tr("已识别账号，请点击「复制授权链接」去浏览器同意授权。", "Account detected. Click Copy Auth URL to approve in browser."));
          stopOAuthPoll();
          oauthPollTimer = setInterval(async () => {
            if (!activeOAuthFlowId) return stopOAuthPoll();
            try {
              const st = await api("/v1/admin/oauth/status?flowId=" + encodeURIComponent(activeOAuthFlowId));
              if (st.status === "completed") {
                stopOAuthPoll();
                activeOAuthFlowId = "";
                currentOAuthAuthUrl = "";
                if ($("oauthStatusText")) $("oauthStatusText").textContent = tr("授权成功，已自动入池！", "Authorized & added!");
                closeAddModal();
                notify(tr("OAuth 90天自动续期凭证已成功入池。", "OAuth 90-day credential added."));
                await loadConsoleData("?force=1");
              } else if (st.status === "error") {
                stopOAuthPoll();
                if ($("oauthStatusText")) $("oauthStatusText").textContent = st.error || "Error";
              }
            } catch {}
          }, 2000);
        } catch (e) {
          notify(e.message, true);
        } finally {
          $("oauthStartBtn").disabled = false;
          $("oauthStartBtn").textContent = tr("下一步", "Next");
        }
      };
    }
    if ($("oauthCompleteBtn")) {
      $("oauthCompleteBtn").onclick = async () => {
        const cb = $("oauthCallbackInput").value.trim();
        if (!activeOAuthFlowId || !cb) {
          notify(tr("请先点击「浏览器一键授权登录」并粘贴回调 URL。", "Start OAuth login first and paste the callback URL."), true);
          return;
        }
        $("oauthCompleteBtn").disabled = true;
        try {
          const label = $("modalLabelInput").value.trim();
          const proxyUrl = $("modalProxyInput") ? $("modalProxyInput").value.trim() : "";
          const chatAgentId = $("modalChatAgentInput") ? $("modalChatAgentInput").value.trim() : "";
          const group = $("modalGroupSelect") ? $("modalGroupSelect").value.trim() : "";
          const enabled = $("modalEnabledSelect") ? $("modalEnabledSelect").value !== "false" : true;
          await api("/v1/admin/oauth/complete", {
            method: "POST",
            body: JSON.stringify({ flowId: activeOAuthFlowId, callbackUrl: cb, label: label || undefined, proxyUrl: proxyUrl || undefined, chatAgentId: chatAgentId || undefined, group: group || undefined, enabled })
          });
          stopOAuthPoll();
          activeOAuthFlowId = "";
          $("oauthCallbackInput").value = "";
          closeAddModal();
          notify(tr("OAuth 90天自动续期凭证已成功入池。", "OAuth 90-day credential added."));
          await loadConsoleData("?force=1");
        } catch (e) {
          notify(e.message, true);
        } finally {
          $("oauthCompleteBtn").disabled = false;
        }
      };
    }

    if ($("importJsonFileBtn") && $("importJsonFileInput")) {
      $("importJsonFileBtn").onclick = () => $("importJsonFileInput").click();
      $("importJsonFileInput").onchange = async (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          if ($("modalBatchJsonInput")) $("modalBatchJsonInput").value = text;
          let countHint = "";
          try {
            const p = JSON.parse(text);
            const arr = Array.isArray(p) ? p : (p && Array.isArray(p.credentials) ? p.credentials : []);
            if (arr.length > 0) countHint = tr("（共 " + arr.length + " 条凭证）", " (" + arr.length + " credentials)");
          } catch {}
          if ($("batchFileStatusLabel")) {
            $("batchFileStatusLabel").textContent = tr("已选择：", "Selected: ") + file.name + countHint;
          }
          notify(tr("已读取 JSON 文件" + countHint + "，点击右下角按钮即可完成导入。", "JSON file loaded" + countHint + ". Click Batch Import to confirm."));
        } catch (e) {
          notify(e.message, true);
        } finally {
          $("importJsonFileInput").value = "";
        }
      };
    }

    $("confirmAddKeyBtn").onclick = async () => {
      if (activeAddMode === "batch") {
        const batchRaw = $("modalBatchJsonInput") ? $("modalBatchJsonInput").value.trim() : "";
        if (!batchRaw) {
          notify(tr("请先选择 .json 备份文件或粘贴 JSON 内容。", "Please choose a .json backup file or paste JSON content first."), true);
          return;
        }
        $("confirmAddKeyBtn").disabled = true;
        try {
          let parsed;
          try {
            parsed = JSON.parse(batchRaw);
          } catch {
            throw new Error(tr("内容不是有效的 JSON 格式。", "Invalid JSON syntax."));
          }
          const r = await api("/v1/admin/keys/import-json", { method: "POST", body: JSON.stringify(parsed) });
          if ($("modalBatchJsonInput")) $("modalBatchJsonInput").value = "";
          if ($("batchFileStatusLabel")) $("batchFileStatusLabel").textContent = tr("上传 JSON 备份文件", "Upload JSON backup file");
          closeAddModal();
          notify(tr("已从 JSON 备份成功导入 " + (r.imported || 0) + " 条凭证并同步额度。", "Imported " + (r.imported || 0) + " credential(s) from JSON."));
          await loadConsoleData("?force=1");
        } catch (e) {
          notify(tr("批量导入失败: ", "Batch import failed: ") + e.message, true);
        } finally {
          $("confirmAddKeyBtn").disabled = false;
        }
        return;
      }
      const rawInput = $("modalKeysInput").value.trim();
      if (!rawInput) {
        notify(tr("请先粘贴 Cookie 请求（Copy as cURL）或已有凭证。", "Please paste a Cookie request (Copy as cURL) or raw credential first."), true);
        return;
      }
      if (rawInput.startsWith("{") || rawInput.startsWith("[")) {
        $("confirmAddKeyBtn").disabled = true;
        try {
          const parsed = JSON.parse(rawInput);
          const r = await api("/v1/admin/keys/import-json", { method: "POST", body: JSON.stringify(parsed) });
          $("modalKeysInput").value = "";
          closeAddModal();
          notify(tr("已从 JSON 备份成功恢复 " + (r.imported || 0) + " 条凭证。", "Restored " + (r.imported || 0) + " credential(s) from JSON."));
          await loadConsoleData("?force=1");
        } catch (e) {
          notify(tr("JSON 备份导入失败: ", "JSON import failed: ") + e.message, true);
        } finally {
          $("confirmAddKeyBtn").disabled = false;
        }
        return;
      }
      const lines = (/quick\\.aws\\.com/i.test(rawInput) && /aws-ds-access-token=/i.test(rawInput))
        ? [rawInput]
        : rawInput.split(/\\r?\\n|,/).map((s) => s.trim()).filter(Boolean);
      const label = $("modalLabelInput").value.trim();
      const proxyUrl = $("modalProxyInput") ? $("modalProxyInput").value.trim() : "";
      const chatAgentId = $("modalChatAgentInput") ? $("modalChatAgentInput").value.trim() : "";
      const group = $("modalGroupSelect") ? $("modalGroupSelect").value.trim() : "";
      const enabled = $("modalEnabledSelect").value === "true";
      $("confirmAddKeyBtn").disabled = true;
      try {
        for (let i = 0; i < lines.length; i++) {
          const itemLabel = lines.length > 1 && label ? (label + " #" + (i + 1)) : label;
          await api("/v1/admin/keys", {
            method: "POST",
            body: JSON.stringify({ apiKey: lines[i], enabled, label: itemLabel, proxyUrl: proxyUrl || undefined, chatAgentId: chatAgentId || undefined, group: group || undefined })
          });
        }
        $("modalKeysInput").value = "";
        $("modalLabelInput").value = "";
        if ($("modalProxyInput")) $("modalProxyInput").value = "";
        if ($("modalChatAgentInput")) $("modalChatAgentInput").value = "";
        closeAddModal();
        notify(tr("成功导入 " + lines.length + " 把凭证。", "Imported " + lines.length + " key(s)."));
        await loadConsoleData(enabled ? "?force=1" : "");
      } catch (e) {
        notify(e.message, true);
      } finally {
        $("confirmAddKeyBtn").disabled = false;
      }
    };

    if ($("credClearSessionsBtn")) {
      $("credClearSessionsBtn").onclick = async () => {
        const btn = $("credClearSessionsBtn");
        const ids = [...selectedCredIds];
        const filterActive = ids.length === 0 && isCredFilterActive();
        const filteredIds = filterActive ? getFilteredCreds().map((s) => s.slotId) : [];
        const explicitIds = ids.length > 0 ? ids : (filterActive ? filteredIds : []);
        const totalCount = explicitIds.length > 0 ? explicitIds.length : (filterActive ? 0 : poolSlotsCache.length);
        if (!totalCount) {
          return notify(filterActive ? tr("当前筛选结果为空，没有可清理的账号。", "No matching accounts to clear.") : tr("当前没有可清理的账号。", "No accounts available to clear."), true);
        }
        const ok = await uiConfirm({
          title: ids.length > 0
            ? tr("清理所选账号云端会话", "Clear Selected Cloud Sessions")
            : (filterActive
              ? tr("清理当前筛选账号云端会话", "Clear Filtered Cloud Sessions")
              : tr("清理全部账号云端会话", "Clear All Cloud Sessions")),
          desc: ids.length > 0
            ? tr("确认一键清理已勾选的 " + ids.length + " 个账号在 AWS Quick 云端的全部历史会话吗？此操作不可恢复。", "Clear all cloud chat sessions for the " + ids.length + " selected account(s)? This cannot be undone.")
            : (filterActive
              ? tr("未勾选账号，将清理当前筛选展示的 " + totalCount + " 个账号在 AWS Quick 云端的全部历史会话。确认继续吗？", "No accounts selected. Clear cloud chat sessions for the " + totalCount + " filtered account(s)?")
              : tr("未勾选账号，将默认清理全部 " + totalCount + " 个账号在 AWS Quick 云端的历史会话。确认继续吗？", "No accounts selected. Clear cloud chat sessions for all " + totalCount + " account(s)?")),
          okText: tr("确认清理", "Clear"),
          danger: true
        });
        if (!ok) return;
        btn.disabled = true;
        btn.textContent = tr("清理中...", "Clearing...");
        const targetIds = explicitIds.length > 0 ? explicitIds : poolSlotsCache.map((s) => s.slotId);
        targetIds.forEach((id) => busyClearIds.add(id));
        setCredPanelLoading();
        renderCredTable();
        try {
          const r = await api("/v1/admin/keys/clear-cloud-sessions", {
            method: "POST",
            body: JSON.stringify(explicitIds.length > 0 ? { slotIds: explicitIds } : {})
          });
          const totalDeleted = Number(r.totalDeleted || 0);
          const okCount = Number(r.okCount || 0);
          const failedCount = Number(r.failedCount || 0);
          if (failedCount === 0) {
            notify(tr(
              "清理完成：共删除 " + totalDeleted + " 条云端会话（" + okCount + " 个账号成功）。",
              "Cleared " + totalDeleted + " cloud session(s) across " + okCount + " account(s)."
            ));
          } else {
            const firstErr = String((Array.isArray(r.results) ? r.results.find((x) => x.status === "error")?.error : "") || tr("未知错误", "Unknown error")).slice(0, 120);
            notify(tr(
              "清理完成：共删除 " + totalDeleted + " 条，成功 " + okCount + " 个，失败 " + failedCount + " 个（" + firstErr + "）",
              "Cleared " + totalDeleted + " session(s): " + okCount + " succeeded, " + failedCount + " failed (" + firstErr + ")"
            ), true);
          }
          const clearedSlots = Array.isArray(r.keyPool)
            ? r.keyPool
            : r.keyPool && Array.isArray(r.keyPool.slots)
              ? r.keyPool.slots
              : null;
          if (clearedSlots) {
            poolSlotsCache = clearedSlots;
          }
          targetIds.forEach((id) => busyClearIds.delete(id));
          setCredPanelLoading();
          renderCredTable();
          await loadConsoleData("");
        } catch (e) {
          notify(tr("清理失败: ", "Clear failed: ") + e.message, true);
        } finally {
          targetIds.forEach((id) => busyClearIds.delete(id));
          setCredPanelLoading();
          btn.disabled = false;
          renderCredTable();
        }
      };
    }

    let syncAgentTargetSlotIds = [];
    let syncAgentUseExplicitSlots = false;
    const closeSyncAgentModal = () => {
      if ($("syncAgentModal")) $("syncAgentModal").classList.remove("open");
    };
    if ($("syncAgentCloseBtn")) $("syncAgentCloseBtn").onclick = closeSyncAgentModal;
    if ($("syncAgentCancelBtn")) $("syncAgentCancelBtn").onclick = closeSyncAgentModal;
    if ($("syncAgentModal")) {
      $("syncAgentModal").onclick = (ev) => { if (ev.target === $("syncAgentModal")) closeSyncAgentModal(); };
    }
    if ($("syncAgentPromptResetBtn")) {
      $("syncAgentPromptResetBtn").onclick = () => {
        if ($("syncAgentPromptInput")) {
          $("syncAgentPromptInput").value = window.__defaultCustomAgentPrompt || "";
        }
      };
    }

    if ($("credSyncAgentsBtn")) {
      $("credSyncAgentsBtn").onclick = () => {
        const ids = [...selectedCredIds];
        const filterActive = ids.length === 0 && isCredFilterActive();
        const filteredIds = filterActive ? getFilteredCreds().map((s) => s.slotId) : [];
        const explicitIds = ids.length > 0 ? ids : (filterActive ? filteredIds : []);
        const defaultEnabledSlots = poolSlotsCache.filter((s) => s.enabled);
        const totalCount = explicitIds.length > 0 ? explicitIds.length : (filterActive ? 0 : defaultEnabledSlots.length);
        if (!totalCount) {
          return notify(
            filterActive
              ? tr("当前筛选结果为空，没有可同步云端智能体的账号。", "No matching accounts to sync cloud agents.")
              : tr("当前没有已启用的账号可同步云端智能体。", "No enabled accounts available to sync cloud agents."),
            true
          );
        }
        syncAgentUseExplicitSlots = explicitIds.length > 0;
        syncAgentTargetSlotIds = explicitIds.length > 0 ? explicitIds : defaultEnabledSlots.map((s) => s.slotId);

        if ($("syncAgentTargetInfo")) {
          $("syncAgentTargetInfo").textContent = ids.length > 0
            ? tr("目标范围：已勾选的 " + ids.length + " 个账号", "Target: " + ids.length + " selected account(s)")
            : (filterActive
              ? tr("目标范围：当前筛选展示的 " + totalCount + " 个账号", "Target: " + totalCount + " filtered account(s)")
              : tr("目标范围：全部 " + totalCount + " 个已启用账号（可先勾选指定账号）", "Target: all " + totalCount + " enabled account(s) (or check specific rows first)"));
        }
        if ($("syncAgentNameInput")) $("syncAgentNameInput").value = "Coding Assistant";
        if ($("syncAgentDescInput")) $("syncAgentDescInput").value = "General software engineering and coding assistant.";
        if ($("syncAgentModeSelect")) {
          $("syncAgentModeSelect").value = "create";
          if (typeof syncSelectUi === "function") syncSelectUi($("syncAgentModeSelect"));
        }
        if ($("syncAgentSetDefaultCb")) $("syncAgentSetDefaultCb").checked = true;
        if ($("syncAgentPromptInput")) {
          $("syncAgentPromptInput").value = (window.__activeCustomAgentPrompt || window.__defaultCustomAgentPrompt || "").trim();
        }
        if ($("syncAgentPromptDetails")) $("syncAgentPromptDetails").open = false;
        if ($("syncAgentModal")) $("syncAgentModal").classList.add("open");
      };
    }

    if ($("syncAgentConfirmBtn")) {
      $("syncAgentConfirmBtn").onclick = async () => {
        const confirmBtn = $("syncAgentConfirmBtn");
        const toolbarBtn = $("credSyncAgentsBtn");
        const name = $("syncAgentNameInput") ? $("syncAgentNameInput").value.trim() : "";
        const description = $("syncAgentDescInput") ? $("syncAgentDescInput").value.trim() : "";
        const mode = $("syncAgentModeSelect") ? $("syncAgentModeSelect").value : "create";
        const setAsDefault = $("syncAgentSetDefaultCb") ? $("syncAgentSetDefaultCb").checked : true;
        const instructions = $("syncAgentPromptInput") ? $("syncAgentPromptInput").value.trim() : "";
        if (!name) {
          notify(tr("请输入智能体名称。", "Please enter an agent name."), true);
          if ($("syncAgentNameInput")) $("syncAgentNameInput").focus();
          return;
        }
        const targetIds = [...syncAgentTargetSlotIds];
        if (!targetIds.length) {
          closeSyncAgentModal();
          return;
        }
        confirmBtn.disabled = true;
        const origConfirmText = confirmBtn.textContent;
        confirmBtn.textContent = tr("同步发布中...", "Syncing...");
        if (toolbarBtn) {
          toolbarBtn.disabled = true;
          toolbarBtn.textContent = tr("同步中...", "Syncing...");
        }
        targetIds.forEach((id) => busySyncIds.add(id));
        setCredPanelLoading();
        renderCredTable();
        try {
          const payload = {
            ...(syncAgentUseExplicitSlots ? { slotIds: targetIds } : {}),
            mode: mode === "upgrade" ? "upgrade" : "create",
            name,
            ...(description ? { description } : {}),
            ...(instructions ? { instructions } : {}),
            setAsDefault
          };
          const r = await api("/v1/admin/keys/sync-agents", {
            method: "POST",
            body: JSON.stringify(payload)
          });
          if (Array.isArray(r.keyPool)) {
            poolSlotsCache = r.keyPool;
          }
          const upgraded = Number(r.upgraded || 0);
          const created = Number(r.created || 0);
          const unchanged = Number(r.unchanged || 0);
          const failedCount = Number(r.failedCount || 0);
          const defaultSuffix = setAsDefault
            ? tr("，已设为默认并刷新热会话。", ", bound as default & warm sessions refreshed.")
            : tr("（未改动默认绑定）。", " (default binding unchanged).");
          if (failedCount === 0) {
            notify(tr(
              "云端智能体同步完成：新建 " + created + " 个、升级 " + upgraded + " 个、已是最新 " + unchanged + " 个" + defaultSuffix,
              "Cloud agents synced: " + created + " created, " + upgraded + " upgraded, " + unchanged + " up-to-date" + defaultSuffix
            ));
          } else {
            const firstErr = String((Array.isArray(r.results) ? r.results.find((x) => x.status === "error")?.error : "") || tr("未知错误", "Unknown error")).slice(0, 120);
            notify(tr(
              "同步完成：新建 " + created + " / 升级 " + upgraded + " / 最新 " + unchanged + "，失败 " + failedCount + " 个（" + firstErr + "）",
              "Synced: " + created + " created, " + upgraded + " upgraded, " + failedCount + " failed (" + firstErr + ")"
            ), true);
          }
          closeSyncAgentModal();
          await loadConsoleData("");
        } catch (e) {
          notify(tr("同步云端智能体失败: ", "Cloud agent sync failed: ") + e.message, true);
        } finally {
          targetIds.forEach((id) => busySyncIds.delete(id));
          setCredPanelLoading();
          confirmBtn.disabled = false;
          confirmBtn.textContent = origConfirmText;
          if (toolbarBtn) toolbarBtn.disabled = false;
          renderCredTable();
        }
      };
    }

    function setRoutingAutoSaveState(state, customMsg) {
      const el = $("routingAutoSaveStatus");
      if (!el) return;
      el.className = "autosave-pill " + state;
      if (state === "saving") {
        el.innerHTML = '<span class="inline-spin"></span> ' + esc(customMsg || tr("正在保存...", "Saving..."));
      } else if (state === "err") {
        el.textContent = "✕ " + (customMsg || tr("保存失败", "Save failed"));
      } else {
        el.textContent = "✓ " + (customMsg || tr("已自动保存", "Auto-saved"));
      }
    }

    function collectRoutingSettingsPayload() {
      const promptVal = (window.__activeCustomAgentPrompt || "").trim();
      const isBuiltInDefault = promptVal === (window.__defaultCustomAgentPrompt || "").trim();
      const rawTtl = Number($("cfgAffinityTtl") ? $("cfgAffinityTtl").value : 3600);
      const ttlSeconds = Number.isFinite(rawTtl) ? Math.max(60, Math.min(86400, Math.round(rawTtl))) : 3600;
      return {
        lbStrategy: $("cfgLbStrategy") ? $("cfgLbStrategy").value : "quota-aware",
        sessionAffinityEnabled: $("cfgAffinityEnabled") ? $("cfgAffinityEnabled").checked : true,
        sessionAffinityTtlSeconds: ttlSeconds,
        autoDisableExhaustedKeys: $("cfgAutoDisable") ? $("cfgAutoDisable").checked : true,
        incognitoMode: $("cfgIncognitoMode") ? $("cfgIncognitoMode").checked : true,
        autoEnsureCodingAgent: $("cfgAutoEnsureCodingAgent") ? $("cfgAutoEnsureCodingAgent").checked : true,
        customAgentPrompt: isBuiltInDefault ? "" : promptVal,
        showRoutedModelInThinking: $("cfgShowRoutedModel") ? $("cfgShowRoutedModel").value : "true",
        sanitizeClientSystemPrompt: $("cfgSanitizeClientSystemPrompt") ? $("cfgSanitizeClientSystemPrompt").value : "false"
      };
    }

    let routingSaveSeq = 0;
    let routingTtlDebounce = null;
    async function saveRoutingSettingsNow(toastMsg) {
      const seq = ++routingSaveSeq;
      setRoutingAutoSaveState("saving");
      try {
        const res = await api("/v1/admin/settings", {
          method: "POST",
          body: JSON.stringify(collectRoutingSettingsPayload())
        });
        if (seq !== routingSaveSeq) return;
        if (lastConsoleData && res && res.settings) lastConsoleData.settings = res.settings;
        setRoutingAutoSaveState("saved", tr("已自动保存", "Auto-saved"));
        if ($("mStrategyTag") && $("cfgLbStrategy")) {
          $("mStrategyTag").textContent = $("cfgLbStrategy").value;
        }
        notify(toastMsg || tr("策略已自动保存并热生效。", "Setting saved and applied."));
      } catch (e) {
        if (seq !== routingSaveSeq) return;
        setRoutingAutoSaveState("err", tr("保存失败", "Save failed"));
        notify(e.message, true);
        await loadConsoleData("");
      }
    }

    if ($("cfgLbStrategy")) {
      $("cfgLbStrategy").onchange = () => void saveRoutingSettingsNow(tr("多账号分配策略已自动保存。", "Load balancing strategy saved."));
    }
    if ($("cfgAffinityEnabled")) {
      $("cfgAffinityEnabled").onchange = () => void saveRoutingSettingsNow(
        $("cfgAffinityEnabled").checked
          ? tr("已开启粘性会话并自动保存。", "Sticky session enabled & saved.")
          : tr("已关闭粘性会话并自动保存。", "Sticky session disabled & saved.")
      );
    }
    if ($("cfgAffinityTtl")) {
      const scheduleTtlSave = () => {
        if (routingTtlDebounce) clearTimeout(routingTtlDebounce);
        setRoutingAutoSaveState("saving", tr("等待输入完成...", "Pending..."));
        routingTtlDebounce = setTimeout(() => {
          routingTtlDebounce = null;
          void saveRoutingSettingsNow(tr("粘性会话保留时长已自动保存。", "Sticky session TTL saved."));
        }, 500);
      };
      $("cfgAffinityTtl").addEventListener("input", scheduleTtlSave);
      $("cfgAffinityTtl").addEventListener("change", () => {
        if (routingTtlDebounce) { clearTimeout(routingTtlDebounce); routingTtlDebounce = null; }
        void saveRoutingSettingsNow(tr("粘性会话保留时长已自动保存。", "Sticky session TTL saved."));
      });
    }
    if ($("cfgAutoDisable")) {
      $("cfgAutoDisable").onchange = () => void saveRoutingSettingsNow(tr("故障自动跳过策略已自动保存。", "Auto-disable setting saved."));
    }
    if ($("cfgIncognitoMode")) {
      $("cfgIncognitoMode").onchange = () => {
        const wantOn = $("cfgIncognitoMode").checked;
        void saveRoutingSettingsNow(wantOn
          ? tr("已开启无痕隐私模式并自动保存。", "Incognito Privacy Mode enabled & saved.")
          : tr("已关闭无痕隐私模式并自动保存。", "Incognito Privacy Mode disabled & saved."));
      };
    }
    if ($("cfgAutoEnsureCodingAgent")) {
      $("cfgAutoEnsureCodingAgent").onchange = () => void saveRoutingSettingsNow(tr("自动编程助手策略已自动保存。", "Coding assistant policy saved."));
    }
    if ($("cfgShowRoutedModel")) {
      $("cfgShowRoutedModel").onchange = () => void saveRoutingSettingsNow(tr("思考顶部模型标注策略已自动保存。", "Thinking header model display saved."));
    }

    window.__syncSanitizeModeHint = () => {
      const hintEl = $("sanitizeModeHint");
      const selEl = $("cfgSanitizeClientSystemPrompt");
      if (!hintEl || !selEl) return;
      const mode = selEl.value || "false";
      if (mode === "true") {
        hintEl.textContent = tr(
          "当前效果（旧版兼容档）：以黑名单规则柔化重型 IDE 外壳并保留项目规则；建议直接切换为「白名单瘦身」获得更稳防误拦与更低 Token 消耗。",
          "Active effect (Legacy Compat): Softens heavy IDE boilerplate via legacy blacklist rules while keeping project rules; switching to Whitelist Diet is recommended for stronger stability and lower token overhead."
        );
      } else if (mode === "whitelist") {
        hintEl.textContent = tr(
          "当前效果：纯聊天、自建业务 API 与全部工具/MCP 完整保留；遇到 Codex CLI / Claude Code / Cursor 等重型 IDE 外壳时仅白名单提取工作目录、CLAUDE.md / AGENTS.md 规则、自定义 Skills 与 ToolSearch 列表，彻底剥离 10–28KB 第三方外壳样板，显著降低 smart 拒答。",
          "Active effect: Preserves plain chat, bespoke business prompts, and all tools/MCP; for heavy coding IDEs (Codex CLI / Claude Code / Cursor), extracts ONLY cwd/env, CLAUDE.md / AGENTS.md rules, custom Skills, and ToolSearch index while dropping 10–28KB foreign IDE boilerplate."
        );
      } else if (mode === "strip") {
        hintEl.textContent = tr(
          "当前效果：彻底丢弃客户端系统提示词，仅保留工具定义与 JSON 格式约束；抗误拦最强、延迟最低，但会忽略 CLAUDE.md 等自定义规则。",
          "Active effect: Drops client system prompts completely, keeping only tool definitions and JSON format constraints. Strongest anti-block and lowest latency, but ignores CLAUDE.md / AGENTS.md."
        );
      } else {
        hintEl.textContent = tr(
          "当前效果：纯聊天 100% 原样透传；带工具时仅剔除第三方 CLI/IDE 品牌身份撞车句，不删任何业务规则（默认 · 最小改动）。",
          "Active effect: 100% verbatim passthrough on plain chat; on tool turns only strips conflicting 3rd-party CLI/IDE brand identity lines without touching business rules (default · minimal)."
        );
      }
    };

    window.__syncPromptUiState = () => {
      window.__syncSanitizeModeHint();
      const hasCustomAgent = !!(window.__activeCustomAgentPrompt && window.__activeCustomAgentPrompt.trim() && window.__activeCustomAgentPrompt.trim() !== (window.__defaultCustomAgentPrompt || "").trim());
      if ($("agentPromptStateBadge")) {
        $("agentPromptStateBadge").textContent = hasCustomAgent ? tr("已自定义", "Custom") : tr("默认模板", "Default");
      }
    };

    function openPromptEditor() {
      const defVal = window.__defaultCustomAgentPrompt || "";
      const curVal = window.__activeCustomAgentPrompt || "";
      $("promptEditorTitle").textContent = tr("编辑极简编程 Agent 默认模板", "Edit Coding Agent Default Prompt");
      $("promptEditorDesc").textContent = tr(
        "新建或自动创建自定义 Agent 时写入的默认指令（留空或恢复默认将使用内置模板）。",
        "Default instruction written when creating a new Coding Agent (blank or reset uses built-in)."
      );
      $("promptEditorTextarea").value = curVal.trim() || defVal;
      $("promptEditorModal").classList.add("open");
    }
    function closePromptEditor() {
      $("promptEditorModal").classList.remove("open");
    }
    if ($("editAgentPromptBtn")) $("editAgentPromptBtn").onclick = () => openPromptEditor();
    if ($("promptEditorCloseBtn")) $("promptEditorCloseBtn").onclick = closePromptEditor;
    if ($("promptEditorCancelBtn")) $("promptEditorCancelBtn").onclick = closePromptEditor;
    if ($("promptEditorModal")) {
      $("promptEditorModal").onclick = (e) => { if (e.target === $("promptEditorModal")) closePromptEditor(); };
    }
    if ($("promptEditorResetBtn")) {
      $("promptEditorResetBtn").onclick = () => {
        $("promptEditorTextarea").value = window.__defaultCustomAgentPrompt || "";
      };
    }
    if ($("promptEditorSaveBtn")) {
      $("promptEditorSaveBtn").onclick = async () => {
        const val = $("promptEditorTextarea").value.trim();
        const defVal = (window.__defaultCustomAgentPrompt || "").trim();
        const normalized = val === defVal ? "" : val;
        try {
          const res = await api("/v1/admin/settings", { method: "POST", body: JSON.stringify({ customAgentPrompt: normalized }) });
          if (lastConsoleData && res && res.settings) lastConsoleData.settings = res.settings;
          window.__activeCustomAgentPrompt = normalized;
          window.__syncPromptUiState();
          closePromptEditor();
          setRoutingAutoSaveState("saved", tr("已自动保存", "Auto-saved"));
          notify(tr("提示词模板已保存并热生效。", "Prompt template saved and applied."));
        } catch (e) { notify(e.message, true); }
      };
    }

    if ($("cfgSanitizeClientSystemPrompt")) {
      $("cfgSanitizeClientSystemPrompt").onchange = () => {
        const sel = $("cfgSanitizeClientSystemPrompt");
        if (sel && sel.value !== "true") {
          const legacyOpt = sel.querySelector('option[value="true"][data-legacy="1"]');
          if (legacyOpt) {
            legacyOpt.remove();
            syncSelectUi(sel);
          }
        }
        window.__syncSanitizeModeHint();
        void saveRoutingSettingsNow(tr("系统提示词兼容模式已自动保存。", "System prompt compatibility mode saved."));
      };
    }

    if ($("saveRoutingBtn")) {
      $("saveRoutingBtn").onclick = async () => {
        await saveRoutingSettingsNow(tr("路由、粘性亲和与 Agent 模板策略已热更新生效。", "Routing, affinity, and agent template settings saved."));
        await loadConsoleData("");
      };
    }

    $("clearAffinityBtn").onclick = async () => {
      const ok = await uiConfirm({
        title: tr("清空粘性会话映射", "Clear Sticky Session Bindings"),
        desc: tr("确认清空当前所有活跃会话的账号亲和绑定表吗？清空后进行中的多轮对话将在下一轮重新分配上游账号。", "Clear all active sticky session bindings? Ongoing multi-turn chats will be reassigned to a fresh account on their next turn."),
        okText: tr("确认清空", "Clear Bindings"),
        danger: true
      });
      if (!ok) return;
      try {
        await api("/v1/admin/affinity/clear", { method: "POST", body: "{}" });
        notify(tr("已清空活跃会话亲和绑定表。", "Active sticky session bindings cleared."));
        await loadConsoleData("");
      } catch (e) { notify(e.message, true); }
    };

    $("pgSendBtn").onclick = async () => {
      const model = $("pgModel").value;
      const promptText = $("pgPrompt").value.trim();
      if (!promptText) return;
      $("pgSendBtn").disabled = true;
      $("pgOutput").textContent = tr("请求调度中...", "Dispatching request...");
      const t0 = performance.now();
      try {
        const res = await api("/v1/admin/playground", {
          method: "POST",
          body: JSON.stringify({ model, prompt: promptText })
        });
        const dt = ((performance.now() - t0) / 1000).toFixed(2);
        const msg = ((res.choices || [])[0] || {}).message || {};
        const routed = res.system_fingerprint ? (" → " + String(res.system_fingerprint).replace(/^us\\.anthropic\\./, "")) : "";
        $("pgOutput").textContent =
          tr("耗时: ", "Duration: ") + dt + tr("s | 模型: ", "s | Model: ") + res.model + routed + "\\n" +
          (msg.reasoning_content ? (tr("思考: ", "Thinking: ") + msg.reasoning_content.trim() + "\\n\\n") : "") +
          tr("回复: ", "Reply: ") + (msg.content || "") + "\\n\\n" +
          tr("Token 统计: ", "Usage: ") + JSON.stringify(res.usage || {});
        notify(tr("在线测试完成（" + dt + "s" + routed + "）。", "Test completed (" + dt + "s" + routed + ")."));
        await loadConsoleData("");
      } catch (e) {
        $("pgOutput").textContent = tr("请求失败: ", "Request failed: ") + e.message;
      } finally {
        $("pgSendBtn").disabled = false;
      }
    };

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if ($("uiConfirmModal") && $("uiConfirmModal").classList.contains("open")) {
        if ($("uiConfirmCancelBtn")) $("uiConfirmCancelBtn").click();
      } else if ($("uiPromptModal") && $("uiPromptModal").classList.contains("open")) {
        if ($("uiPromptCancelBtn")) $("uiPromptCancelBtn").click();
      } else if (cSelActive) closeCSelMenu();
      else if ($("credStatusMs") && $("credStatusMs").classList.contains("open")) closeCredStatusMs();
      else if ($("credSyncSplit") && $("credSyncSplit").classList.contains("open")) closeCredSyncMenu();
      else if (openTraceId) closeTraceDrawer();
      else if ($("syncAgentModal") && $("syncAgentModal").classList.contains("open")) closeSyncAgentModal();
      else if ($("promptEditorModal") && $("promptEditorModal").classList.contains("open")) closePromptEditor();
      else if ($("updateModal") && $("updateModal").classList.contains("open")) window.closeUpdateModal();
      else if ($("assignGroupModal") && $("assignGroupModal").classList.contains("open")) window.closeAssignGroupModal(null);
      else if ($("batchProxyModal") && $("batchProxyModal").classList.contains("open")) window.closeBatchProxyModal();
      else if ($("groupsModal") && $("groupsModal").classList.contains("open")) window.closeGroupsModal();
      else if ($("addModal").classList.contains("open")) window.closeAddModal();
      else if ($("clientKeyModal").classList.contains("open")) window.closeCkModal();
      else { closeAllActDds(); }
    });

    // CSP-safe event delegation (replaces inline onclick/onchange attributes).
    function dispatchDataAction(ev, attr) {
      const el = ev.target.closest("[data-" + attr + "]");
      if (!el) return;
      const fn = window[el.getAttribute("data-" + attr)];
      if (typeof fn !== "function") return;
      if (el.hasAttribute("data-pass")) { fn(el); return; }
      if (el.hasAttribute("data-arg2")) { fn(el.dataset.arg, el.dataset.arg2); return; }
      if (attr === "change") { fn(el.dataset.arg, el.checked); return; }
      if (el.hasAttribute("data-arg")) { fn(el.dataset.arg); return; }
      fn();
    }
    document.addEventListener("click", (ev) => {
      const self = ev.target.closest("[data-click-self]");
      if (self && ev.target === self) { const f = window[self.getAttribute("data-click-self")]; if (typeof f === "function") f(); return; }
      if (ev.target.closest("input,label")) return;
      dispatchDataAction(ev, "click");
    });
    document.addEventListener("change", (ev) => dispatchDataAction(ev, "change"));

    applyLang(currentLang);

    (async () => {
      try {
        const setupRes = await fetch(basePath + "/v1/admin/setup-status", { credentials: "same-origin" });
        const setupData = setupRes.ok ? await setupRes.json().catch(() => ({})) : {};
        if (setupData && setupData.needsSetup) {
          applyLoginGateMode(true);
          showLoginGate();
          return;
        }
        applyLoginGateMode(false);
        const st = await fetch(basePath + "/v1/admin/session", {
          credentials: "same-origin",
          headers: Object.assign({ "X-Console-Lang": currentLang }, sessionBearer ? { Authorization: "Bearer " + sessionBearer } : {})
        });
        if (st.ok) {
          showConsole();
          const savedTab = lsGet("aq_active_tab");
          if (savedTab && tabTitles[savedTab] && savedTab !== "overview") {
            switchTab(savedTab);
          }
          await loadConsoleData("");
          void checkAppVersion(false);
        } else {
          showLoginGate();
        }
      } catch {
        applyLoginGateMode(false);
        showLoginGate();
      }
    })();

    window.closeUpdateModal = () => { if ($("updateModal")) $("updateModal").classList.remove("open"); };
    function formatUpdateInlineMd(escapedText) {
      return escapedText
        .replace(/\\x60([^\\x60]+)\\x60/g, '<code class="upd-inline-code">$1</code>')
        .replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>')
        .replace(/\\[([^\\]]+)\\]\\((https?:\\/\\/[^)\\s]+)\\)/g, '<a href="$2" target="_blank" rel="noopener" style="color:var(--ok);text-decoration:underline;">$1</a>');
    }
    function renderReleaseNotesMd(rawMd) {
      const lines = String(rawMd || "").replace(/\\r\\n/g, "\\n").split("\\n");
      const out = [];
      let inList = false;
      const closeList = () => { if (inList) { out.push("</ul>"); inList = false; } };
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) { closeList(); continue; }
        const h2 = /^##\\s+(.+)$/.exec(trimmed);
        if (h2) {
          closeList();
          out.push('<div class="upd-md-h2">' + formatUpdateInlineMd(esc(h2[1])) + '</div>');
          continue;
        }
        const h3 = /^#{3,4}\\s+(.+)$/.exec(trimmed);
        if (h3) {
          closeList();
          out.push('<div class="upd-md-h3">' + formatUpdateInlineMd(esc(h3[1])) + '</div>');
          continue;
        }
        const li = /^(\\s*)[-*]\\s+(.+)$/.exec(line);
        if (li) {
          if (!inList) { out.push('<ul class="upd-md-ul">'); inList = true; }
          const isSub = li[1].length >= 2;
          out.push('<li class="upd-md-li' + (isSub ? ' is-sub' : '') + '">' + formatUpdateInlineMd(esc(li[2])) + '</li>');
          continue;
        }
        closeList();
        out.push('<p class="upd-md-p">' + formatUpdateInlineMd(esc(trimmed)) + '</p>');
      }
      closeList();
      return out.join("");
    }
    function updateVersionPill(v) {
      const btn = $("versionPillBtn");
      if (!btn || !v) return;
      btn.style.display = "inline-flex";
      if (v.hasUpdate && v.latestVersion) {
        btn.className = "version-pill has-update";
        btn.innerHTML = '<span class="version-pill-dot"></span><span>' + esc(tr("新版本", "New")) + '</span><span class="mono">v' + esc(v.latestVersion) + '</span>';
      } else {
        btn.className = "version-pill mono";
        btn.innerHTML = '<span>v' + esc(v.currentVersion) + '</span>';
      }
      btn.onclick = () => {
        renderUpdateModal(cachedVersionInfo);
        $("updateModal").classList.add("open");
      };
    }
    function renderUpdateModal(v) {
      if (!$("updateModalBody") || !v) return;
      const parts = [];
      const checkedStr = v.checkedAt ? new Date(v.checkedAt).toLocaleTimeString([], { hour12: false }) : "";
      const hasUpd = Boolean(v.hasUpdate && v.latestVersion);
      const repoUrl = v.repo ? ("https://github.com/" + encodeURI(v.repo)) : "";

      // 1. Version comparison hero card
      let heroHtml = '<div class="upd-hero' + (hasUpd ? ' is-update' : '') + '"><div class="upd-ver-row"><div class="upd-ver-pair">';
      heroHtml += '<div class="upd-ver-box"><span class="upd-ver-lbl">' + esc(tr("当前版本", "Current")) + '</span><span class="upd-ver-num mono">v' + esc(v.currentVersion) + '</span></div>';
      if (v.repo && v.latestVersion) {
        heroHtml += '<span class="upd-arrow" aria-hidden="true">→</span>';
        heroHtml += '<div class="upd-ver-box"><span class="upd-ver-lbl">' + esc(tr("最新版本", "Latest")) + '</span><span class="upd-ver-num mono' + (hasUpd ? ' is-ok' : '') + '">v' + esc(v.latestVersion) + '</span></div>';
      }
      heroHtml += '</div>';
      if (v.repo && v.latestVersion) {
        heroHtml += hasUpd
          ? '<span class="tag tag-ok">' + esc(tr("有可用更新", "Update Available")) + '</span>'
          : '<span class="tag">' + esc(tr("已是最新", "Up to date")) + '</span>';
      } else if (v.repo) {
        heroHtml += '<span class="tag">' + esc(tr("未获取到版本", "Check Failed")) + '</span>';
      } else {
        heroHtml += '<span class="tag">' + esc(tr("检测已关闭", "Disabled")) + '</span>';
      }
      heroHtml += '</div>';
      heroHtml += '<div class="upd-meta-row">';
      if (v.repo) {
        heroHtml += '<a class="upd-repo-link mono" href="' + esc(repoUrl) + '" target="_blank" rel="noopener">' +
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.11.78-.25.78-.55 0-.27-.01-1.17-.02-2.12-3.2.69-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.02 1.76 2.69 1.25 3.34.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.73.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.54-.01 2.79-.01 3.17 0 .31.21.67.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>' +
          '<span>' + esc(v.repo) + '</span></a>';
      } else {
        heroHtml += '<span>' + esc(tr("已通过 UPDATE_CHECK_REPO=off 关闭检测", "Disabled via UPDATE_CHECK_REPO=off")) + '</span>';
      }
      if (checkedStr) {
        heroHtml += '<span class="mono">' + esc(tr("检查于 ", "Checked ") + checkedStr) + '</span>';
      }
      if (!hasUpd && v.selfUpdate && v.selfUpdate.canApply && !v.selfUpdate.canRollback) {
        heroHtml += '<span style="color:var(--ok);">' + esc(tr("· 已启用网页一键热更新", "· Web self-update ready")) + '</span>';
      }
      heroHtml += '</div></div>';
      parts.push(heroHtml);

      // 1.5 One-click verified hot-update card (works for both Docker & Host when supervised by bootstrap.js)
      const su = v.selfUpdate || null;
      const canHotApply = Boolean(hasUpd && su && su.canApply && v.bundleUrl && v.checksumUrl);
      const canRollback = Boolean(su && su.canRollback);
      if (su && (hasUpd || canRollback || su.lastRollbackReason)) {
        let suHtml = '<div class="upd-sec" id="selfUpdateSection"><div class="upd-sec-hdr"><span>' +
          esc(tr("网页一键热更新", "One-Click Self-Update")) + '</span>' +
          '<span class="upd-sec-hint">' + esc(tr("SHA-256 校验 · 崩溃自动回滚 · 零丢号", "SHA-256 verified · Auto-rollback · Lossless")) + '</span></div>' +
          '<div style="padding:11px 13px;border-radius:8px;border:1px solid var(--border);background:var(--subtle);display:flex;flex-direction:column;gap:9px;">';
        if (su.lastRollbackReason) {
          suHtml += '<div style="padding:7px 10px;border-radius:6px;border:1px solid rgba(245,158,11,0.35);background:rgba(245,158,11,0.10);font-size:12px;color:var(--warn, #d97706);line-height:1.45;">' +
            '<strong>' + esc(tr("上次更新已自动回滚：", "Last update rolled back: ")) + '</strong>' + esc(su.lastRollbackReason) + '</div>';
        }
        if (canHotApply) {
          suHtml += '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
            '<div style="font-size:12px;color:var(--fg-muted);line-height:1.45;">' +
              esc(tr("自动下载并校验官方热更包，平滑保存所有账号与账本后原地重启（约 2–5 秒）。", "Downloads and SHA-256 verifies the official bundle, flushes all state, and restarts in-place (~2–5s).")) +
            '</div>' +
            '<button type="button" class="btn-solid" id="applySelfUpdateBtn">' +
              esc(tr("一键更新至 v" + v.latestVersion + " 并重启", "Update to v" + v.latestVersion + " & Restart")) +
            '</button></div>';
        } else if (hasUpd) {
          let hintText = "";
          if (!su.enabled) {
            hintText = tr("已通过 DISABLE_SELF_UPDATE=true 关闭网页一键更新，请使用下方终端命令升级。", "One-click update is disabled via DISABLE_SELF_UPDATE=true. Use the manual commands below.");
          } else if (!su.supervised) {
            hintText = tr("当前未通过引导器运行。使用 npm start / node dist/src/bootstrap.js 或拉取最新 Docker 镜像后，即可在后续版本开启网页一键更新。", "Not running under the bootstrap supervisor yet. Switch to npm start / node dist/src/bootstrap.js or pull the latest Docker image once to enable one-click updates.");
          } else if (!v.bundleUrl || !v.checksumUrl) {
            hintText = tr("v" + v.latestVersion + " 未附带热更新包（或为旧版 Release），请使用下方 Docker / 源码命令升级。", "v" + v.latestVersion + " does not include a hot-update bundle. Use the Docker or source commands below.");
          }
          if (hintText) {
            suHtml += '<div style="font-size:12px;color:var(--fg-muted);line-height:1.45;">' + esc(hintText) + '</div>';
          }
        }
        if (canRollback) {
          const rbTarget = su.previousVersion || su.builtinVersion;
          suHtml += '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:6px;border-top:1px solid var(--border);flex-wrap:wrap;">' +
            '<span style="font-size:11.5px;color:var(--fg-muted);">' +
              esc(tr("当前运行热更版本 v" + su.currentVersion + "（内置底包 v" + su.builtinVersion + "）", "Running hot-updated v" + su.currentVersion + " (built-in v" + su.builtinVersion + ")")) +
            '</span>' +
            '<button type="button" class="btn-xs" id="rollbackSelfUpdateBtn">' +
              esc(tr("回滚至 v" + rbTarget, "Rollback to v" + rbTarget)) +
            '</button></div>';
        }
        suHtml += '<div id="selfUpdateProgressBox" style="display:none;padding:8px 10px;border-radius:6px;border:1px solid var(--border);background:var(--bg);font-size:12px;line-height:1.5;"></div>';
        suHtml += '</div></div>';
        parts.push(suHtml);
      }

      // 2. Rendered release notes
      if (v.releaseNotes) {
        parts.push('<div class="upd-sec"><div class="upd-sec-hdr"><span>' + esc(tr("更新日志", "Release Notes")) + '</span>' +
          (v.latestVersion ? '<span class="upd-sec-hint mono">v' + esc(v.latestVersion) + '</span>' : '') +
          '</div><div class="upd-notes-box">' + renderReleaseNotesMd(v.releaseNotes) + '</div></div>');
      }

      // 3. Clean single-line upgrade command rows + lossless upgrade guarantee
      const dockerCmd = "docker compose pull && docker compose up -d";
      const sourceCmd = "git pull && npm ci && npm run build";
      parts.push('<div class="upd-sec"><div class="upd-sec-hdr"><span>' + esc(tr("升级方式", "Upgrade Commands")) + '</span>' +
        '<span class="upd-sec-hint">' + esc(tr("点击右侧按钮复制并在部署目录执行", "Copy and run in your deploy directory")) + '</span></div>' +
        '<div class="upd-cmd-list">' +
          '<div class="upd-cmd-row"><span class="upd-cmd-tag">Docker</span><code class="upd-cmd-code mono">' + esc(dockerCmd) + '</code>' +
            '<button type="button" class="btn-xs" id="copyDockerUpgradeBtn">' + esc(tr("复制", "Copy")) + '</button></div>' +
          '<div class="upd-cmd-row"><span class="upd-cmd-tag">' + esc(tr("源码", "Source")) + '</span><code class="upd-cmd-code mono">' + esc(sourceCmd) + '</code>' +
            '<button type="button" class="btn-xs" id="copySourceUpgradeBtn">' + esc(tr("复制", "Copy")) + '</button></div>' +
        '</div>' +
        '<div style="margin-top:8px;padding:9px 11px;border-radius:8px;border:1px solid var(--border);background:var(--subtle);font-size:12px;line-height:1.55;color:var(--fg-muted);">' +
          '<strong style="color:var(--ok);">' + esc(tr("无损升级说明：", "Lossless Upgrade: ")) + '</strong>' +
          esc(tr("只要保留部署目录中的 ", "Keep ")) + '<code class="mono">.env</code>' + esc(tr(" 和 ", " and ")) + '<code class="mono">data/</code>' +
          esc(tr("，已导入账号、子密钥、用量账本和后台设置均会自动保留，无需重新配置（源码升级完成后重启服务即可）。从 v0.1.15 及更早 Docker 版本升级时，首次前执行一次 ", " intact—all imported accounts, sub-keys, usage ledger, and settings are preserved automatically (restart the service after a source build). Upgrading from Docker <= v0.1.15? Run ")) +
          '<code class="mono">chown -R 1000:1000 data .env</code>' + esc(tr(" 即可。", " once beforehand.")) +
        '</div></div>');

      $("updateModalBody").innerHTML = parts.join("");

      const relLink = $("updateReleaseLink");
      if (relLink) {
        if (v.releaseUrl && (String(v.releaseUrl).startsWith("https://") || String(v.releaseUrl).startsWith("http://"))) {
          relLink.href = v.releaseUrl;
          relLink.style.display = "inline-flex";
          const span = relLink.querySelector("span");
          if (span) span.textContent = tr("前往 GitHub Release", "View on GitHub");
        } else {
          relLink.style.display = "none";
        }
      }

      const copyCmd = async (btnEl, cmd, label) => {
        try {
          await navigator.clipboard.writeText(cmd);
          if (btnEl) {
            const orig = btnEl.textContent;
            btnEl.textContent = tr("已复制", "Copied");
            setTimeout(() => { if (btnEl) btnEl.textContent = orig; }, 1600);
          }
          notify(tr("已复制 " + label + " 升级命令，在服务器终端执行即可完成升级。", "Copied " + label + " upgrade command."));
        } catch {
          notify(tr("复制失败，请手动复制下方命令。", "Copy failed, please copy manually."), true);
        }
      };
      if ($("copyDockerUpgradeBtn")) {
        $("copyDockerUpgradeBtn").onclick = () => void copyCmd($("copyDockerUpgradeBtn"), dockerCmd, "Docker");
      }
      if ($("copySourceUpgradeBtn")) {
        $("copySourceUpgradeBtn").onclick = () => void copyCmd($("copySourceUpgradeBtn"), sourceCmd, tr("源码", "Source"));
      }

      const pollUntilRestarted = async (expectedVersion, progEl) => {
        const deadline = Date.now() + 45000;
        let sawDowntime = false;
        await new Promise((r) => setTimeout(r, 900));
        while (Date.now() < deadline) {
          try {
            const headers = Object.assign({ "X-Console-Lang": currentLang }, sessionBearer ? { Authorization: "Bearer " + sessionBearer } : {});
            const resp = await fetch(basePath + "/v1/admin/version", { cache: "no-store", credentials: "same-origin", headers });
            if (resp.ok) {
              const data = await resp.json().catch(() => ({}));
              const liveVer = data && data.currentVersion ? String(data.currentVersion) : "";
              if ((expectedVersion && liveVer === expectedVersion) || (sawDowntime && liveVer)) {
                if (progEl) {
                  progEl.style.color = "var(--ok)";
                  progEl.innerHTML = esc(tr("重启完成，当前已运行 v" + (liveVer || expectedVersion) + "，正在刷新控制台...", "Restarted on v" + (liveVer || expectedVersion) + ". Reloading console..."));
                }
                setTimeout(() => { window.location.reload(); }, 900);
                return;
              }
            } else if (resp.status === 401 && sawDowntime) {
              if (progEl) {
                progEl.style.color = "var(--ok)";
                progEl.innerHTML = esc(tr("服务已重启完成，正在刷新页面...", "Gateway restarted. Reloading page..."));
              }
              setTimeout(() => { window.location.reload(); }, 900);
              return;
            } else if (resp.status >= 500) {
              sawDowntime = true;
            }
          } catch {
            sawDowntime = true;
          }
          await new Promise((r) => setTimeout(r, 900));
        }
        if (progEl) {
          progEl.style.color = "var(--warn, #d97706)";
          progEl.innerHTML = esc(tr("等待重启超时，请手动刷新页面查看最新版本号。", "Restart wait timed out. Refresh the page to check the running version."));
        }
      };

      const runSelfUpdateAction = async (endpoint, targetVer, triggerBtn, busyLabel) => {
        const progEl = $("selfUpdateProgressBox");
        const applyBtn = $("applySelfUpdateBtn");
        const rbBtn = $("rollbackSelfUpdateBtn");
        if (applyBtn) applyBtn.disabled = true;
        if (rbBtn) rbBtn.disabled = true;
        if (triggerBtn) triggerBtn.innerHTML = '<span class="inline-spin"></span> ' + esc(busyLabel);
        if (progEl) {
          progEl.style.display = "block";
          progEl.style.color = "var(--fg)";
          progEl.innerHTML = '<span class="inline-spin"></span> ' + esc(busyLabel);
        }
        try {
          const res = await api(endpoint, { method: "POST", body: JSON.stringify({}) });
          const nextVer = (res && (res.installedVersion || res.targetVersion)) || targetVer || "";
          if (progEl) {
            progEl.style.color = "var(--ok)";
            progEl.innerHTML = '<span class="inline-spin"></span> ' + esc(tr("已切换至 v" + nextVer + "，正在优雅保存数据并重启网关...", "Switched to v" + nextVer + ". Flushing state and restarting gateway..."));
          }
          await pollUntilRestarted(nextVer, progEl);
        } catch (err) {
          const msg = err && err.message ? err.message : String(err);
          if (progEl) {
            progEl.style.color = "var(--err, #dc2626)";
            progEl.textContent = tr("操作失败：", "Failed: ") + msg;
          }
          notify(msg, true);
          if (applyBtn) {
            applyBtn.disabled = false;
            applyBtn.textContent = tr("一键更新至 v" + (v.latestVersion || "") + " 并重启", "Update to v" + (v.latestVersion || "") + " & Restart");
          }
          if (rbBtn) {
            rbBtn.disabled = false;
            const rbTgt = (v.selfUpdate && (v.selfUpdate.previousVersion || v.selfUpdate.builtinVersion)) || "";
            rbBtn.textContent = tr("回滚至 v" + rbTgt, "Rollback to v" + rbTgt);
          }
        }
      };

      if ($("applySelfUpdateBtn")) {
        $("applySelfUpdateBtn").onclick = async () => {
          const ok = await uiConfirm({
            title: tr("确认一键热更新至 v" + v.latestVersion, "Apply Self-Update to v" + v.latestVersion),
            desc: tr(
              "确认立即下载并更新至 v" + v.latestVersion + " 吗？服务将在数据落盘后平滑重启（约 2–5 秒）。",
              "Download and apply v" + v.latestVersion + " now? The gateway will flush state and restart (~2–5s)."
            ),
            okText: tr("立即更新", "Update Now")
          });
          if (!ok) return;
          void runSelfUpdateAction("/v1/admin/update/apply", v.latestVersion, $("applySelfUpdateBtn"), tr("正在下载并校验更新包...", "Downloading & verifying bundle..."));
        };
      }
      if ($("rollbackSelfUpdateBtn")) {
        $("rollbackSelfUpdateBtn").onclick = async () => {
          const rbTgt = (v.selfUpdate && (v.selfUpdate.previousVersion || v.selfUpdate.builtinVersion)) || "";
          const ok = await uiConfirm({
            title: tr("回滚至 v" + rbTgt, "Rollback to v" + rbTgt),
            desc: tr("确认回滚至 v" + rbTgt + " 并立即重启服务吗？", "Rollback to v" + rbTgt + " and restart the gateway now?"),
            okText: tr("确认回滚", "Rollback"),
            danger: true
          });
          if (!ok) return;
          void runSelfUpdateAction("/v1/admin/update/rollback", rbTgt, $("rollbackSelfUpdateBtn"), tr("正在准备回滚并重启...", "Preparing rollback & restart..."));
        };
      }
    }
    async function checkAppVersion(force) {
      const recheckBtn = $("recheckVersionBtn");
      if (force && recheckBtn) {
        recheckBtn.disabled = true;
        recheckBtn.innerHTML = '<span class="inline-spin"></span> ' + esc(tr("检查中...", "Checking..."));
      }
      try {
        const v = await api("/v1/admin/version" + (force ? "?force=1" : ""));
        cachedVersionInfo = v;
        if ($("sidebarBrandVer") && v.currentVersion) {
          $("sidebarBrandVer").textContent = "v" + v.currentVersion;
        }
        updateVersionPill(v);
        if (force && $("updateModal").classList.contains("open")) {
          renderUpdateModal(v);
          notify(v.hasUpdate ? tr("发现新版本 v" + v.latestVersion, "Update available: v" + v.latestVersion) : tr("当前已是最新版本。", "You are up to date."));
        }
      } catch {
        if (force) notify(tr("检查更新失败，请稍后重试。", "Failed to check for updates."), true);
      } finally {
        if (force && recheckBtn) {
          recheckBtn.disabled = false;
          recheckBtn.textContent = tr("重新检查更新", "Check Updates");
        }
      }
    }
    if ($("recheckVersionBtn")) {
      $("recheckVersionBtn").onclick = () => void checkAppVersion(true);
    }
  </script>
</body>
</html>`;
}
