# aws-quick2api

简体中文 | **[English](./README_EN.md)**

[![Release](https://img.shields.io/github/v/release/kuk-888/aws-quick2api?display_name=tag&sort=semver&style=flat-square)](https://github.com/kuk-888/aws-quick2api/releases)
[![GHCR](https://img.shields.io/badge/GHCR-aws--quick2api-2496ED?logo=docker&logoColor=white&style=flat-square)](https://github.com/kuk-888/aws-quick2api/pkgs/container/aws-quick2api)
[![Community: LINUX DO](https://img.shields.io/badge/Community-LINUX%20DO-1f2937?style=flat-square)](https://linux.do)
[![Telegram](https://img.shields.io/badge/Telegram-%E4%BA%A4%E6%B5%81%E7%BE%A4-26A5E4?logo=telegram&logoColor=white&style=flat-square)](https://t.me/+-2B2GA8qESpjYWZl)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)

面向 **AWS Quick** 的单进程 **OpenAI & Anthropic 双协议 API 网关**。可在 Linux、Docker、macOS、Windows 上独立运行，无需安装官方桌面端，内置轻量化 Web 管理台（`aws-quick-admin`）。

> **免责声明**：本项目为独立第三方开源项目，定位为 **OpenAI / Anthropic 协议适配与 WebSocket / EventStream 反向代理技术学习研究工具**，与 Amazon Web Services (AWS) 无任何官方关联或背书。仓库不包含任何 AWS 闭源二进制或专有资产；请务必仅使用本人合法自有账号授权并严格遵守上游服务条款，严禁用于商业中转、转售、批量注册或任何违反服务条款的用途，使用者需自行承担全部合规责任。

> [!TIP]
> **交流群 & 问题反馈**：欢迎加入 [**Telegram 官方交流群**](https://t.me/+-2B2GA8qESpjYWZl)（版本更新通知、部署答疑、客户端接入交流），或直接提交 [**GitHub Issue**](https://github.com/kuk-888/aws-quick2api/issues)。

---

## 主要特性

- **OpenAI & Anthropic 双协议接口**：同时提供 OpenAI（`/v1/chat/completions`、`/v1/responses`、`/v1/models`）与 Anthropic（`/v1/messages`、`/v1/messages/count_tokens`）端点，支持 SSE 流式输出、标准 `stop` / `stop_sequences` 流式停用词截断（命中立即发上游 `stop_generation` 省配额且不误伤思考块与工具 JSON）、工具调用（Tool/Function Calling）、思考链与多模态识图（Base64 及带 SSRF 防护的 10 MB 内远端图片）。
- **免客户端多账号接入**：
  - Web 管理台内置 **2 步 OAuth PKCE 网页授权**（自动发现租户分片、90 天自动续期、自动提取真实邮箱与用户名）。
  - 支持浏览器 `Copy as cURL` 导入 Cookie、JSON 批量导入导出，以及 macOS 本机 `local-outpost` 会话复用。
- **长上下文与流式稳定性**：
  - 单帧安全上限提升至 **`59.6 KB`**（系统+工具桥接内联槽位 `44 KB`，配合 8 档分级 Schema 压缩 + 按系统提示词实时线层字节动态预算 + 300–700 极端超多 MCP 工具二分截断保底，完整支持 Claude Code `2.1.x` `messages[]` `role: "system"`、`ToolSearch` 延迟加载、`100–350+` 个 MCP 工具、196 KB Auto-Mode 分类器与 Codex CLI `namespace`/`apply_patch` 不切断 JSON）；超长上下文在 OAuth 账号下自动走 AWS Quick **原生带外 `.txt` 附件上传**（动态按真实 UTF-8/JSON 字节密度二分内联，上传同时并行推测拨号 WS 省去 ~1s 握手耗时；60s DLP 轮询校验 + 重型 `>44 KB` 系统提示词下仍保底保留用户最新提问 + 第 2 轮热续传；上传遇 401/429 直接刷新或切号而不静默降级）；非 OAuth 账号按 `≤59.6 KB` 安全分片（内置 45s `turn_usage` 兜底与最高 12 块保护上限）；流式请求超 16 KB 或带工具调用时在获取上游槽位后提前发 `HTTP 200` + `: keepalive` 心跳（Anthropic 协议首帧后发标准 `event: ping`），既保留预租约真实 `429` 状态码又避免 Cloudflare `524` 超时；多段深度思考与云端工具轮次自动重置思考计时，避免长思考任务中途误报 `504`。
  - **11 款主流编码客户端与野生工具链深度兼容**：通过统一声明式档案库原生适配 **Claude Code、Codex CLI、Cursor、Windsurf、Cline、Roo Code、Kilo Code、OpenCode、ZCode（智谱）、DeepSeek Harness（DSH）、Antigravity / Gemini / GitHub Copilot**（及小米 MiMo、Cherry Studio 等三协议客户端）；流式与非流式双路径内置**大小写工具名无歧义自动归一**（如 `Read → read`、`BASH → bash`，根治小写工具客户端报 `unknown tool`）与 **RFC-8259 非法反斜杠自动修复**（自动修复 Bash 正则 `\s`/`\d`/`\w`/`\.` 及常见 Windows 非 JSON 路径转义如 `C:\Users\...`、`src\utils\...`，保证 `JSON.parse` 100% 合法）。
  - 内置流式 XML 净化器：自动将 AWS Quick 私有的 `<decision>` / `<decisions>` / `<artifact>` 交互标签转为标准 Markdown，同时保护代码块原样输出。
- **自定义 Agent 自动绑定与零污染工具桥接**：
  - 默认开启 `AUTO_ENSURE_CODING_AGENT=true`：首次调用未绑定 Agent 的账号时，自动通过 AWS Quick 原生 WebSocket 协议查找已有自定义 Agent 或按模板创建并发布 `Coding Assistant`，持久化写入 `.env`（后续 0ms 额外开销）。
  - 自定义 Agent 生效后自动切换极简工具桥接（去除长篇防拒答文案，Opus / Sonnet 保持 `user_message` 零注入），稳定支持 Claude Code / Codex CLI / Witan 发起本地文件、`.env`、终端、MCP、Skill、`apply_patch` 等调用。
  - Web 管理台「路由与策略」支持热更新 `AUTO_ENSURE_CODING_AGENT` 开关与全局默认提示词模板 `CUSTOM_AGENT_PROMPT`；「凭证池」点击任意账号的 **Agent** 按钮即可实时查看该账号下所有自定义 Agent、一键切换/恢复默认、一键自动创建绑定，或**在线编辑并热发布已有 Agent 提示词到 AWS Quick**。
- **防误拦截净化与云工具劫持透明恢复**：
  - 自动无害剥离第三方 CLI 高危账单头（`x-anthropic-billing-header`）、柔化冲突身份头并将出站 `<system-reminder>` 转为中性注释（不影响前缀哈希与热续传）；遇到 AWS Quick 云端内置工具误劫持本地工具调用时自动干净冷重试（严格死守用户选择的模型与思考程度，绝不擅自改写用户提问或静默降级）。
- **多账号分组隔离、调度与独立代理**：
  - 支持余量感知（`quota-aware`：严格隔离保护 `<15%` 残血号，其余健康号先按当前并发摊平、并发相同时优先 `>=40%` 顶档并按分组独立轮询防单号热点与跨组饿死）、最少并发（`least-busy`）、轮询（`round-robin`）与会话粘性亲和；额度耗尽自动熔断，遇到 401/429/502/503/529/`Service is busy` 自动短退避切换健康账号（仅解绑当前失败会话粘性、零连锁冷启动）。
  - 支持**账号分组与子 Key 绑定隔离**：在「凭证池」中可随时新建、重命名、删除分组并通过下拉弹窗为单号或勾选账号批量分配分组；在「网关子密钥」中可将指定 `sk-aq-...` 绑定到某一分组并执行**严格组内调度**（仅调度该分组内账号，组内无可用号或额度耗尽直接明确报错，绝不跨组或回退全局池），账号改组/删组立即驱逐旧亲和与热连接并实时生效，实时请求日志同步记录分组与命中账号。
  - 零依赖单账号独立出口代理（未配置单号代理时自动兜底读取全局 `HTTPS_PROXY`/`HTTP_PROXY`/`ALL_PROXY` 并遵循含 IPv6/通配符的 `NO_PROXY`），原生支持 `http://`、`https://`、`socks5://`、`socks5h://`（远程 DNS 解析）及常见简写（`ip:port`、`user:pass@ip:port`、`ip:port:user:pass`），内置出口代理 `ECONNRESET` 瞬态断连自动重试。
- **无痕隐私与独占 WS 长连接热续传**：
  - 默认开启**原生无痕模式（`incognito: true`）+ 单会话独占 WebSocket 长连接保活热续传**：既不写入 AWS 云端历史记录、不刷爆官方侧边栏，又能像官方桌面端一样全协议增量续传（通用 IDE 动态外壳归一化，兼容 Claude Code / Codex CLI / Cursor / Cline / Roo / Kilo / Witan 等动态改写上下文标签仍保持高命中率），多轮首字低至 **1.2~3.2s**；5 重隔离锁杜绝串话，断连自动无感降级 `59.6 KB` 满载分片零失忆；关闭无痕时同步支持云端 `thread_id` 断连重连续传。
- **内置 Web 管理台（`aws-quick-admin`）**：
  - 访问 `/dashboard` 即可使用（中英双语、浅色/暗色主题）：总览图表与路由模型统计、6 档凭证状态多选筛选（在线可用 / 短时冷却 / 月度耗尽 / 令牌失效可重登 / 异常停用 / 手动停用）、实时配额刷新与订阅周期状态、异常凭证一键重测或重新授权恢复、下拉式分组管理与批量分配、工具栏折叠下拉与全站统一二次确认、一键批量清理云端会话、`sk-aq-...` 子密钥管控（绑定凭证分组/模型白名单/并发/限额/有效期）、路由配置即改即存与实时请求追踪。

---

## 架构简图

```mermaid
flowchart LR
  C["OpenAI / Anthropic 客户端<br/>Claude Code / Cursor / Cherry Studio / Cline"] -->|"HTTP / SSE"| G
  subgraph G["aws-quick2api (Node.js + TypeScript)"]
    A["鉴权与子密钥"] --> P["协议层<br/>OpenAI & Anthropic"]
    P --> E["执行引擎"]
    W["Web 管理台 (/dashboard)"] -.-> A
  end
  E -->|"本地会话（可选）"| O["Amazon Quick (macOS)"]
  E -->|"HTTPS / WSS（支持独立代理）"| Q["AWS Quick Cloud"]
```

---

## 界面预览

### 总览监控

![总览监控](./docs/screenshots/overview.png)

### 凭证与额度池

![凭证与额度池](./docs/screenshots/credentials.png)

<details>
<summary>展开查看更多管理台页面（网关子密钥 / 模型权限 / 路由与无痕策略）</summary>

#### 网关子密钥与快捷接入
![网关子密钥](./docs/screenshots/subkeys.png)

#### 模型权限管理
![模型权限管理](./docs/screenshots/models.png)

#### 路由、亲和与无痕策略
![路由与亲和策略](./docs/screenshots/routing.png)

</details>

---

## 凭证导入教程

启动服务并登录管理台（`http://127.0.0.1:3456/dashboard`）后，点击右上角 **「+ 添加凭证」**，提供两种常用接入方式：

### 方式一：网页 OAuth 授权（推荐 · 90 天自动续期）

无需安装官方桌面客户端，按弹窗内的 2 步向导操作即可（支持全网多区域租户自动发现、自动提取邮箱与姓名）：
1. 点击 **「复制第 1 步链接（识别账号）」**，在已登录 AWS Quick 的浏览器中打开；页面跳转到 `localhost:18080/callback?...` 后复制浏览器地址栏完整 URL 粘贴回输入框，自动进入第 2 步；
2. 复制第 2 步授权链接在浏览器点击 **Allow access**，同样将回调 URL 粘贴回来即完成入池。

![OAuth 2 步授权向导](./docs/screenshots/oauth-wizard.png)

### 方式二：浏览器 Cookie 导入（短期备用）

1. 在已登录 `quick.aws.com` 的浏览器按 `F12` 打开开发者工具 → 切到 **Network（网络）** → 右键任意 `quick.aws.com` 请求选择 **Copy → Copy as cURL**：

![浏览器 Copy as cURL](./docs/screenshots/cookie-step1-curl.png)

2. 切换到弹窗的 **「Cookie 导入」** 标签页，直接粘贴刚才复制的 cURL 命令，点击 **「确认导入并同步额度」** 即可（也支持在下方展开「更多选项」为单个账号绑定独立代理）：

![粘贴 cURL 完成导入](./docs/screenshots/cookie-step2-import.png)

---

## 模型映射与实测路由参考

| 模型 ID | 模式 | 默认思考强度 | 实测大概率路由底层模型 | 适用场景 |
| :--- | :--- | :--- | :--- | :--- |
| `quick-fast` | `fast` | `off` | `us.anthropic.claude-haiku-5-5` | 轻量极速、日常问答与高并发 |
| `quick-balanced` | `balanced` | `off` | `us.anthropic.claude-sonnet-5-5` | 均衡主力、**Claude Code / IDE 日常编码与工具调用首选默认** |
| `quick-balanced-think` | `balanced` | `medium` | `us.anthropic.claude-sonnet-5-5` | 均衡主力 + 深度思考 |
| `quick-smart` | `smart` | `off` | `us.anthropic.claude-sonnet-5` / `us.anthropic.claude-opus-5-5`（动态路由） | 旗舰推理、复杂任务与架构设计 |
| `quick-smart-think` | `smart` | `high` | `us.anthropic.claude-sonnet-5` / `us.anthropic.claude-opus-5-5`（动态路由） | 旗舰推理 + 高强度深度思考 |
| `quick-advanced` | `advanced` | `high` | 视账号 Advanced 权限而定 | 高级工作流（需账号具备对应订阅权限，无权限时可在管理台禁用） |

> **说明（重要）**：底层模型完全由 AWS Quick 服务端根据档位、账号订阅与实时调度策略动态分配（客户端无法强制指定底层模型 ID）。截至实测，`fast` 通常落 `claude-haiku-5-5`（1M 上下文），`balanced` 通常落 `claude-sonnet-5-5`，**`smart` 当前由 AWS 动态路由，可能落 `claude-sonnet-5` 或 `claude-opus-5-5`**（随 AWS 上游调度策略随时调整）。**客户端选型参考**：`quick-balanced`（通常路由至更新一代的 `claude-sonnet-5-5`）在工具调用兼容性与响应延迟上表现最为均衡，推荐作为 Claude Code / IDE 日常编码主力默认模型；当观测到当前订阅在 `smart` 档路由至 `claude-opus-5-5` 或需复杂深度推理时，可按需切换 `quick-smart` / `quick-smart-think`。默认 `SHOW_ROUTED_MODEL_IN_THINKING=true` 时，在开启思考（`effort != off` 或上游实际输出思考流）的轮次首行实时展示档位、思考程度及观测到的底层实际模型（`routed=` / `routed≈`；非流式直接输出精确 `routed=`），同时保持纯文本 `effort=off` 回复纯净不注入伪思考块；所有请求均返回 `x-quick-mode`、`x-quick-effort` 响应头（非流式请求及已观测槽位的流式请求同步返回 `x-quick-routed-model`，全新冷槽首次流式请求在 `turn_usage` 到达前以思考块头或控制台请求日志为准）、OpenAI `system_fingerprint` 与控制台请求日志，支持在管理台「路由与策略」随时热切换为 `true` / `always` / `false`。
>
> **别名与参数覆盖**：原生兼容 Claude 常用模型别名（`claude-sonnet-4-6`、`claude-opus-4-6`、`claude-fable-5-2` / `fable` 等）、Codex CLI 默认模型（`gpt-5-codex`、`gpt-5.1-codex*`、`gpt-5.2-codex*`、`gpt-5.3-codex*`、`codex-latest` 映射 `quick-smart`，`codex-mini*` 映射 `quick-fast`）及带括号说明的写法（如 `quick-balanced(Sonnet)`、`quick-smart(max)`），支持通过 `reasoning_effort`、`reasoning.effort`、`thinking.enabled`、`output_config.effort`、`enable_thinking`、`-max` 后缀或方括号语法（`quick-smart[effort=max]`）按请求覆盖并原生透传思考强度（`off` / `low` / `medium` / `high` / `max`）。

---

## 快速开始

### 环境要求
- Node.js `>= 22.13.0`（或 Docker）

### 本地运行

```bash
git clone https://github.com/kuk-888/aws-quick2api.git
cd aws-quick2api
npm install
npm test

cp .env.example .env
# 可选：在 .env 里设置强随机的 ADMIN_PASSWORD（公网部署必填）；GATEWAY_TOKEN 留空即可，
# 首次启动会自动生成 sk-aq-... 密钥，到管理台「网关子密钥」复制。示例里的占位值会被启动检查拒绝。
npm start
```

### Docker Compose 运行

默认使用已发布的双架构（`linux/amd64`、`linux/arm64`）GHCR 镜像（`ghcr.io/kuk-888/aws-quick2api:latest`）：

```bash
cp .env.example .env
docker compose up -d
```

后续更新镜像：

```bash
docker compose pull && docker compose up -d
```

如需从本地源码自行构建，可在 `docker-compose.yml` 中注释 `image:` 并取消注释 `build: .`，执行 `docker compose up -d --build`。

> **无损升级与网页一键热更新（凭证、子密钥与账本均不会丢失）**：所有运行态持久化数据均与程序代码/镜像解耦——凭证池与路由配置原子保存在 `./data/pool-state.json`（低频增删改与 OAuth 轮换同时异步镜像回可写的 `.env` 兜底防丢），网关子密钥（`gateway-keys.json`）、模型开关（`model-access.json`）、用量账本（`usage-ledger.json`）、纯元数据请求审计日志（`request-traces.json`）与管理会话保存在 `./data/`：
> - **网页一键热更新（Docker & 源码通用，无需 `docker.sock`）**：升级到含 `bootstrap.js` 引导器的新版本后（Docker 拉一次新镜像、源码通过 `npm start` 或 `node dist/src/bootstrap.js` 启动），后续版本可直接在 Web 管理台右上角点击版本胶囊 → **「一键更新并重启」**。内置强制 `SHA256SUMS.txt` 校验、原生依赖指纹 `depsHash` 保护、启动崩溃 5 秒自动回滚与手动一键回滚（仅当某次大版本变动 `sharp`/`ws` 等底层依赖时会自动拦截并引导执行终端命令）。
> - **Docker 终端升级**：保留 `./.env` 和 `./data`，执行 `docker compose pull && docker compose up -d` 即可无损升级（升级后内置镜像版本 `>=` 热更缓存版时自动切换回镜像内置版）；
> - **源码终端升级**：保留 `.env` 和 `data/`，执行 `git pull && npm ci && npm run build` 后重启服务（推荐 `npm start` / `node dist/src/bootstrap.js`）；
> - **仅从 `<= v0.1.15` 升级 Docker 时一次性操作**：`v0.1.16+` 镜像已切换为非 root 用户（`node`，UID/GID `1000:1000`）运行并启用最小权限，若宿主机旧的 `./data` 或 `.env` 归 `root` 所有，首次升级前请执行一次 `chown -R 1000:1000 data .env`。

- **Web 管理台**：`http://127.0.0.1:3456/dashboard`
- **OpenAI Base URL**：`http://127.0.0.1:3456/v1`
- **Anthropic Base URL**：`http://127.0.0.1:3456`

---

## 环境变量

完整模板见 [.env.example](./.env.example)：

| 变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `HOST` / `PORT` | `127.0.0.1` / `3456` | 监听地址与端口（Docker 内为 `0.0.0.0`） |
| `GATEWAY_TOKEN` | - | 可选的首次引导令牌，支持逗号分隔多个。仅在首次启动时种入后台并标记 `.env`；之后以管理台为准：在管理台删除即永久撤销（重启不会再生成），从 `.env` 删除或更换则下次重启移除/替换对应密钥。留空会自动生成随机密钥。占位值（如 `sk-aq-change-me`）会被拒绝启动 |
| `ENABLE_DASHBOARD` | `true` | 是否启用 Web 管理台（`false` 关闭全部管理台路由） |
| `ADMIN_PASSWORD` | - | 管理台密码（公网部署必填；留空时仅允许 `127.0.0.1`/`::1` 初始化） |
| `QUICK_TOKENS` | `local-outpost` | 上游凭证（也可启动后直接在管理台用 OAuth 或 Cookie 添加） |
| `DISABLED_MODELS` | - | 需隐藏的模型 ID，逗号分隔（如当前订阅未开通 Advanced 权限可填 `quick-advanced`） |
| `INCOGNITO` | `true` | 原生无痕模式，不落云端历史（管理台支持热切换）。**多凭证轮询 / 需云端零留存**保持 `true`；**个人独享 / 高并发**（如 Claude Code 多子代理）建议设为 `false`，WS 断开或被并发驱逐后仍可凭云端 `thread_id` 热续传，显著减少冷重放 |
| `WEB_SEARCH_ENABLED` | `true` | 开启 AWS Quick 原生联网搜索 |
| `SHOW_ROUTED_MODEL_IN_THINKING` | `true` | 控制思考块首行是否展示档位、思考程度与实时观测到的底层实际模型（兼容别名 `SHOW_THINKING_METADATA`；支持在管理台「路由与策略」热切换并持久化至 `pool-state.json`，仅向下游输出绝不回传上游、零审查影响）：`true`（默认，仅在开启思考或上游输出思考流时显示 `routed=`/`routed≈`，纯文本 `effort=off` 与显式禁用思考时保持纯净不注入）、`always`（强制全显，含 `effort=off` 与显式禁用思考的请求）、`false`（关闭思考块头，仍保留 `x-quick-*` 响应头与后台日志） |
| `AWS_QUICK_LOCALE` | `en-US` | 上行区域语言 |
| `AWS_QUICK_APP_VERSION` | `1.2.4759` | 桌面端版本号请求头覆盖 |
| `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY` | - | 全局默认出口代理（兼容大小写与 `NO_PROXY`；单账号 `http://`/`https://`/`socks5://` 及简写代理可在管理台单独覆盖） |
| `SANITIZE_CLIENT_SYSTEM_PROMPT` | `false` | 三档主策略（管理台支持热切换，默认 `false` 最小改动）：`false`（纯聊天 100% 原样透传；带工具时仅剥离第三方 CLI/IDE 品牌身份撞车句与 Codex 样板，保留全部业务规则）、`whitelist`（白名单瘦身：纯聊天与自建业务 API 原样保留；遇到 Claude Code / Codex CLI / Cursor / Windsurf / Cline / Roo / Kilo / OpenCode / ZCode / DSH / Antigravity 等 11 款重型 IDE 外壳时仅提取工作目录、官方规则文件（`CLAUDE.md`/`CLAUDE.local.md`/`.claude/rules`、`AGENTS.md`/`AGENTS.override.md`/`AGENTS.local.md`、`.cursor/rules`、`.windsurf/rules`、`.clinerules`/`.cline/rules`、`.roo/rules`、`.kilo/rules`/`.kilocode/rules`、`GEMINI.md`/`.agents/rules`/`.agent/rules`、`.github/copilot-instructions.md`/`.github/instructions/`）、自定义 `<skills>` 与 `ToolSearch` 列表，**重型 IDE / 公益站 / `smart` 推荐**）、`strip`（纯净模式：丢弃客户端 `system` 文本，仅保留 `<tool_call>` 协议与 JSON 格式约束）；旧版 `true` 深度柔化档后端仍静默向后兼容 |
| `MAX_INFLIGHT_PER_KEY` / `RATE_LIMIT_COOLDOWN_MAX_MS` | `4` / `300000` | 单账号最大并发在途数（`1–16`，默认 `4`，兼顾上游 5 条 WS 连接余量）与 429 限流指数退避封顶时长（毫秒，默认 `300000` / 5 分钟，`0` 视为默认） |
| `TRUST_PROXY` | `loopback` | 反向代理真实客户端 IP 信任策略：`loopback`（默认，信任本机 `127.0.0.1`/`::1` 反代）、`private`（信任 Docker 桥接/K8s/内网多层反代）、`cloudflare`、`all`（信任本机/内网多层反代与 Cloudflare 边缘网段，同时封堵公网非 CF 直连伪造 `X-Forwarded-For`/`CF-Connecting-IP`）、`off`（直连不信转发头）或自定义反代 IP/CIDR 列表 |
| `WARM_SESSION_TTL_MS` / `PARKED_WS_IDLE_TTL_MS` / `MAX_WARM_SESSIONS` | `3600000` / `3600000` / `256` | 单账号单 WS 16 路热会话复用缓存与空载保活时长（直连 OAuth 默认 60 分钟；走出口代理或 Web Cookie/Outpost 模式自动封顶 25 分钟以规避代理空闲断流） |
| `UPDATE_CHECK_REPO` | `kuk-888/aws-quick2api` | 管理台新版本提示仓库（设为 `off` 关闭） |
| `DISABLE_SELF_UPDATE` | `false` | 设为 `true` 可彻底禁用 Web 管理台一键热更新与回滚接口 |

---

## 已知限制

- **采样参数（`temperature` / `top_p` / `max_tokens` / `stop` / `seed`）**：上游不强制执行；网关兼容接收并通过响应头声明。
- **`response_format` 与 `n > 1`**：已三协议兼容结构化 JSON 输出（OpenAI Chat `response_format`、`Responses` `text.format`、Anthropic `output_config.format` 均以软约束桥接至上游，不返回 `400`）；`n > 1` 暂不支持，返回明确 `400` 错误。
- **附件**：支持图片（PNG/JPG/WebP/GIF，单轮最多 10 张，超限返回明确 `400`）与 PDF/文档（Anthropic `document`、OpenAI Chat `file`、Responses `input_file`，单轮最多 5 份，超限返回明确 `400`）。OAuth 与 Web Cookie 凭证下多图（≥2 张或 >20KB）与 PDF 等二进制文件直接走原生带外附件通道高清无损上传（单文件上限 10MB，上传失败显性报错不静默降级），其他凭证或单张小图使用 `sharp` 等比压缩内联。暂不支持音频。
- **非对话接口**：不支持 Embeddings、文生图、TTS 与 Whisper。

---

## 社区

- 问题反馈与功能建议欢迎提交 [GitHub Issues](https://github.com/kuk-888/aws-quick2api/issues)。
- 交流与使用反馈欢迎加入 [Telegram 交流群](https://t.me/+-2B2GA8qESpjYWZl)。
- 感谢 [LINUX DO](https://linux.do) 社区提供开放、友善的技术交流平台。

---

## License

[MIT](./LICENSE)
