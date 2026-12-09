# Current State

## 2026-12-09 v0.2.6 post-release verification found a blocking update defect

- **发布结果**：`v0.2.6` Release 于 2026-12-09T16:06:45Z 发布，五个作业全部成功；四个资产与候选摘要一致（linux `332f00ae…`、windows `823bc596…`、`update-manifest.json` 8,468 B、`update-manifest.json.sig` 64 B）。
- **真实更新检查失败**：在托管 0.2.5 实例上调用 `POST /api/v1/updates/check` 返回 `UPDATE_CHECK_FAILED`。直接调用 `fetchLatestRelease` 复现出 `Response size mismatch`。
- **根因**：GitHub 的 Release API 以 gzip 返回（`content-encoding: gzip`），`content-length` 是压缩后的长度，而 `packages/update-core/src/download-policy.ts` 用解压后的字节数与它比较（实测 4,856 对 14,977），因此必然失败。该缺陷同时存在于 0.2.5 与 0.2.6，意味着**任何已安装实例都无法自动更新到 0.2.6**。
- **修复**：仅当响应没有传输编码（或为 `identity`）时才做长度一致性校验；新增回归用例覆盖 gzip 场景。`@filestation/update-core` 测试 10/10 通过。用修复后的构建调用 `fetchLatestRelease` 能成功取到 v0.2.6 并验证签名，两个平台摘要与证据一致。
- **第二个环境问题**：本机 Node 的证书包无法验证 `github.com`（`unable to get local issuer certificate`），而 `api.github.com` 正常；加 `--use-system-ca` 后恢复正常。这不属于代码缺陷，但说明升级验收环境需要显式信任系统根证书。
- **影响与后续**：0.2.6 的 `confirmedUpdate` 与 `rollbackBeforeCommit` 无法完成，不能标记为 passed。修复需要作为 0.2.7 发布；已安装的 0.2.5/0.2.6 必须按 `UPDATING.md` 做一次性手动 bootstrap 才能到达 0.2.7，之后的自动更新才可用。提交前故障回滚仍缺少可复用的受控故障注入手段，需要在 0.2.7 的验收里补上。

## 2026-12-09 v0.2.6 manual checks on the candidate artifact

All of the following ran against the extracted 0.2.6 Windows artifact (`C:\FS-accept\candidate-win\filestation-v0.2.6-win-x64`, static serving on `127.0.0.1:8126`), not against the managed install, because the managed layout runs the packaged 0.2.5 release until an update happens.

- **375px interactions** (`manual.viewport375px`): at 375×667 the files page renders the banner with the folder drawer button, the upload drop zone with both buttons, and file cards (not a table) with all seven actions. The share dialog opens with its protection radios, download limit and expiry inputs, and the folder drawer opens full-width with 新建根文件夹 and the folder list. All elements were reachable and operable.
- **375px upload success prompt** (`manual.viewport375pxUploadSuccessPrompt`): uploading `sample-375.txt` at 375×667 produced a visible `role="status"` message `sample-375.txt 上传完成。` above the drop zone, and the new card appeared with its actions; nothing was clipped or hidden.
- **TOTP and recovery codes** (`manual.totpRecovery`): `POST /auth/totp/setup` returned a 16-character secret, `POST /auth/totp/confirm` accepted a computed 6-digit code, `POST /auth/recovery/generate` returned 10 one-time codes, subsequent password logins returned `requires_second_factor` with `available_methods: ["totp"]`, `POST /auth/login/totp` and `POST /auth/recovery/verify` both returned access tokens, and `POST /auth/totp/disable` restored password-only login. Codes from the same 30-second window are rejected as reused, so each step waited for the next window.
- **Resume after refresh** (`manual.resumeAfterRefresh`): a pending upload session was recorded, the page was reloaded, the 待续传上传 region listed `resume-check.txt` with 0 % progress and 继续上传/放弃上传 actions, and re-selecting the matching file completed the upload (`resume-check.txt 上传完成。`, 1000 B in the list) with the pending record cleared.
- **Evidence scripts**: `runtime/acceptance/scripts/` holds `fs-acceptance.mjs`, `db-check.mjs`, `update-status.mjs`, `nginx-check.mjs`, `totp-checks.mjs` and `resume-setup.mjs`; they contain no credentials baked in, and the fixture instance uses `admin` / `Admin123456` only inside the isolated acceptance directories.

## 2026-12-09 v0.2.6 candidate 069ca5e acceptance

- **候选来源**：commit `069ca5e7dd6a9e83f77a4236a3db5a47077267af`，CI run `48222165072`，resolve、linux-x64、windows-x64、record 四个作业全部成功。
- **制品摘要**：linux-x64 `sha256:332f00ae6b32666ea4f336713e0441933025a5354e245e8912b64c4f4be24af8`（48,220,574 B），windows-x64 `sha256:823bc59621b82fe7ec8fcf27681390041c1fe21f85f29e33b3d2dde5c5b1def0`（60,772,271 B）。下载后的归档字节与 `artifact-metadata.json` 的大小和摘要逐项一致。
- **Windows 本机验收**（隔离目录 `C:\FS-accept`）：用已发布的 v0.2.5 Windows 制品建立真实旧部署，初始化 `admin` 并上传 `legacy.txt`（sha256 `7e6f382a5190790cb715fee617288e757011929abfb5786b8c57e42e8bb43f97`）；记录旧 PID `24744`、`win32:` 引导标识与进程创建时间后停止进程，bootstrap 的 dry-run 与实跑均以 exit 0 完成。
- **布局与快照**：安装根生成 `current` → `releases/v0.2.5-5507fae81357`、`backups/bootstrap-5507fae81357f3eb0fe6d37a/`（含 `MANIFEST.json`、`legacy-source`、`env`、`database.sqlite`）、`managed-install.json` 与受保护的 `.env`；`preserve` 策略使数据库、存储与临时目录仍指向旧部署原位置。快照 `database.sqlite` 的 `integrity_check` 为 `ok`，外键违例 0，23 张表，4 条迁移记录，1 个管理员账号。
- **托管启动与数据**：`node updater/dist/cli.js launch --root .` 成功，日志标注 `Managed startup` 的 install 与 release；登录通过，旧文件 `legacy.txt` 回读 sha256 与上传前一致，新文件 `after-bootstrap.txt` 上传并回读 sha256 一致；`updater status` 返回 `no-active-update`。
- **需要说明的一点**：bootstrap 把当前运行的旧版本打包为首个托管 release（`v0.2.5-5507fae81357`），0.2.6 本体要经更新通道进入。因此本次验收覆盖的是托管布局、快照、迁移、登录与数据完整性，真实 0.2.5→0.2.6 更新与提交前回滚仍属发布后验证。
- **尚未完成**：Linux Docker 验收（bootstrap、Nginx 根与 `/fs/`、Docker 自更新拒绝）、375px、TOTP/恢复码、刷新续传。验收夹具位于 `C:\FS-accept`（install 约 640 MB / 72,558 个文件，source 约 211 MB / 24,403 个文件），确认后可整体删除。

## 2026-12-09 v0.2.6 Linux container acceptance

- **运行环境**：`node:22-trixie`（glibc 2.41）。`node:20-bookworm` 无法加载制品的 `sqlite3` 原生绑定，报 `version GLIBC_2.38 not found`；这与 v0.2.5 发布说明中「Bookworm/glibc 2.36 不能据此认定未重建制品兼容」一致，Linux 制品要求 glibc ≥ 2.38。
- **容器**：`--init`（tini）启动。缺少 init 时被终止的旧进程会变成僵尸，`/proc/<pid>` 仍存在，bootstrap 以 `old process is still alive` 拒绝执行。
- **bootstrap**：用已发布 v0.2.5 Linux 制品建立旧部署（`admin` 与 `legacy.txt`，sha256 `6f7824dd98faccee3c1b2d370d9a6208172996725677e48b68ba82ab1d1b58e0`），记录 `linux:<boot_id>` 与 `linux-starttime:<第22字段>` 后停止进程；dry-run 与实跑均 exit 0，安装根生成 `current` → `releases/v0.2.5-872990240a1f`、`backups/bootstrap-872990240a1f983b8839f09f/` 与 `managed-install.json`。
- **快照与数据**：快照 `database.sqlite` 的 `integrity_check` 为 `ok`，外键违例 0，23 张表，4 条迁移，1 个账号；托管启动后登录成功，旧文件回读 sha256 一致，新文件 `after-bootstrap.txt` 上传并回读 sha256 一致。
- **Nginx 根路径**：`/` 返回 200 且为 SPA 入口，`/api/v1/auth/status` 经代理返回 200，`/files` 深链回落 `index.html`。
- **Nginx `/fs/` 前缀**：`/fs/`、`/fs/favicon.svg`、`/fs/files/...` 深链与 `/fs/api/v1/auth/status` 全部 200，登录与文件列表正常；创建分享返回 `share_url_absolute = http://127.0.0.1/fs/s/vGZNKkXdaKn57pXbqS813A`，带 `/fs` 前缀。
- **Docker 自更新拒绝**：容器内检测到 `/.dockerenv`，`POST /api/v1/updates/install` 返回 409 与 `DOCKER_MANUAL_UPGRADE`，`/api/v1/updates/status` 为 200。
- **一点说明**：托管安装运行的是打包进来的旧版本，`share_url_absolute` 等 0.2.6 新行为要在直接运行 0.2.6 制品时才可见，因此 Nginx 与分享前缀两项针对候选产物本身验证，bootstrap 与快照针对托管布局验证。

## 2026-12-09 v0.2.6 post-release verification approval

The user approved full acceptance for 0.2.6 with one structural exception: `updateSystem.confirmedUpdate.linuxX64`, `updateSystem.confirmedUpdate.windowsX64`, `updateSystem.rollbackBeforeCommit.linuxX64` and `updateSystem.rollbackBeforeCommit.windowsX64` are verified after publication.

The reason is structural, not scheduling. The updater reads only the repository's latest stable Release, so before v0.2.6 is published an installed 0.2.5 instance can only report "already current"; no signed 0.2.6 candidate exists anywhere it is willing to fetch. Signing also happens only in `release.yml` after the tag is pushed, so the circular dependency recorded in `docs/FUTURE-WORK.md` still stands for this release.

These four checks therefore stay `pending` in `release-evidence/v0.2.6.json` and are listed under `postReleaseVerification`, which binds them to the same candidate (source commit, run ID, both platform digests) and requires a reason, risk and closure condition for each. `scripts/ci/verify-release-gate.mjs` rejects any other pending check and rejects a deferral whose record is not pending. A pending check is never counted as passed.

The closure work is: install the published 0.2.5 on Windows and on Linux, run the real signed update to 0.2.6, inject a controlled failure before COMMITTED for the rollback checks, and record candidate-bound references. Until that is recorded, 0.2.6 acceptance is incomplete.

## 2026-12-09 0.2.6 发布准备

- **定稿范围**：14 个提交，含 MCP `download_file`、批量与文件夹上传、存储占用显示，以及分享基址、旧版 Safari（三处）与客户端 IP 五项修复。
- **版本号**：6 个产品 manifest 与 `package-lock.json` 全部为 `0.2.6`；`validate-version.mjs --version 0.2.6 --tag v0.2.6` 通过，`database_migration` 与 `breaking_changes` 均为 `false`。
- **发布说明**：新增 `release-notes/v0.2.6.json` 与 `CHANGELOG.md` 的 0.2.6 段落，中英双语，`validate-release-notes` 与 `render-release-notes` 均通过；`requires_manual_bootstrap` 为 `false`，`automatic_update_from` 为 `0.2.5`。
- **门禁**：`SUPPORTED_VERSIONS` 增加 `0.2.6`；0.2.6 与 0.2.5 一样要求完整的 `updateSystem`，`manual` 增加 `viewport375pxUploadSuccessPrompt`（该例外不得被后续版本继承），并新增 `postReleaseVerification` 机制，只允许把四项发布后才能验证的更新检查列为待验，且必须与证据候选绑定。首次发布例外仍然只对 0.2.5 生效。
- **版本校验白名单**：`CANDIDATE_TO_TAG_ALLOWLIST` 增加 `release-evidence/v0.2.6.json`，否则证据提交会被判定改动了制品输入。
- **候选构建入口**：`release-candidate.yml` 的默认版本改为 `0.2.6`，对应断言同步更新。
- **证据骨架**：`release-evidence/v0.2.6.json` 已建立，候选提交、运行 ID 与双平台摘要留空，人工与发布前更新检查全部 `pending`。当前门禁会以 `candidate.sourceCommit is missing` 拒绝，这是预期行为：候选构建完成前不得通过。
- **依赖审计**：`npm update cross-spawn ws` 后 cross-spawn 为 7.1.2、ws 为 8.23.1，Critical 从 1 项清零。2026-12-09 快照仍有 2 项 High：`node-tar` 7.5.22 仅由 node-gyp 在构建期解包 npm 包时使用，`react-router` 6 的 ReDoS 需要恶意路由模式而本站路由表是静态的；两项分别计划升级到 tar 8 与 react-router 7，本版按已记录风险接受，未做破坏性升级。
- **测试适配**：`updates.e2e-spec.ts` 与 `update-validation.module.spec.ts` 原先硬编码 `0.2.5`，改为读取 `apps/server/package.json` 的版本，避免每次版本号变更都要改测试。
- **验证**：lint 0/0；typecheck 通过；build 通过；server unit 60 suites / 382 passed / 20 todo；server E2E 18 suites / 144 passed；Web no-cache 25 files / 270 passed；`verify-release-gate.test.mjs` 115 项通过；`release-tools.test.mjs` 通过；`git diff --check` 通过。
- **待办**：候选构建需要把分支推到 GitHub 并运行 `release-candidate` 工作流，取得 source commit、run ID 与双平台摘要；随后完成 Windows 本机与 Linux Docker 的 bootstrap、Nginx、Docker 自更新拒绝、375px、TOTP/恢复码、刷新续传验收，再填写证据并推 tag。

## 2026-12-08 审计 IP、存储占用显示与后续工作记录

- **客户端 IP**：应用此前从不采信 `X-Forwarded-For`，`req.ip` 恒为直连对端地址，反向代理后面的审计、登录锁定与 Token 记录全部落到代理地址（审计再按 /24 匿名化成 `127.0.0.0`）。现在在 `setupFullApplication` 设置 Express `trust proxy`，取值由新环境变量 `FILESTATION_TRUST_PROXY` 控制：默认 `loopback` 只信任本机代理，`loopback,10.0.0.0/8` 可追加网段，`false` 完全关闭，`true` 无条件信任（客户端可伪造，文档已标注风险）。
- **隧道层限制**：当前入口是 SakuraFrp 的 TCP 隧道，Nginx 的 `$remote_addr` 本身就是隧道客户端（`127.0.0.1`），因此后端即使正确读取转发头也只能得到代理地址。要让真实 IP 抵达应用，需要在隧道层保留来源：把隧道改成 HTTP(S) 类型由 frps 注入该头，或启用 FRP `transport.proxyProtocolVersion = "v2"` 并在 Nginx 侧用 `listen ... proxy_protocol` 配合 `real_ip_header proxy_protocol`。两者都会影响现有入口，`deploy/README.md` 记录约束，未擅自修改用户隧道配置。
- **存储占用**：`GET /api/v1/settings` 的 `storage` 段新增只读派生字段 `used_bytes`、`file_count`，按 `status != 'deleted'` 的文件汇总 `SUM(size)` 与 `COUNT(*)`；设置页显示「已用空间 / 上限」与占用进度条。写回时服务端与前端都会剔除这两个派生字段（与 `path` 同样处理），不会持久化。
- **Future Work**：新增「文件与文件夹的批量操作」条目，写明批量删除/移动/延期/分享需要的部分成功语义、单次条数上限与审计要求，并与「文件夹级联删除」互相引用。两者本次都不实施。
- **验证**：lint 0/0；typecheck 通过；build 通过（dist-root 与 dist-fs）；server unit 60 suites / 382 passed / 20 todo；server E2E 18 suites / 144 passed；Web no-cache 25 files / 270 passed；`git diff --check` 通过。

## 2026-12-08 用户报告的三项问题修复

- **子路径部署的分享链接**：分享地址原先只由前端按 `import.meta.env.BASE_URL` 拼接，根路径产物部署在 `/fs/` 后面时分享链接会丢掉 `/fs`。现由服务端生成 `share_url_absolute`：优先取「设置 → 站点设置 → 对外访问地址」（新字段 `site.public_base_url`），其次按 `X-Forwarded-Prefix`、`X-Forwarded-Proto`、`X-Forwarded-Host`/`Host` 自动识别，最后回退到请求自身。设置值必须是 http(s) 绝对地址，拒绝内嵌凭据、查询串、片段、反斜杠、父目录段和重复斜杠；校验在写入时完成，历史损坏值读取时回退自动识别而不让分享功能整体失败。`POST /shares` 与 `GET /shares?file_id=` 都返回该字段，Web 优先使用它，旧版服务端不返回时仍回退到原拼接逻辑；MCP 的 `share_url_absolute` 使用同一解析。`deploy/nginx/filestation.conf` 的 `/fs/api/` 示例补充 `proxy_set_header X-Forwarded-Prefix /fs;`。
- **旧版 Safari 登录后白屏**：`FilesPage` 直接调用 `MediaQueryList.addEventListener('change')`，该 API 从 Safari 14 才有，macOS 10.13 上的 Safari 报 `addEventListener is not a function` 并中断页面渲染。新增 `lib/media-query.ts` 的 `watchMediaQuery`，优先用 `addEventListener`，其次回退到已废弃的 `addListener/removeListener`，两者都没有时返回空退订函数。
- **批量与文件夹上传**：上传区改为多选，最多 200 个文件按顺序逐个上传，显示「第 x/y 个文件」并在结束时汇总成功数量；新增「选择文件夹上传」，按 `webkitRelativePath` 在当前位置下建立虚拟文件夹层级，已存在的同名文件夹复用（先读 `/folders/tree` 建索引，仅对缺失层级 `POST /folders`）。单个文件仍复用原有的初始化、续传记录和分块校验流程，失败不再中断整批。
- **旧版 Safari 无法上传（macOS 10.13 实测）**：分块上传调用 `Blob.prototype.arrayBuffer()`，该 API 从 Safari 14 才有，旧引擎上初始化上传会话后一读分块就抛异常，表现为上传失败、断点续传不可用，而下载与建文件夹正常。新增 `lib/blob-bytes.ts`，原生方法存在时直接用，缺失时回退 `FileReader.readAsArrayBuffer`。文件夹删除返回的 400 是既有的 `FOLDER_NOT_EMPTY` 保护（文件夹内仍有子文件夹或文件），与上传故障无关。
- **旧版 Safari 按钮显示灰底**：Tailwind preflight 的按钮重置规则选择器里含 `:where()`（`button,input:where([type=button]),…`）。Safari 14 之前不支持该伪类，而 CSS 选择器列表只要有一个不合法，整条规则就被丢弃，于是 `background-color: transparent`、`-webkit-appearance` 全部失效，按钮退回系统默认灰底——页面上所有没有显式背景色的按钮（文件夹条目、`+ 新建` 等）都出现灰/黑色块。同一机制也丢掉了 `[hidden]:where(...)` 的 `display:none`。已在 `index.css` 的 base 层补上不依赖 `:where()` 的 `appearance: none` + 透明背景重置和 `[hidden]{display:none}`，并在构建产物中确认新规则存在。
- **验证**：lint 0/0；typecheck 通过；build 通过（dist-root 与 dist-fs）；server unit 58 suites / 364 passed / 20 todo；server E2E 18 suites / 144 passed；Web no-cache 25 files / 269 passed。新增用例覆盖原生与 FileReader 两条读取路径、读取失败分支，以及模拟缺少 `Blob.arrayBuffer` 时的完整上传。
- 产品版本仍为 `0.2.5`，未创建 0.2.6 的发布证据、release notes 或 tag。

## 2026-12-08 0.2.6 前置修复：MCP 下载、ESLint 门禁与根级测试

- **MCP `download_file`（第 12 个工具）**：要求 `files:read`，按 `offset`/`length` 分片读取 active 文件，单次最多 8 MiB 原始字节，返回标准带填充 Base64、`next_offset` 与 `complete`；`offset` 超过文件大小返回 `INVALID_RANGE`，流字节数与请求不符返回 `STORAGE_READ_MISMATCH`，超长读取立即失败，不做无界内存分配。`mcp.tool_called` 审计只在成功读取后写入；缺 scope、越界和文件不存在都在读取存储前拒绝。E2E 覆盖整文件、三次跨 offset 分片与末段截断、零字节文件，以及缺 scope/越界/文件不存在时不触达存储且不留审计。工具清单断言由 11 个改为 12 个。
- **ESLint 9 flat config**：新增仓库根 `eslint.config.mjs`，组合 `@eslint/js`、`typescript-eslint`、`eslint-plugin-react` 与 `eslint-plugin-react-hooks`；`.cjs` fixture 按 CommonJS 处理并关闭 require/unused/redeclare，测试文件允许 `require()`，`import x = require()` 通过 `allowAsImport` 放行。`npm run lint` 以 `--max-warnings=0` 运行，352 个文件 0 error / 0 warning；CI 的 `ci.yml` 与 `release.yml` 各新增一步 Lint。
- **清理 49 处真实 lint 问题**：删除死导入与未使用变量，给空 `catch` 补原因注释，把 `publisher-archive.spec.ts` 与 `bootstrap-scripts.test.mjs` 中 `finally` 内的 throw 改为等价的 promise catch，为控制字符正则加显式豁免，修正 `FileUpload` 清理函数直接读取 ref 的问题；`folders.service.spec.ts` 中无人调用的 QueryRunner mock helper 一并删除。
- **根 `npm test` 修复**：改用 `npm run test --workspaces --if-present`；`apps/web` 的 `test` 从 `vitest`（watch 模式）改为 `vitest run`，并新增 `test:watch` 保留交互用法。`packages/shared` 没有测试脚本不再导致非零退出。
- **`current-link.spec.ts` 超时**：并行负载下该文件超出 Jest 默认 5 秒，显式设置 `jest.setTimeout(30_000)`，与 `update-lock.spec.ts` 一致；单独运行 6 passed / 1 skipped（POSIX 用例在 Windows 跳过）。
- **文档**：`AGENTS.md` 的 7.1、7.3、11.3 改为 lint 可用、根 `npm test` 可用，并修正"仓库没有 CHANGELOG"的过时说法；README 同步 MCP 工具数与下载语义。
- **验证**：lint 0/0（352 文件）；typecheck 通过；build 通过（dist-root 与 dist-fs）；server unit 57 suites / 346 passed / 20 todo；server E2E 18 suites / 144 passed；Web no-cache 23 files / 260 passed；update-core 6 suites / 92 passed / 2 skipped；release gate 108/108；release tools 67/67；`git diff --check` 通过。根 `npm test` 在本机单次运行被执行预算截断在 updater 阶段之后，截断前 server 57 个与 updater 21 个 suite 全部 PASS、无 FAIL，Web 与 update-core 用同一脚本语义单独验证通过。
- 产品版本仍为 `0.2.5`，本轮未创建 0.2.6 的发布证据、release notes 或 tag。

## 2026-11-02 管理员 access JWT session 绑定安全修复

- 独立审阅确认 High/P1：恢复码成功会撤销 `sessions` 行，但既有管理员 access JWT 未绑定 session，因此旧 JWT 在自身过期前仍可访问，并可能继续创建长期 API Token。
- 管理员 JWT 现包含稳定 `sid`；每次 JWT 认证都检查 session 存在、`account_id = sub`、未撤销且未过期。恢复码、登出或其它撤销提交后，旧 access JWT 立即返回 401，不再等待 JWT 到期。
- refresh 轮换改为在同一 session 行原子替换 `refresh_token_hash` 并续期，`sid` 保持稳定；并发刷新只有一个成功，轮换前的 access JWT 在 session 未撤销时仍可用。登出同时按 refresh Cookie 和可选的有效签名 access `sid` 吊销，覆盖 refresh/logout 竞争。
- 历史无 `sid` 管理员 JWT 明确返回 `401 REAUTH_REQUIRED`；Web 当前不会在受保护请求 401 后自动 refresh/重试，用户需整页刷新，由启动时 `checkAuth` 使用仍有效的 refresh Cookie 换取新格式 access JWT；refresh 失效时需要重新登录。session 缺失/账户错配、撤销和过期分别返回 `SESSION_INVALID`、`SESSION_REVOKED`、`SESSION_EXPIRED`。
- 修复仅约束管理员 access JWT；已创建的 API Token、上传 token 及认证已完成的在途请求不因 session 绑定或恢复而被追溯撤销，它们继续遵循各自的 scope、撤销、到期和 owner 规则。
- refresh token 使用 256-bit 稳定 family secret 与逐次 rotation secret；数据库只保存当前完整 token 哈希和 family 哈希。R0→R1→R2 后，R0 不能刷新，但仍可凭 family 登出并撤销当前 R2；refresh 已提交但新 Cookie 尚未送达时同样成立。预升级 UUID Cookie 在每个 session 只保留一个有界兼容哈希，可撤销但不能刷新，避免无界历史或固定代数方案。
- 刷新到期时间在获得 SQLite 写锁后读取。logout 的 refresh/access 撤销在同一 `BEGIN IMMEDIATE` 事务内，数据库写失败会回滚并阻止清 Cookie/成功响应；refresh/logout 共用即时事务队列。
- TDD 集成回归 `session-binding.e2e-spec.ts` 首版 10/10 失败，复现旧 JWT 在恢复/登出后仍访问以及可创建 API Token；追加三代轮换、legacy 多轮、未送达响应、确定性锁等待过期、SQLite trigger 写失败注入，以及 family/rotation 篡改和跨 session 替换拒绝后，最终 18/18 通过。认证相关 unit 4 suites / 66 passed。
- 最终验证：server unit **57 suites / 346 passed / 20 todo**；server E2E **18 suites / 140 passed**；Web no-cache **23 files / 260 passed**（保留既有 error-boundary 预期 stderr）；根 typecheck、build 与 `git diff --check` 通过。首次无权限完整运行因 Windows TEMP/junction/loopback 限制失败，受控权限重跑通过；lint 仍不可用。未发布，未修改 release-evidence。

## 2026-11-01 v0.2.5 首发例外（实施中）

### 2026-11-02 v0.2.5 first-release approval

- 用户明确批准本次 v0.2.5 首发延期原五项：Linux 实机 bootstrap、Linux/Windows 真实 confirmed update、Linux/Windows 提交前回滚；另行批准仅延期 375px 上传成功提示实测。
- 延期只适用于精确候选 `4bf001334df9d2d83f65fcf994a8d6cc76910f7f` 和 run `41391878108`。列入例外集合的字段必须为 pending，未列入的授权字段必须为 passed，任何 failed 均拒绝。
- 2026-11-02 用户在审阅候选完整 commit、RC run 与下方两平台 inner SHA-256 后明确答复“确认用于该候选并继续发布”；该确认仅针对上述六项延期及该候选，不替代受保护签名环境审批。
- 一般 `manual.viewport375px` 不在延期集合中，仍须 passed；TOTP/恢复码、刷新续传、Windows bootstrap、Docker、Nginx、候选来源、双平台摘要、公钥配对与受保护签名审批同样不延期。

### 2026-11-02 v0.2.5 candidate 4bf0013 acceptance

- 候选来源：source commit `4bf001334df9d2d83f65fcf994a8d6cc76910f7f`，RC run `41391878108` completed/success，GitHub `head_sha` 与候选完全一致。Linux artifact `13117834303` 的 inner SHA-256 为 `9cfaae2e5f3677eab5f38b8e333bdabffbbcbeed13b4e60a7b6372498ee1acfe`；Windows artifact `13118538614` 的 inner SHA-256 为 `70c3d3eed782afc9c05f1f5bf0d58094de137fef04b6bc3d1cf0f5a0c654506e`。
- Linux 同包隔离报告通过 Docker/Nginx 自更新拒绝与 root、`/fs/` 访问，TOTP 启用/登录/禁用，恢复码单次使用及旧 access JWT 即时撤销，以及真实中断、页面刷新后的断点续传和最终哈希校验。报告 SHA-256 `3b4f021119eb0e9442f2d10a1e0c74e9f97f8ed7ac10cb174d443e594d5364d1`；artifact identity SHA-256 `4574d16c848b2f21812502d635b2389d27399ed3e60683bfd177d4f8f4df995e`；browser summary SHA-256 `5e9fc3a4d9373a7903b106a0724f5b8c155314e2e2ee4aa3de45b750f138eba1`；Nginx request evidence SHA-256 `a2e951d23aa7d4e75388a808c5a9b6e2325b64fede3c6b10409623790ff26e11`。
- Windows 同包隔离验收通过真实 bootstrap、SQLite 快照与迁移、托管启动、登录、旧文件回读和新文件上传/回读；16 个实体、4 个迁移、迁移后完整性与外键检查通过。报告 SHA-256 `b511f990f04ddfee3fe43031c64840502d20e24af4b3acb4bd0d0f3d5fcc34bb`；acceptance summary SHA-256 `e851b4ad6903a6a4afce5cf73b70bf12d27361b2140b526d99b9679b16b003ac`。
- 当前同包 375px 交互补验通过：122 字符长文件名文件卡、文件夹抽屉、分享创建对话框、长文件名公开分享页，以及 root 与 `/fs/` 的 Files/Settings 往返均无横向溢出且交互可达。交互报告 SHA-256 `579f566237b62b7e95dcd930fe95d167794ae6a7c1f62f26eefa06cc29091cfd`；machine-readable interactions SHA-256 `e18e94bad79c4f9ee69124e5cdc34a5b55e01776a3c9114541452a75a209b520`；isolation SHA-256 `b2bc00b227a4cbcdbc72c1e8f59a24823a7a8bb37bc61c76cee3f608a9e35f38`。一般 `manual.viewport375px` 记为 passed；长文件名上传成功提示仍未测试并保持 deferred。
- `release-evidence/v0.2.5.json` 已绑定上述候选、双平台 inner digests、真实通过与批准延期；`firstReleaseException` 仅列出原五项与上传成功提示。所有非延期门禁均已有同包证据。
- 工作树 release gate 已 exit 0。候选-to-tag 预检以本任务实际变更的 `release-evidence/v0.2.5.json` 与 `docs/CURRENT-STATE.md` 通过 allowlist；相对候选的其他本任务变更为空。另 3 项既有用户未提交文件不属于本次证据提交。真实 evidence commit/tag 上的最终 candidate-to-tag 校验仍待执行。

- **2026-11-02 新增单项人工例外：** 用户仅批准 `v0.2.5` 首发将 375px 视口下的上传成功提示实测延至发布后。发布门新增版本限定的 `manual.viewport375pxUploadSuccessPrompt`，其余 375px 布局、TOTP/恢复码、刷新续传、Windows bootstrap、Docker/Nginx、候选来源、双平台摘要、公钥配对与受保护签名审批仍为强制项。六个授权字段可形成任意非空延期子集：列入项必须 pending，未列入授权项必须 passed，failed、缺字段、v0.2.0、未授权或重复项均拒绝。风险为提示可能缺失、被裁切或不可操作；关闭条件为发布后用真实 375px 浏览器完成上传，确认提示清晰可见、可操作并记录脱敏证据。TDD 首轮 40/106 失败，子集语义 RED 3/108，最终 108/108 通过；release tools/resolver 67/67、release notes、版本校验、typecheck 与 build 通过。一般 375px 补验完成后，v0.2.5 release gate 已 exit 0；上传成功提示仍保持 pending/deferred，没有将延期项标为 passed。
- **最终候选浏览器补验部分完成：** `2e4dc9f` 隔离环境 Edge 375×812 的首页、root 设置及 `/fs/settings` 在所测状态无横向溢出，尚不覆盖全部页面交互；TOTP 启用、登录、恢复码首次成功及重复拒绝已观察，禁用未完成；刷新续传因浏览器未获本地文件访问权限而未开始，三项均保持 pending。合成 TOTP 截图曾短暂显示于工具输出，截图及测试账户数据已删除；专属 Docker 资源已按标签清理。脱敏报告 `C:\Users\ckm41\.codex\visualizations\2026\10\31\01a190af-291a-7603-8fe5-ee3cc43569d3\deep-acceptance\deep-acceptance-report.md`，SHA-256 `cfcfd491f3db85ef0a83b22a23bb189f8ef86c67f9367743adaa1913bbc950c1`。
- **最终候选 Windows 实机验收失败：** `2e4dc9f` 隔离 bootstrap 本身及 SQLite 快照完整性通过；托管启动时发生 `EntityMetadataNotFoundError: File`，无法监听测试端口，未完成托管登录和数据回读。原站点 8080/8443 保持运行；首次因测试外层等待上限中断的安装根留待恢复，不记作通过。脱敏报告 `C:\Users\ckm41\.codex\visualizations\2026\10\31\01a190af-291a-7603-8fe5-ee3cc43569d3\FileStation-Windows-bootstrap-acceptance-2e4dc9f.json`；根因尚待调查，不得据此推断为旧路径大小写问题。
- **最终候选 Docker/Nginx 同制品验收：** commit `2e4dc9f609a393f388cad166e5636608e9de7d17`、run `41289921687`，Linux archive SHA-256 `221b428e1e7da81f27906d9b1159b547103488f2fda1b68e9162dc7f13dc3e2c`。Ubuntu 24.04/glibc 2.39 下，同一未修改制品通过 Docker 自更新拒绝、root 和 `/fs/` HTTP 与浏览器手动升级指引；远程更新检查显示失败，未声称成功。独立复审重算 archive 与 40 项证据摘要通过；报告 SHA-256 `674e50075140f6de04e63fa218f7a57cd7d043492b696a556e9ac61b98b43ece`，浏览器报告 `2b9fbf0228e3a378cea076e9e353f48a42b396b49714691fc5bffb7f1efc7f4e`，证据清单 `b5f2fa8c64e0377b6c7c533e529de45d3aea4bef33cea59666979a855e50a325`；脱敏报告保存于 `C:\Users\ckm41\AppData\Local\Temp\fs-final-2e4dc9f-20261101-a7c3\final-evidence`。此结果限于上述环境：相同制品在 Bookworm/glibc 2.36 因 sqlite3 要求 GLIBC_2.38 无法加载；仓库未定义正式 Docker Linux 基线，不能声称 Linux 实机通过。专属容器、卷、网络、镜像已清理，原有卷和共享镜像保留。
- **Windows CI 测试预算待 hosted 复核：** candidate `dc6a915b880749f799d3974bf261deca273a0646` 的 RC `41276487530` 双平台成功；CI `41276487531` 的 Windows updater 分组因 retention 中两个真实文件/journal 测试超过 Jest 默认 5 秒而失败，158 项通过、1 项跳过。前一候选相同测试通过；本轮仅将两项测试预算调整至 30 秒，保留断言及生产期限。Windows Node 22 本地整套 9/9、独立复审整套 9/9；CI Node 20 的具体耗时根因和修后 hosted 结果仍待验证。Jest 超时不会取消异步任务、fixture 进入调用方 try 前失败可能留下临时目录是既有限制；本轮临时根已检查并清理。
- 已获用户批准设计仅限 v0.2.5 的结构化首发延期：Linux 实机 bootstrap、两平台真实签名更新、提交前回滚和 375px 上传成功提示实测可在明确批准并绑定精确候选后延期；其他验收仍需证据。发布签名、公私钥配对、候选来源、双平台摘要及受保护环境审批不延期，失败验收不得填为通过。详见首发例外设计和 Future Work；当前尚未正式发布。
- 现有隔离 Docker/Nginx root 与 `/fs/` 实测、Windows 托管 bootstrap 有成功记录，但尚未绑定最终候选；375px、真实 TOTP/恢复码、刷新续传仍缺人工验收记录。Linux 原始制品在目标系统的兼容性尚未实机证明。
- 当前工作树验证：release-gate 108/108、release tools/resolver 67/67、server unit 57 suites / 345 passed / 20 todo、server E2E 17 suites / 122 passed、Web 23 files / 260 passed、typecheck/build 通过。初次沙箱运行遇 TEMP 重命名、loopback、junction 权限限制；使用适当临时目录和允许回环的环境重跑。以上不代表最终候选实机验收或发布已完成。

Updated: 2026-10-30

- **2026-11-01 Windows 实际托管启动：** 精确 candidate `4deed96a917e3176971ac8d94d96a76417638996` 对应 CI `41221310884` 和无签名 candidate `41221310886` 全部作业成功。其 Windows archive SHA-256 为 `0cb184e652c47c10b1bd906d3189cd62825dafbbb754a0aeebf0f097edc69613`，在隔离服务器完成 bootstrap 和 SQLite 快照完整性验证，托管 launcher 成功启动，登录、反代及更新状态接口通过；能力报告 `managed`、Windows x64、updater 0.2.5。首次更新检查返回 `UPDATE_CHECK_FAILED`，服务器无凭据访问官方 latest Release 接口返回 404，仓库页面显示无已发布 Release；因此没有验证远程签名或下载/安装。浏览器设置页曾在无成功检查结果时将当前版本误显示为“最新稳定版”；本地修复区分未知、已验证同版本与缓存失败历史结果，定向测试 35/35 通过，尚未部署到测试站点。当前用户可用实例是临时受控测试部署，非正式发布；真实签名更新、回滚、Linux 验收及发布门仍未完成。

- **2026-11-01 Windows 托管验收阻断与修复：** 精确 candidate `69651931ec4e5156f54a13c399d096c326a9ce54` 的 bootstrap、快照和依赖复制通过，但真实托管启动暴露 Windows `D:\Program`/`D:\program` 路径大小写造成 TypeORM 实体类身份分裂；已改为显式注册 16 个实体和 3 个迁移。启动失败清理已覆盖普通/gated/validation/updater、create 阶段、10 秒关闭超时和非零退出；COMMITTED 恢复规则未改变。最终 server unit **57 suites / 345 passed / 20 todo**、E2E **17 suites / 122 passed**、Web **23 files / 251 passed**、typecheck/build 通过；server unit 仍有既有 worker 强制退出警告。修复尚未生成新 candidate 或完成真实托管启动、更新和回滚验收，正式发布继续阻断。

- **6378ea7 真实场景准备与 bootstrap 预演（2026-10-31）：** 同提交 hosted CI（重跑后）与无签名 candidate 均成功；candidate 绑定 Windows/Linux 制品，正式 evidence 尚未填写。Windows Node 22 在专属短路径、合成 HTTP/SQLite 旧进程和工作树产物上验证活进程拒绝、停止后 dry-run、bootstrap、幂等、SQLite 快照及 launcher dry-run；因无法证明出站网络隔离，未启动正常应用；证据 `C:\fsb-1031-a781b0\REPORT.md`。Linux Node 20.17 无网络只读根容器，在合成 SQLite writer 上通过活进程拒绝、dry-run、bootstrap、快照、路径权限及幂等；这是使用源码和重建 sqlite3 的预演，不是原始 candidate 或非 Docker installed 验收。首次 Windows Git archive 因 autocrlf 输出 CRLF 导致 bash 失败；Git blob 为 LF，字节保持导出重试通过，失败日志保留。两平台合成运行数据及专属容器已清理，证据保留。
- **验收缺口：** 0.2.5 要求旧版先 bootstrap，同版本不会自动更新；当前 candidate 无签名，现有受保护签名发布任务又依赖完整发布证据，缺少发布前可用的签名候选与受控分发通道。真实 Windows/Linux confirmed update、提交前 rollback、相同候选制品验收与私钥配对仍待解决；不得把预演记作 release evidence passed。先前 CI 并发 E2E 曾因测试 gate 与 Supertest 自动关闭监听的循环等待超时，重跑通过；受控复现支持测试时序问题，根因与原 CI 无运行时跟踪不能完全断言。版本标签与普通推送的未来工作见 `docs/FUTURE-WORK.md`，当前工作流未修改。

- **d61932f 双平台 CI 调查（2026-10-31）：** 无签名 candidate Windows/Linux 构建、制品和来源记录通过；CI 主测试通过，Windows updater 组 160 passed / 1 skipped 后 internal protocol unit 的 audit fixture staging 校验失败，Ubuntu updater 组 155 passed / 1 failed / 4 skipped，F1-03 报 Linux process unavailable。Windows 用 junction TEMP 受控复现路径别名与真实路径不一致，fixture 根改为 realpath，生产 staging 校验不变；相关两套 7 passed、其他安装测试 18 passed。Linux 用真实子进程与已打开的 proc stat 复现退出后 read ESRCH；身份提供者将 Linux stat ESRCH 与 ENOENT 同样认定为进程不存在，权限、I/O、损坏仍失败关闭；CI 原始 errno 未记录，不能断言就是该次失败的原因。Linux 定向身份/恢复验证和 Windows 相关身份套件通过，测试 child 等待加独立上限；两项修复均经独立审阅。Windows server unit 327 passed / 20 todo、E2E 122 passed、Web 251 passed、typecheck/build/diff-check exit 0。新提交 hosted CI/candidate 尚待验证；生产慢宿主 120 秒余量与旧 fixture 退出码仍独立未决。

- **Windows journal 轮询争用（2026-10-30）：** 用户提供 `c6cdd0e` hosted CI 结果为 updater **147 passed / 1 failed / 1 skipped**；F1-01 已通过，另一项排他保护测试的并发 journal `open` 返回 `EBUSY`。本机 Windows 使用真实 append 独占句柄复现同一错误，释放后严格读取成功且 journal 字节不变；hosted 当时持有该句柄的进程未观测，不能断言。测试轮询只针对 Windows、目标 journal、`open/EBUSY` 有界等待，其他错误与严格解码继续传播；等待上限对齐 300 秒 worker 预算，不改变生产期限或排他验证。真实冲突 RED **1 failed**，修后相关场景 **3 passed / 51 filtered**；server unit **327 passed / 20 todo**、完整 E2E **122 passed**、Web **251 passed**、typecheck/build/diff-check exit 0。独立审阅发现生产交接等待同样会因暂态独占追加而失败；本机真实句柄复现生产读取 RED，生产交接等待仅对 Windows 目标 journal 的 open/EBUSY 在原 handoff 期限内重新严格读取，其余错误与授权检查保持原样。身份和端口查询结束后再次检查同一交接期限，避免接受过期结果；最终源码针对性 13 项及完整 orchestrator/共享句柄 49 项通过，独立最终审阅 APPROVED / PASS。最终构建后的真实子进程交接和排他保护 2 项通过，编译实现的真实独占句柄与身份查询逾期探针 exit 0；hosted CI/candidate 仍需核验。生产 120 秒慢宿主余量与此前旧 fixture writer 异常退出码仍未解决。

- **Windows F1-01 后续验证（2026-10-30）：** 用户提供的 `409d8b9` hosted CI 结果为 Windows updater **146 passed / 1 failed / 1 skipped**；唯一失败是交接后测试等待 60 秒超时，不能仅据此确定生产原因。测试将该等待改为既有的有界 300 秒 worker 预算，case 上限 420 秒，保留 guard、交接顺序、真实进程身份及 proof 检查；新增真实 native 调用后受控延迟 65 秒的回归和回滚数据库、监听进程检查。控制延迟在旧 writer 退出后开始，旧超时 RED 失败；最终文件经原审阅修正诊断读取异常时的清理路径后，正常和慢速两项本地 Windows Node 20.17 测试 **2 passed / 50 filtered**。原审阅代理确认清理问题关闭；独立最终审阅对本测试补丁 APPROVED / PASS，六项清理故障注入符合预期，不代表整条 PR 或发布获批准。
- 本地旧 fixture writer 退出码 `0xC0000409` 尚未解释，不能称为正常退出；本地选例通过不证明生产更新已全面验证。hosted 测得自然慢查询下 proof 约 97.7 秒发出，生产 120 秒 claim 在更慢宿主的余量仍未证明。新提交的 hosted CI 与无签名 candidate 必须重新验证，未授权发布或接受该风险。本轮本地 server unit **54 suites / 327 passed / 20 todo**、完整 E2E **17 suites / 122 passed**、Web **23 files / 251 passed**、typecheck 和 build 均 exit 0。

- **最新 hosted 结果与后续测试修复（2026-10-30）：** `76db7e7` 的无签名 candidate **41005228060** 成功并生成 Windows/Linux 制品；CI **41005228045** 的 Ubuntu 与主测试通过，Windows updater 组 **139 passed / 5 failed / 1 skipped**（6232.615s）。用户提供的失败日志显示：受控慢查询额外叠加 22.5 秒后 proof 在签名有效期外发送；三个真实 public recover 被测试外层 60 秒等待中断；F1-01 hosted 返回 code 1，原失败输出不足以确认其原因。
- 本轮只修改 `production-recovery.spec.ts`：受控查询保留真实 native 调用，仅将首次查询总耗时补足至 22.5 秒，不在已经慢于该值的机器上再次固定叠加；public recover 正向测试使用有界 300 秒进程等待和 420 秒 case 上限，拒绝用例保留原边界。F1-01 未改安全检查或超时，仅添加脱敏失败分类。慢启动 RED **1 failed**，修后正向/拒绝 **7 passed**、proof/F1 **4 passed**（两次选例执行）；F1 本机通过不代表 hosted 原因已解决。原 Sol xhigh 已完成 scoped 审阅并 **APPROVED / PASS**。本轮提交前 server unit **54 suites / 327 passed / 20 todo**、full E2E **17 suites / 122 passed**、Web **23 files / 251 passed**、typecheck/build/diff-check 均 exit 0。生产 120 秒 claim 的慢宿主余量仍待无额外人工延迟的真实 hosted 证据，未宣称生产问题已解决或风险接受。新 CI/candidate 必须重新运行并核验。
## 依赖安全修复与隔离验证（2026-10-30）

- 用户要求先修复 full/production audit Critical/High，由原代理审阅，再开展隔离测试。实施使用 opencode DeepSeek v4.1 max，沿用 `codex/release-auto-update` worktree，保留原 Task 5/6 报告改动。安全补丁已提交为 `540a390`；原 Sol xhigh 最终安全复审 **APPROVED / PASS**，SEC-S-I01/M01 已关闭。
- 官方 Windows Node20.17/npm10.9.2 fresh registry baseline：full **4C/7H/26M/9L**，production **1C/5H/16M/0L**。最终完整锁文件及真实安装闭包重审为 full **0C/0H/25M/9L**、production **0C/0H/16M/0L**；两次 audit 因保留 Moderate/Low 均 exit 1，不能称为全部审计全绿或风险已接受。中间缺损依赖图的审计结果已作废；完整重建的正常 `npm ci` / `npm ls --all` exit 0，独立遍历 103 节点确认零缺失必需边、零不满足版本约束，registry metadata 完整。
- 官方 `argon2@0.45.1` Windows 预编译模块要求 N-API 10，而 Node20.17 提供 N-API 9，实际加载发生 AccessViolation；最终精确使用官方 `argon2@0.44.0` N-API 9 预编译包。干净正常安装、应用原 Argon2id 参数 hash/verify、跨版本 PHC 验证均通过，无替换二进制或自定义安装流程。恢复码 unit **20/20**、恢复码 E2E **23/23**、MCP unit **3/3**、MCP E2E **26/26**、typecheck/diff-check exit 0，保留既有异步退出提示。
- 安全补丁的完整 Windows Node20.17 回归通过：server unit **54 suites / 327 passed / 20 todo**（122.125s），full server E2E **17 suites / 122 passed**（66.153s），Web no-cache **22 files / 242 passed**，root typecheck/build（含 root 与 `/fs/` bundle）exit 0；release/bootstrap/gate **118 passed / 2 platform skips**，diff-check exit 0。独立短临时根的 Windows update-flow **7/7**（318.561s）、artifact smoke **4/4**（145.701s）、native lock/current-link **25 passed / 1 skipped**（114.048s）也通过。仅该安全补丁输入已完成这些验证；后续集成修复需另外绑定复验。
- 实际 Linux Node20.17 Docker 正常安装、依赖树、typecheck、build 和 Argon2 hash/verify 已通过。Bookworm 的 glibc 2.36 无法加载 sqlite3 6.0.1 的现有 glibc 2.38 预编译包；本次仅在一次性测试 Dockerfile 中从源码重建 sqlite3，最终运行镜像仍为固定摘要的官方 Node20.17 Bookworm slim。这不证明未重建的 GitHub Linux 制品可在 glibc 2.36 上运行，也不代替原生 installed-Linux 更新验收。早期 apt 网络超时、构建时误设 production、原生加载及启动配置失败均保留。
- Docker 合成管理员实测：更新 status **200** / `DOCKER_MANUAL_UPGRADE`，直接 prepare/install 均 **409** 且相同拒绝码，无 update audit 或 staging 副作用。真实 Nginx root 与 `/fs/` HTML/SPA/API/静态资源及缓存检查通过，内部更新和初始化路由对外拒绝。实际浏览器发现的“无法读取更新状态”已修复：保留服务器原始 JSON 契约，通过共享安全请求链的 typed raw 方法消费更新结果；原 Sol xhigh 对七份冻结 Web 文件复审 **APPROVED / PASS**。修后 Web no-cache **23 files / 251 passed**、typecheck/build/diff-check exit 0；真实 root 与 `/fs/` 设置页均显示版本和 Docker 镜像升级指引，无容器内下载/安装按钮。页面缓存检查失败提示仍保留；未将其说成远程更新检查成功。修后补跑 server full E2E **17 suites / 122 passed**（64.605s）；unit 首轮 **326 passed / 1 failed / 20 todo**，gated-startup journal append 遇 Win32 sharing error 32。真实文件句柄实验已稳定复现候选读 journal 与 updater 独占追加获取冲突，属于生产可达竞争；已实现 Windows append 获取阶段最多 500ms、每次至多 10ms 的异步重试，仅处理原生 sharing error 32；获取成功后绝不重放写入/flush/close，独占 share=0、write-through 和失败传播保持不变。真实句柄及错误注入测试 **11/11**，修后完整 server unit **54 suites / 327 passed / 20 todo**（111.686s）、full E2E **17 suites / 122 passed**（70.281s）、Web no-cache **23 files / 251 passed**（12.90s）、typecheck/build 已 exit 0；相关 durable-fs、journal 原生协议 **3 suites / 21 passed**；新生产构建完整 Windows 更新流程 **7/7 passed**（653.476s，exit 0）。原 Sol xhigh 已核对 20 个输入和 644 个构建文件测试前后均无变化及专属目录清理证据，最终 **APPROVED / PASS**。
- `69d4a89` 的 candidate **40847196517** 与 CI **40847196518** 均失败；Linux candidate、主测试及 Ubuntu updater 成功，Windows controlled 组 **5 failed / 6 passed**（828.195s），artifact 组通过。hosted Windows terminal boot CIM 查询单次 **22–28 秒**，超过测试夹具四秒预算；生产默认仍为 120 秒。未保留未经修后验证的预算候选改动，本地通过不代表 hosted 已修复；新候选和人工验收仍是独立发布门。
- 旧 hosted CI Windows 的另一组失败已获取具体日志：4 failing suites / 54 failed / 89 passed / 1 skipped（1804.276s）。其中 retention、rollback、operator-authority 的测试根未展开 8.3 TEMP 别名，先触发 canonical drift 而未进入目标断言；仅在六处测试新建根上 `realpath`，生产路径/权限/链接检查不变。真实官方 Node20.17 短 TEMP RED **19 failed / 8 passed**，GREEN **27/27 passed**（104.662s），三份 spec 已冻结，原 Sol xhigh 完成哈希绑定并 **APPROVED / PASS**。production-recovery 的独立旧 15 秒 proof 路径已用受控 22.5 秒延迟、随后真实 native 查询复现失败；最终统一 terminal phase 120 秒，按真实单/双 worker 分配有界外层预算，公开/IPC/拒绝边界保持原上限。最终输入正向 **2 passed / 46 filtered**（115.894s），拒绝边界 **8 passed / 40 filtered**（97.663s），共十个不同选例通过，并非 48 项全套；原 Sol xhigh 最终哈希/证据复审 **APPROVED / PASS**，新 hosted run 仍待验证。
- 测试只使用专属名称、loopback 端口和合成数据，现有业务容器及正式数据库/上传存储未参与。三处本轮 Windows 临时根已核对路径、ownership marker 和引用进程后清理；Docker 修后 root 与 `/fs/` 浏览器复验和最终接口检查已完成，脱敏证据保存后已按精确标签清理专属容器、网络、卷、测试镜像及临时目录；现有两个 harmony 业务容器保持运行，共享官方基础镜像保留，未作全局 prune。正式 merge/tag/sign/release 未执行，实际签名密钥配对及 375px/TOTP/恢复码/刷新续传等人工项仍待验收。

## 当前候选复审状态（2026-10-29）

- `f0aa1a5` 已提交推送到 draft PR #2。其 scoped Sol xhigh 最终复审发现的 W20-I01 已修复：历史 intent.release 先验证字符串及绝对路径，再与 canonical completion proof 比较。真实组合回归覆盖 trailing pending → 首次恢复在 ledger-retired 崩溃 → 再次恢复，断言确切旧 child 退出、新 child/端口归属、current/DB 和 journal prefix 不变；相对/不同/缺失/非字符串路径继续拒绝。官方 Windows Node20 RED **1 failed**，GREEN **12 passed / 68 filtered**（152.099s），完整 orchestrator **33 passed**；根 typecheck/build 与 scoped diff-check exit 0。Sol medium 与原 Sol xhigh 均 APPROVED，W20-I01 **CLOSED**。整体仍因下述独立 hosted 失败 **不可合并**；下方早期“可合并”结论仅适用于当时修复范围。
- 同源 [CI 40842398042](https://github.com/TZLXM/FileStation-webservice/actions/runs/40842398042) 的主测试与 Ubuntu updater jobs 已成功；[candidate 40842398115](https://github.com/TZLXM/FileStation-webservice/actions/runs/40842398115) Linux leg 成功，但 Windows controlled 组 **5 failed / 6 passed**（765.521s），整轮候选失败。Windows 制品组 **4/4** 已通过；更新流程仍有五项独立 launcher proof timeout，正在核查 fixture 全阶段 4 秒预算与真实 Windows 身份查询链。未形成可提升的双平台候选。后续源码修正需重新构建，不能沿用旧提交的制品。
- Windows 原生只读查询与实际 terminal chain 的本地观测显示明显查询开销，但没有复现 hosted 的四秒 proof-wait 超时：一次真实并行查询期间 proof-send 距 terminal entry 5354ms，因 claim lifetime 与父 proof timer 起点不同，该次仍通过。故不调整测试或生产预算、不声称根因已确认；新增测试夹具的操作名/耗时诊断供新 hosted runner 定位，实际身份查询、IPC 与证明断言仍照常执行，不输出 receipt、身份对象或环境凭据。
- 诊断初版完整 Windows Node20 update-flow **7/7**（265.944s）通过；medium 审阅要求 timing 写入失败隔离及 envelope receiver 转发，已改为 whole-record best-effort 与 `apply(this,args)`。修后 VM 故障注入分别模拟 append 与记录构造失败，确认 query 返回/原异常引用、envelope 与 IPC this/args/回调/返回值保留，native exit 0；最终语法/类型/diff-check 通过。七项完整结果属于修正前，不冒充修后重跑；新 hosted 候选结果仍待核实。

## Windows Node 20.17 候选阻塞修正（2026-10-29）

- `5380264` 的 [candidate 40813250517](https://github.com/TZLXM/FileStation-webservice/actions/runs/40813250517) Linux leg 与同源普通 CI 的 Linux jobs 成功，但 Windows controlled updater/artifact 组 **6 failed / 5 passed**，整轮候选失败，没有可提升的双平台 evidence。
- 官方 Node 20.17 Windows 本地单例复现：旧 writer 已退出，migration rollback 的 updater worker 在 `ROLLED_BACK / launch-terminal` 失败后仍持有子进程句柄，最终超时；更早的 forward fetch 错误掩盖了 terminal proof 拒绝。真实 junction 探针确认 Node 20 `readlink` 返回带末尾分隔符的目标，而 Node 22 不带；历史 journal 原目标与 launcher 的规范化 release proof 因字符串拼写不同被拒绝。rollback 消费历史目标时先检查绝对路径，再 `path.resolve`；恢复已有 pending terminal release 也先验证类型/绝对路径，再规范化比较。不改写 journal，不放宽 containment、身份、健康或版本证明。新增真实历史 switch/pending intent 回归 **5 passed / 41 filtered**，覆盖尾分隔符兼容、相对目标和不同 release 拒绝，以及原始 journal prefix 不变。
- artifact/launcher fixture 直接从 Windows 8.3 短 TEMP 拼装 metadata，与 `realpath(current)` 的长路径不一致；仅在创建 fixture 根时 `realpath`，生产启动校验保持严格。真实短 TEMP 的 launcher RED **3 failed**，修后完整 **22 passed**。精确命令与原始日志保存在 ignored SDD `windows-node20-process-fix-report.md` 和相邻日志目录；Node20 更新组合 **7/7**、compact 短 TEMP 的制品组 **4/4** 分别通过。曾将两组放在故意加长的 TEMP 父目录下合跑，结果 **7 passed / 4 failed**，原因是原生归档句柄的长路径限制；这次失败保留，不冒充同一次组合全绿，也不代表已覆盖所有 Windows 长路径。
- 协调器/current-link/launcher 三组最初 **54 passed / 1 failed / 1 skipped** 暴露同一原始 readlink 尾分隔符断言，保持目录与状态断言、规范化返回路径后，控制器在 Node20 完整重跑 **3 suites / 55 passed / 1 platform skip**（64.177s）。本轮另有 server unit **326 passed / 20 todo**、full E2E **121 passed**、Web no-cache **242 passed**；没有重跑未受影响的 32 分钟 updater 全套。Sol medium 对最终消费层与五项回归补审 APPROVED，C1 closed；最终修复范围复审和新 hosted 候选仍需核实。未增大超时、使用 forceExit、跳过 Windows 断言或以裸 PID 结束进程。

## Publisher public key provisioning（2026-10-29）

- 已提交并推送公钥配置 `c4872c7` 和精确缓存忽略规则 `df1d80f`，创建 [draft PR #2](https://github.com/TZLXM/FileStation-webservice/pull/2)。`master` 业务文件未改动，主 checkout 状态干净；实施 worktree 仍只保留原 Task 5/6 报告的未提交改动。
- 首次真实 [candidate run 40811884730](https://github.com/TZLXM/FileStation-webservice/actions/runs/40811884730) 的 Linux leg 已完成构建、组合更新/制品测试、打包、解压 smoke、上传和 provenance attestation；Windows leg 在 Node 20.17 的路径过滤测试失败，因此整个候选未成功，不能用于提升或填写双平台通过。普通 [CI run 40811884767](https://github.com/TZLXM/FileStation-webservice/actions/runs/40811884767) 的 Linux updater/protocol job 已通过，但 server unit 有两个 Windows-only metadata fixture 失败。
- 此次推进修复只处理上述具体阻塞：选版单测生成与实际 host 相符的 signed metadata/capability，另断言异 OS 的签名制品继续被拒绝；默认 Windows archive fixture 的其他调用保持不变。发布工具统一 `fs.cp` filter 源根与回调路径的 namespaced 表示，再计算相对路径，不放宽数据/env/test 排除规则。官方 Node 20.17 便携 runtime 经官方 SHA-256 核对后本地复现路径回归 RED **1 failed**，修正后 focused **2 passed**、完整 release/resolver **56 passed**。同一阶段 Windows 本地 server unit **54 suites / 326 passed / 20 todo**、完整 E2E **17 suites / 121 passed**；Linux 最终结果仍以修复提交的新 hosted run 为准。新提交改变候选输入，必须重新构建双方，不沿用旧 run 的单边制品。

- 用户已配置固定 Ed25519 SPKI 公钥，状态为 `configured`；公钥 DER 的 SHA-256 指纹为 `9463e9b6b4b6237bfe5d84631356a9a218379f2fdd278c503c599d63cb965122`。现有发布工具成功解析实际公钥，configured/unconfigured 两项状态回归通过。下方历史验证记录中的 `UNCONFIGURED` 表示当时状态，不代表当前公钥。
- 私钥未被读取、显示、写入仓库或制品。经用户明确选择后，GitHub UI 已保存并核实 `release-signing` environment：required reviewer 为 `TZLXM`、管理员绕过关闭、仅允许 `v*` 类型 Tag；Secret 名称 `RELEASE_SIGNING_PRIVATE_KEY_BASE64` 已存在，值未读取/修改。没有启用 Prevent self-review，单一 owner 仍可人工批准本人触发的发布。受保护的实际签名 job 仍需验证精确公私钥绑定；本次设置不触发签名、tag 或发布。
- 公钥属于制品输入，必须使用包含本次配置的新提交重新构建 unsigned candidate；旧候选不能提升。依赖 audit Critical/High 和真实平台/人工验收仍独立阻塞正式 tag/sign/release，未接受风险或填写虚构通过证据。
- 主 checkout 的五个未跟踪目录已确认为 Jest 缓存/测试 fixture；使用本机 Git exclude 隐藏并补充共享 ignore 规则，不删除文件，不修改 master 的业务源码。原有 Task 5/6 报告修改保留，未纳入本次提交。
- 配置后 fresh 验证：server unit **54 suites / 325 passed / 20 todo**；完整 E2E **17 suites / 121 passed**；Web no-cache **22 files / 242 passed**；发布/bootstrap/gate **117 passed / 2 platform skips**；typecheck/build 与 diff-check 通过。首轮 E2E **120 passed / 1 failed** 复现未配置公钥测试依赖生产 sentinel 的问题，现仅测试实例显式注入 null trust 与 rejecting fetch，保留全部 fail-closed 断言并新增零 fetch 调用断言；focused **11/11** 与完整 **121/121** 通过。完整 E2E 仍输出退出后一秒异步句柄提示，但最终 exit 0；未以 forceExit 隐藏。Sol medium 配置及测试夹具复核均 APPROVED。

FileStation 是一个私有文件传输站 Web 应用。**Phase 1 MVP 与 Phase 2 实现/自动化验证已完成；release-auto-update 的 11 个任务和原修复审阅已完成，后续 W20-I01 已关闭，当前仍有 Windows hosted 候选失败待解决，不可合并。** 产品版本为 `0.2.5`；发布候选、真实 Windows/Linux bootstrap/update/rollback、Docker/Nginx、hosted workflow 与人工验收仍未完成。代码测试通过不能替代真实部署验收；fresh registry audit 仍有 Critical/High，不得描述为全绿或当前已清零。

## FR-I05 / FRF-I01：PREPARED 公共重试修正（2026-10-29）

- `bd9f1bc` 的 scoped review 已关闭其余七项 Important 以及 M05/M06，但发现 FR-I05 仍未完整闭合：close-before-finish / executor-unavailable 虽标记 abandoned PREPARED，却保留 operation reservation；原 receipt 已被公共 controller consume，导致无法 fresh prepare。该 head 的 merge verdict 为 NO，不能以已通过套件代替修复。
- 本次仅修该 reservation 生命周期：同步标记 abandonment 防止旧响应迟到 finish 自动继续；在 active recovery/writer/operation guard、同一 ownership/attempt/fence、严格 PREPARED 且无 pending、admission 开放、无 shutdown/handoff 均验证通过后，只退役 operation reservation。journal owner lock 与 native recovery guard 继续保留，foreign/stale takeover 仍拒绝；maintenance/freeze/partial shutdown 后不释放权限。新 install 与 shutdown 等待异步 retirement，替代尝试仍须 fresh password/TOTP 和新的单次 receipt，并以 ABORTED completion 与递增 fence 替换旧尝试。
- 新 composed 回归使用真实公共 prepare HTTP、prepare/consume/controller、archive extraction、native guards、journal、SQLite-backed AuthService、bcrypt/TOTP；仅响应 close/finish、candidate/capacity/capability/executor/进程身份为受控 fixture 边界，不能当作真实断线或部署验收。TDD RED **2 failed**，均在第二次公共 prepare 收到 409 而非 201；修正后 focused GREEN **2/2**。完整 E2E 另覆盖迟到旧 finish 不自动继续、pending journal 与 maintenance 已开始时两种 native guard 保留，拒绝复用已 consumed receipt，错误密码/缺失 TOTP 不 consume 新 receipt，替代 response finish 前不进入 maintenance。
- 本次 fresh server unit **54 suites / 325 passed / 20 todo**（107.293s）；full E2E **17 suites / 121 passed**（62.763s）；Web no-cache **22 files / 242 passed**（15.45s）；root typecheck/build 与 `git diff --check` exit 0，build 包含 root/`/fs/` 双 bundle。未修改 updater，不重复先前耗时 updater/公共恢复套件，其旧结果保留为原 revision 证据。
- 原 Faraday Sol xhigh 已完成 `bd9f1bc..135b5bf` 窄范围复审：FR-I05 / FRF-I01 均 ADDRESSED / CLOSED，未发现新增 Critical/Important；此前已闭合七项及 M05/M06 结论保持。本地实施 PASS、在接受范围内可合并；这只是就绪结论，尚未 merge/push/创建 PR。发布仍独立 blocked，0.2.5 / key UNCONFIGURED / unresolved audit 与真实双平台、Docker、Nginx、人工验收 pending 不变。既有 staging 自动回收、extracted managed CLI 证明、可读性与更广断线组合演练等非阻断 follow-up 仍保留。

## Final review 修复波次（2026-10-29，bd9f1bc 历史验证）

- FR-I01：公共 `recover` 与 operator authority 先只读验证完整 journal prefix；持有 native recovery guard、核对 attempt/fence 并证明原 writer 已退出后，才允许截断 torn tail，然后严格重读再接管。完整损坏记录、活跃 writer 和错误 fence 均拒绝且不改 journal；COMMITTED 恢复只启动新版本，不回滚数据库。
- FR-I02：snapshot 预算使用 `max(page_count × page_size, main DB bytes, retained snapshot bytes)`，覆盖 WAL 尚未 checkpoint 的逻辑页；restore 临时发布空间计入数据库所在卷，不再误计 upload temp 卷。
- FR-I03/I04/M05：生命周期负责带 jitter 的六小时周期检查、从一分钟开始且有上限的失败重试、维护期延后和 shutdown 取消后续 timer。签名元数据发现独立于自动安装能力，Docker/unmanaged/需升级 updater 的安装可看到版本、双语摘要及手动操作指引，但不持有自动安装 candidate；无 publisher key 仍不发请求。刷新失败保留 verified cache 并持续在 GET status 展示最近错误。
- FR-I05：prepare/install 共用安装根 reservation 与 native `update.operation.guard`。prepare 在 staging/下载/提取前占用；install reservation 不创建 attempt，并保持真实密码/TOTP 重认证。失败释放 reservation；shutdown 取消正在进行的下载并等待 staging 清理；冻结后的 handoff 保留 authority 到进程退出。测试 fixture 显式清理其模拟保留的句柄，真实跨进程 exclusion 与 journal/fence 断言保留。
- FR-I06：bootstrap backup 清理验证 canonical install/backups/selected-backup 祖先、目录身份、exact manifest/install identity 和删除目标；递归删除前再次验证。Windows junction 外部 sentinel 回归通过；Linux symlink 路径仍需平台执行。
- FR-I07：audit retention 通过注入 clock 在异步 lease admission 前采样一次，精确验证 90 天 `LessThan`，不再依赖相邻真实时间采样或容差。
- FR-I08/M06：双语 CHANGELOG 与 README 使用实际随制品发布的 `dist-root` / `dist-fs`；历史 v0.2.0 发布说明改为永久适用的同候选验收证据要求。
- 本波次 required gates：server unit **54 suites / 325 passed / 20 todo**（109.525s）；server full E2E **16 suites / 117 passed**（50.420s）；Web no-cache **22 files / 242 passed**（15.52s）；root typecheck/build exit 0，构建包含 root 与 `/fs/` 两个 bundle。初次 unit 的 freeze/close fixture EBUSY、E2E 的 guard/auth/child wiring 失败及接续复测的 handoff fixture 缺失 import 均保留失败日志；以上 full pass 覆盖并取代这些失败结果。
- 公共 CLI/生产恢复扩展子集 **18 passed / 23 filtered**（569.456s），覆盖 MAINTENANCE/MIGRATING/COMMITTED torn tail、活跃 writer/完整损坏/错误 fence 无修改拒绝、F1-01/F1-02、六个 F1-03、previous-boot、终态 OS exclusion 与两个 pending COMMITTED。使用最新 emitted dist；fixture detached-child 清理复用 boot/createdAt/PID 身份校验 helper（另有 **2/2** native 进程回归），不按日志裸 PID 终止进程。
- 修改过的 old-writer fixture 另经 fresh 生产组合 integration **7/7**（248.282s），覆盖真实 WAL snapshot/fenced handoff/独立 COMMITTED restart、旧 PID 拒绝接管、drain 后空间不足 durable abort、migration/health failure rollback、终态启动失败后恢复及 crashed-updater recovery。业务服务/迁移仍为受控端口，不能当作真实部署验收。最终 `git diff --check` 通过。
- 同波次此前 fresh 证据：update-core **6 suites / 92 passed / 2 platform skips**；release/bootstrap/gate Node tests **117 passed / 2 platform skips**；updater state/authority/orchestration/rollback/retention **6 suites / 83 passed**（171.558s），含 native Windows junction 的 retention **9/9**。完整 updater **19 suites / 249 passed / 2 skipped / 1911.25s** 是较早 revision 的历史证据，未在最终修复后重跑，不代表当前全量 updater 通过。
- 此波次不关闭 Minor FR-M01–M04/M07：staging 自动回收、extracted managed CLI 证据缺口、dense transitions、预期测试日志噪声及更广 composed negative/disconnect 演练仍保留。publisher key **UNCONFIGURED**，audit full **4C/7H/25M/9L**、production **1C/5H/19M/0L** 未接受风险；发布仍 **blocked**。无真实 key、push/PR/tag/sign/deploy/GitHub 操作；真实双平台、Docker、Nginx root/`/fs/` 与人工验收仍 pending。

## Task 11: v0.2.5 local candidate closure（2026-10-28）

- 根包及 server/web/shared/update-core/updater 六个产品 manifest 与 lockfile 已统一为 **0.2.5**。Release notes/CHANGELOG 使用双语非空分类；证据文件保持 pending，候选 commit/run ID/两平台摘要为 null。
- `release-candidate.yml` 默认 0.2.5，workflow-dispatch 的显式 `source_commit` 必须等于 selected ref 的 `github.sha`，checkout 实际 HEAD 再经同一解析器校验，以保持 promotion verifier 的 run `head_sha` 一致。`release-platform.yml` 在两平台构建后运行 controlled updater integration 与 artifact smoke；tag workflow 从记录的候选提交重建，并在签名前核对 metadata、归档 SHA-256 与提交证据。
- v0.2.5 release gate 强制 Windows/Linux bootstrap、confirmed update、pre-COMMITTED rollback、Docker self-update refusal、Nginx root 与 `/fs/` 九项真实证据；v0.2.0 保留历史 Phase 2 schema。当前 pending evidence 使 release gate 按设计非零，publisher key 保持 **UNCONFIGURED**。
- 初次 integration 的 post-handoff 使用真实 journal fence、current link、health/promote 子进程、rollback restore 和独立重启；review I1/I2 指出 pre-handoff 完成记录由 setup 直接写入、disk case 只有计算器且 WAL 增长为合成值，因此初次 7-case passing 不能证明完整 prepare/drain/snapshot/freeze 组合。Fix round 1 改用旧进程内生产 prepare/install/shutdown/barrier/snapshot 服务及真实 counted lease/WAL 写入；受控 candidate、业务响应、迁移与 spawner 仍不代表真实部署验收。已验证生产 pre-snapshot capacity fault：durable FAILED 后恢复 admission，且没有 snapshot/freeze/migration/switch；其余受影响验证结果见下方后续记录。
- UPDATING/README/deploy 文档补充 source→managed bootstrap、canonical 数据路径、`.env` 优先级与权限、Nginx root/`/fs/`、状态/恢复、精确诊断与 bootstrap backup 清理、源码恢复、备份保留和 Docker 手动镜像更新；Nginx 示例静态根改为 `<install-root>/current/apps/web/dist`。
- Initial local verification（base `a7a58e1`，I1/I2 覆盖缺口见上一条）：server unit **52 suites / 311 passed / 20 todo**；full E2E **16 suites / 117 passed**；Web no-cache **22 files / 235 passed**；update-core **6 suites / 92 passed / 2 skipped**；full updater **19 suites / 249 passed / 2 skipped**（含 7-case real-process/WAL integration 与 host artifact suite）；release/bootstrap/gate scripts **109 passed / 2 skipped**；root typecheck/build 与 diff-check exit 0。Hosted Windows/Linux artifact execution、push/PR/trigger、真实双平台/Docker/Nginx 验收、tag/sign/Release 明确 pending。test runner 中 artifact suite 每次验证 host platform；两个 hosted OS leg 仍需实际执行。
- Fresh registry audit（2026-10-28，`npm audit --json` 与 `npm audit --omit=dev --json`，两者 exit 1）：full **45 = 4 Critical / 7 High / 25 Moderate / 9 Low**；production **25 = 1 Critical / 5 High / 19 Moderate / 0 Low**。Critical/High 涉及 `@modelcontextprotocol/sdk`、`body-parser`、`concurrently`、`handlebars`、`multer`、`proxy-addr`、`shell-quote`、`source-map-js`、`undici`、`vite`、`zod`。多数 advisory 标记 fix available；`body-parser` 修复路径涉及 `@nestjs/platform-express@12.3.2` major，`zod` 修复需 4.x major。本任务未执行大范围 `audit fix`/major 升级；该快照是当前风险记录，不构成风险接受，发布继续 blocked。

## Task 11 fix round 1/5 — I1–I4（2026-10-28）

- I1/I2：旧进程内使用生产 `UpdatePrepareService` 下载/验证/提取受控归档并保留 immutable receipt，继而实际执行 `UpdateInstallCoordinator`、`HandoffUpdateInstallExecutor`、`ShutdownCoordinator`、counted write barrier、`DatabaseSnapshotService`。关闭 admission 后持有的 upload-finalizer lease 写入真实 SQLite 行与 WAL，release 前没有 snapshot/freeze；release 后 snapshot 含该行，source SQL query-only 与 storage freeze 均实际拒绝后续写入，旧连接关闭且旧进程自然退出，之后才进行 fenced takeover。没有 setup 手写 pre-handoff completion/drain acknowledgment，未用 bootstrap snapshot helper 替代。Candidate resolution、业务数据/迁移与 handoff spawner 为受控端口；实际部署验收仍 pending。
- I1 还定位到生产缺口：prepare 有空间检查，install 在 drain 后、snapshot 前没有 recheck。当前 receipt 保存准备阶段已验证 manifest 的 migration sizing facts，executor 使用 exact retained receipt 的 archive/unpacked size 与 sizing facts，在该边界重新查询 DB page metrics 并 stat 实时 DB/WAL/SHM。缺 budget/service 或不支持平台均拒绝，不假设预算。容量故障只注入可用空间读取；测试证明真实 WAL 增长、闭合 admission/zero leases、durable `FAILED/PRE_FREEZE_ABORT` 后恢复 admission，且没有 snapshot/freeze/新进程通知/migration/current switch。
- I3：dispatch 显式 source 与 selected-ref `github.sha` 不同即拒绝；checkout 及解析结果再核对同一 SHA，维持 promotion `run.head_sha` 契约。A/B 回归调用实际 resolver 和 authenticated promotion verifier，覆盖 same-source 成功与 differing-source 拒绝。CI/platform/tag verification 都运行 resolver contract test。
- I4：fixture 优先保留 owned `ChildProcess`；detached cleanup 读取 journal proof 与同 attempt child ledger，仅在立即复核 boot、process creation identity/liveness 后 signal。PID reuse、不同 boot、退出/身份不可查均跳过；回归用活跃无关进程验证不会发出错误 signal。
- 本轮最终验证：updater focused **3 suites / 19 passed**（7-case composed integration、cleanup 2、volume-space 10；253.82s）；完整 server unit **52 suites / 311 passed / 20 todo**；full server E2E **16 suites / 117 passed**（52.239s）；release/bootstrap/gate/resolver scripts **110 passed / 2 skipped**；root typecheck/build 与 diff-check exit 0。受影响 server 小集另有 **5 suites / 34 passed**。Gate 0.2.5 仍因 `candidate.sourceCommit` 缺失按预期 exit 1。首次 stdio 错误、真实 accept 的 previousVersion/currentVersion 契约差异、receipt 新字段与 CI 命令的精确预期不符均保留原日志并修正对应 fixture/断言，未弱化 process/WAL/fence/restart 断言。既有 ts-jest/lifecycle/MCP 日志仍如实保留。
- 未重跑未变更的 artifact 安装或完整 32 分钟 updater；原日志保留。Minor M1 expected legacy/progress noise 与 M2 extracted-CLI relocation proof 仍 open。Audit 仍为 full **4C/7H/25M/9L**、production **1C/5H/19M/0L**（均 exit 1），不构成风险接受；**0.2.5 / UNCONFIGURED / real evidence pending** 不变。无 subagents、push/PR/hosted trigger/tag/sign/release；Important I1–I4 待独立复审。

## Task 11 fix round 2/5 — chapter I1/I2 and M3（2026-10-28）

- I1 修正固定 fence 比较：Web 保留 accepted attempt、登录会话、目标版本和已观察 fence；同一 attempt 的 authenticated target 必须保持 `0.2.5`，fence 只能相等或单调前移。缺失/不同 attempt、缺失/不同 target、缺失或回退 fence 均 fail closed。真实 server projection fixture 从 `PREPARED/A/2` 推进到 `OLD_STOPPED/A/3`，COMMITTED 与 ROLLED_BACK 均正确归属。Focused RED 7 failed/19 passed，GREEN **26/26**；full Web no-cache **22 files / 242 passed**。
- I2 让同一不可变归档同时携带 `apps/web/dist-root` 与 `apps/web/dist-fs`。Web build、packager、verified archive policy、release workflow、artifact smoke、server static default、Nginx aliases、bootstrap/update fixtures 和活动文档使用同一目录契约；`current` 整体切换 release，不重建或改写已验收 payload。
- Actual host archive 首轮在 verified policy 仍要求单 `apps/web/dist/` 时 **4 个测试失败，43.706s**；修复后 extracted suite **4/4 passed，140.662s**，从 archive 内 `dist-root` 启动 server，并验证 root 与 `/fs/` 的 index、prefixed asset、router fallback、`/fs/api/v1/...` proxy、early bootstrap 和 cache。Direct shipped smoke 同一 payload 也通过。
- M3 安装说明改为安装根运行 `node updater/dist/cli.js launch --root .`；M1 输出噪声与 M2 extracted managed CLI relocation proof 仍 open。
- 验证：release tools **51/51**；update-core full **6 suites / 92 passed / 2 skipped**；server unit **52 suites / 311 passed / 20 todo**；serve-static E2E **4/4**；server full E2E **16 suites / 117 passed**；真实 process/WAL integration 单例 **1 passed / 6 filtered**（39.97s）；root typecheck/build exit 0；notes/version exit 0；release gate 按设计 exit 1（`candidate.sourceCommit is missing`）。未重跑未变更的 32 分钟 full updater。
- 当前 audit 未刷新/修复：full **4C/7H/25M/9L**、production **1C/5H/19M/0L**，均 exit 1。多数 advisory 标记 fix available；body-parser/multer 涉及 `@nestjs/platform-express@12.3.2` major，Zod 需 4.x major。风险未接受，发布 blocked。
- **0.2.5 / UNCONFIGURED / candidate run+digests / real platform acceptance pending** 不变。无 subagents、push/PR/trigger/tag/sign/release；I1/I2/M3 待 independent re-review。

## Task 11 chapter fix round 3/5 — projection build prerequisite（2026-10-28）

- Round2 independent review 已关闭 I1/I2/M3；新 Important I3 是真实 Web projection fixture 的 server dist 前置构建遗漏。普通 CI `test` 与 tag `verify` 现在均按 shared → update-core → updater → server 顺序构建，再运行 Server/Web tests；README 明确 fresh checkout 或独立 Web 验证所需的 runtime/server 构建命令。未改动已关闭的 fence/target、双 bundle 或 launcher 行为。
- 两个新增 workflow 顺序回归 RED **2 failed**；移走旧生成目录、确认 `apps/server/dist` 不存在后，真实 Web projection RED **2 failed / 24 filtered**（缺少 server module）。从该缺失状态完成 runtime/server 构建后 GREEN **2 passed / 24 filtered**；full Web no-cache **22 files / 242 passed**。Release tools/resolver/gate tests **110 passed**，包含两项顺序回归。独立 RED/GREEN 日志见 `task-11-logs/fix3-*`；这不是 hosted CI 运行证明。
- Root typecheck/build 与 `git diff --check` 均 exit 0。未触及 runtime 源码，未重跑 server unit/full E2E、slow artifact/full updater；server unit/E2E 的上一轮通过记录仍保留，不冒充本轮重跑。最终 owned commit 记录于本地 Task11 round3 report。
- M1/M2 仍 minor open；audit 未刷新且未接受，full **4C/7H/25M/9L**、production **1C/5H/19M/0L**；发布仍 blocked。**0.2.5 / UNCONFIGURED / candidate run+digests / real external evidence pending** 不变；无 push/PR/trigger/tag/sign/release。

## Task 9 / Chapter 7–9 fix round 3/5 — I1–I4

- I1: scheduled install now carries explicit pre-freeze/freeze-started/close-started progress. A proved pre-freeze failure durably fails the exact attempt, retires its owner/OS guard and restores admission/background leases for a fresh confirmation. Freeze or partial close never thaws the source. Real coordinator/executor + SQLite regressions cover file/parent snapshot flush, drain, partial freeze and close failures.
- I2: rollback detaches DB/WAL/SHM/journal into a protected DB-volume diagnostic directory, bound to the original rollback intent across recovery fence changes. A protected backups-root manifest references that set; canonical drift is rejected before diagnostic writes. Retention validates the reference against complete journal history, preserves latest failed/other bounded sets and snapshots, and applies exact-ID acknowledgment to the reference and its corresponding local diagnostic set.
- I3: the whole strict journal-history inspection and terminal audit replay holds a counted audit lease. A next scheduled install drains that lease before snapshot; maintenance/frozen admission defers reconciliation. Validated older terminal/restart events survive newer PREPARED attempts and interrupted inserts retry idempotently. Deferred timers are retired at module shutdown.
- I4: normal and authorized validation/gated startup share the read-only canonical DB/storage/temp and production-environment preflight. Verified inherited authority bypasses only normal active-journal refusal. Actual bootstrap regressions exercise both startup modes with real retargeted junctions/directories before the application startup/import boundary.
- Fresh verification: affected updater **4 suites / 56 passed**; server unit **52 suites / 311 passed / 20 todo**; Web no-cache **17 files / 186 passed**; final full E2E **16 suites / 115 passed**; selected real production rollback **3 passed / 32 filtered out**, 122.780s; root typecheck/build and diff-check exit 0. Initial E2E was **114 passed / 1 failed** because its exact executor-context assertion omitted `onProgress`; the callback assertion was added and focused 1/1 plus final full 115/115 passed. The interrupted earlier E2E/production session outcomes were unavailable and are not claimed. No broad slow production matrix rerun; hosted/platform/service/power-loss/Nginx/FRP acceptance remains pending. Version **0.2.0**, publisher key `UNCONFIGURED`; no external calls/push/tag/release. Independent review must confirm I1–I4 closure.

## Task 10: 管理员更新 UI、维护遮罩与静态缓存恢复（2026-10-28）

- 设置页新增独立 `UpdateSection`，读取现有 `GET /updates/status` 与 check/prepare/install 控制器的真实 response/DTO；展示当前/最新版本、双语且省略空分类的发布说明、风险、检查时间/错误、managed/bootstrap/Docker/unsupported 能力和准备进度。确认对话框要求当前密码，并在 TOTP 已启用时要求六位码；密码/TOTP 仅保存在组件内存，关闭或请求完成即清空，prepare/install 均防重复提交。
- 安装 `202 PREPARED` 后轮询只读 status，并以 `FAILED`、`ROLLED_BACK`、`COMMITTED` 显示失败、回滚和成功终态。更新状态不进入可编辑 settings payload，也不写入 localStorage/sessionStorage 或日志。
- 全局 `maintenanceStore` 仅由 HTTP `503` 且 code 精确等于 `UPDATE_MAINTENANCE` 激活，认证 401/403 与其它 503 code 不会误分类。维护期间普通 API 在客户端暂停，`/updates/status` 仍经 Task 3 base helper 在 `/` 与 `/fs/` 下轮询；遮罩显示阶段、目标版本、attempt、重试状态，并在终态关闭。
- 缺失 hashed script/style 或 Vite preload/chunk error 时，先写 session guard 并最多自动 reload 一次；若同 session 再次失败则显示可恢复错误与显式重试，不形成刷新循环。
- ServeStatic 对 `index.html` 与 SPA fallback 发送 `Cache-Control: no-store`，hashed assets 发送 `public, max-age=31536000, immutable`；Nginx 根路径与 `/fs/` 示例采用同一边界，并保留现有 internal update route 精确 deny。
- Fresh 验证：focused Web **5 files / 53 passed**；full Web no-cache **20 files / 216 passed**；server unit **52 suites / 311 passed / 20 todo**；ServeStatic E2E **4/4**；controller `require_escalated` full server E2E **16 suites / 117 passed**（51.729s）；root typecheck/build、根路径与 `/fs/` Web build、diff-check 通过。第一次本地 escalated E2E 启动请求两次在自动审批服务返回 HTTP 502 时未执行；sandbox fallback 因 loopback listen `EACCES` 停止且不计为通过，最终由 controller 在原 worktree 成功运行 full E2E。
- 仍待真实浏览器 375px/视觉/键盘行为、真实维护窗口内页面刷新、实际缺失 chunk 恢复、managed upgrade/rollback、真实 Nginx/FRP 与 hosted Windows/Linux/Node 20.17 人工验收。产品版本保持 **0.2.0**，publisher key 保持 **UNCONFIGURED**；未调用外部 GitHub/release/生产服务，未 push/tag/Release。

## Task 10 fix round 1/5 — I1–I5（2026-10-28）

- I1：Vite 在最终 HTML 的 `<head>` 起始位置内联 classic recovery bootstrap，使用同一 recovery 实现并在 entry/modulepreload/CSS 之前执行；不再依赖 React 入口模块自身成功加载。root 与 `/fs/` 实际构建 shell 的独立执行回归覆盖入口 JS/CSS 缺失、一次 session reload 和再次失败后的可恢复 UI；head 阶段没有 body 时也能显示错误。
- I2：匿名或 status 返回 401/403 的会话改用现有公开 `GET /auth/status` 探测维护结束，该接口仍受 server maintenance barrier 约束；未开放管理员 status。认证 login/TOTP/recovery/refresh/logout 可到达 server，避免客户端合成维护错误；token/session 变化清理维护状态、终止旧轮询，旧请求迟到的 503 不会重新激活遮罩。真实 API/store 联动回归覆盖 root/fs 匿名恢复、过期凭据连续 503 后恢复、refresh 和 logout cookie revocation；安装轮询也在会话变化时退出。
- I3：保留接受安装时的 attempt_id 与 fence，只认同一身份的阶段/终态；不同 attempt、变化 fence 或缺失身份均停止轮询并显示尝试被替代/无法确认，不能显示为本次成功。成功/失败/回滚 fixture 均携带实际身份。
- I4：以真实 `decision=unavailable`、`capability.mode=unmanaged`、`reason=UNMANAGED_INSTALL` 响应展示 bootstrap 指引，同时保留 managed 安装的 migration `manual_bootstrap` 分支。
- I5：Nginx root/fs assets 使用按 response status 的 map：200/206/304 immutable，其它响应 `no-store`；移除额外 expires，避免错误被缓存一年。配置 fixture 覆盖成功、403/404/500/503、index/fallback 及既有 API 边界；真实 Nginx/FRP 与 `nginx -t` 仍 pending。
- Fresh 验证：focused Web **7 files / 72 passed**；full Web `--no-cache` **22 files / 235 passed**；ServeStatic focused E2E **1 suite / 4 passed**；root typecheck/build、root `/assets/` 与 `/fs/assets/` 构建及 bootstrap 顺序检查、`git diff --check` exit 0。本轮未改 server 生产代码，按授权不重复无关 full server unit/E2E；上节 controller 117/117 为上一轮证据。预期 PageErrorBoundary 日志及首次 static RED 的既有 ts-jest transform 提示仍存在（Minor1，未作为本轮五项修复范围）。完整命令/RED/GREEN 见本地 Task10 report 的 fix round 1 附录。
- 产品仍 **0.2.0**、publisher key **UNCONFIGURED**；未使用 subagent、外部服务、push/tag/Release。真实浏览器/375px/键盘、维护窗口刷新/缺失 chunk、managed upgrade/rollback、hosted Windows/Linux/Node 20.17 仍需验收，I1–I5 待独立复审确认。

## 项目状态

| 方面 | 状态 |
|------|------|
| 设计文档 | v2.3 as-built 更新；Phase 1 实施计划迭代至 v1.7（经两轮外部评审） |
| 项目管理 | AGENTS.md 已建立 |
| 代码实现 | Phase 1/2 与 release-auto-update Task 1–11 的本地实现及 task/chapter review 已完成。包括签名发布基础、managed launcher、写栅栏/快照、真实重认证、排他 handoff、guarded 人工恢复/回滚/重启验证、retention、审计对账、管理员更新 UI、缓存恢复、双 base 制品及发布门；本节顶部记录最终同波次修复与待 scoped 复审状态。真实 managed upgrade/断电、hosted Windows/Linux/Node 20.17、Docker/Nginx/FRP、浏览器与 375px 人工验收仍 pending；未知身份与无法证明 writer 退出的恢复继续 fail closed |
| 自动化 | Task 11 initial serial baseline（pre-handoff/disk 覆盖缺口由 I1/I2 修正）：server unit **52 suites / 311 passed / 20 todo**；full E2E **16/117**；Web no-cache **22 files / 235 passed**；update-core **6 suites / 92 passed / 2 skipped**；full updater **19 suites / 249 passed / 2 skipped**（含 7-case integration 与 host artifact suite）；release/bootstrap/gate scripts **109 passed / 2 skipped**；root typecheck/build、expected-node 0.2.5 built-in smoke 与 diff-check 通过。一次并行 artifact+server-unit 运行出现 Win32 journal sharing error，该 case isolated 通过；最终 serial server unit 全绿，因此仅记录为并发负载症状，不宣称单次复跑已证明通用根因。Expected ts-jest/lifecycle/MCP logs、PageErrorBoundary test log 仍存在；root `npm test` 与 lint 仍不可用，未以其代替门禁。 |
| 用户手动验收 | **Partial**：真实 MCP 客户端已通过 `server_info`、上传、列表、分享、浏览器下载/读回、审计查询及 Token 吊销；直接 MCP `download_file` 工具当前不存在。375px 小屏、TOTP/恢复码真实流程及页面刷新后的断点续传仍 Pending |
| 发布安全门 | **Blocked by fresh audit**：2026-10-28 full **4C/7H/25M/9L**、production **1C/5H/19M/0L**，两条 audit 均 exit 1。此前 `7a5ba50` 的零 Critical/High 是历史快照，不能代表当前依赖图。多数 findings 标记可修复，但 `body-parser` 需 Nest Platform Express 12 major、`zod` 需 4.x major；Task 11 未自行跨 major 修复或接受风险。真实客户端、小屏、认证、续传、双平台/Docker/Nginx 验收也仍 pending |
| 发布自动门 | **v0.2.5 local candidate；stable tag/release 仍禁止**：版本、双语 notes、canonical manifest、双平台制品、candidate evidence、tag 重建 digest 匹配和 protected signing workflow 已落地。Task 11 gate 要求九项 v0.2.5 更新系统验收并保留 v0.2.0 历史 schema；候选必须匹配精确 commit/run/digest，tag 必须从记录的候选源重建并在签名前核对字节。当前 [v0.2.5 证据](../release-evidence/v0.2.5.json) 全部 pending，未运行 hosted candidate 或真实双平台/Docker/Nginx 验收；公钥 **UNCONFIGURED**，签名 fail closed。 |
| 部署 | 单进程模式（默认）；已提供 Nginx 根路径/`/fs/` 子路径反代示例。Task 3 round 1 修正子路径 API 代理保留 `/api/` 前缀，chapter P1 修复保留 canonical init 精确回环 allow/deny，并以大小写不敏感 regex 拒绝整条路径大小写/尾斜杠变体；实际配置静态回归对照已安装 Express matcher，覆盖根路径与 `/fs/`、URI 解码/斜杠/点路径规范化及 settings/MCP/ticket 路由；本机未安装 Nginx，`nginx -t` 与真实代理验收仍 pending |

## Task 4: Node-only 更新核心（2026-10-27）

- **Task 4 fix round 1/5（Important 1）**：release version gate 的显式产品清单已包含 `packages/update-core/package.json`，当前 root/server/web/shared/update-core 共 5 个 manifest 必须与 tag 一致，缺失或版本错配均拒绝；第三方工具不纳入产品版本，尚不存在的 updater 不提前要求，Task 5 新增后必须加入清单。本轮 RED 为 release tools 39 passed / 4 failed；GREEN 43/43；update-core 6 suites / 92 passed / 1 skipped（沿用 Windows 文件 symlink 权限边界），包含实际 publisher ZIP/tar.gz 兼容回归，package typecheck 退出 0。本轮仅执行受影响的 focused 检查，未重跑未变更的 server/Web 重型套件。
- 产品版本继续为 `0.2.0`。新增 `packages/update-core`，直接声明 `canonicalize`、`semver` 和 Win32 FFI 适配依赖 `koffi`；根 build/typecheck 显式按 shared → update-core → server → web 执行，typecheck 在 shared 检查后生成其声明供依赖包使用。Web/shared 源码没有导入该 Node-only 包。
- Manifest 使用 RFC 8785 字节一致性与 Ed25519 签名；仅接受显式受信任公钥 `KeyObject`，严格拒绝未知字段/协议、不安全数字、非 stable SemVer、非法 Unicode/日期、签名篡改与不一致的制品 URL/平台/格式。迁移工作区有迁移时 multiplier 2–64、min bytes 至少 256 MiB；无迁移时两者必须为零。选版只接受更高 stable，并给出平台/Node/updater/bootstrap 边界。共享生产公钥仍为 `UNCONFIGURED`，未增加生产信任根。
- Release source 默认只查询 `TZLXM/FileStation-webservice` 的 latest stable Release；使用 publisher 实际的 `update-manifest.json` 和 `update-manifest.json.sig`，限制 HTTPS、重定向主机/次数、超时和读取字节。全部新增 fetch 测试均为注入的离线 Response，没有调用 GitHub/API 或外部系统。
- ZIP 与 tar.gz 读取真实归档流，支持 publisher 单一 `filestation-v<version>-win-x64/` 或 `-linux-x64/` 前缀，剥离前缀后要求 server/web/shared dist 与 node_modules 内容。拒绝遍历/drive/UNC、链接/特殊类型、重复/大小写冲突、data/.env/updater、尺寸/数量/比率超限和声明不符；ZIP 再核对中央/本地记录、CRC 与解压观察值，tar 核对 USTAR checksum/padding/gzip 流。
- inspect/extract 共享同一只读句柄，记录 identity/size/SHA-256；各次实际解析/解压消耗的压缩字节也必须匹配原摘要，绝不按源 pathname 重开。Windows 本机 `O_NOFOLLOW/O_SYMLINK/O_SYNC` 均缺失，使用真实 `CreateFileW(FILE_FLAG_OPEN_REPARSE_POINT)`、同句柄属性/volume-file identity 与 ReadFile，源及逐级 ancestor 保留拒绝 write/delete sharing 的句柄。POSIX 使用真实 O_NOFOLLOW，无零值替代。目标必须不存在，在调用方控制的私有父目录下创建本次根和随机子 staging，exclusive/no-follow 创建输出并再次计数；失败只清理本次创建根，已有目标/旁边文件保留。
- 本机 Node 22.14.0 Windows x64：真实文件打开、publisher 生成的两种格式、junction 拒绝和 inspect 后 pathname rename 被锁阻止均通过；独立注入适配器测试验证 Win32 调用序列。文件 symlink fixture 因本机权限限制跳过 1 项，不作为真实覆盖；Linux 与 Node 20.17 hosted 运行、Task 5 安装根 ACL/切换/持久化及人工升级验收仍待后续，未声称部署/发布完成。
- 首次完整 root typecheck/build 发现此前 chapter 的 `base-url.test.ts` 三处 ILayer.match 类型缺口；按用户新增授权，仅在该测试增加局部结构 typeguard，保留所有 matcher 断言，未更改 Nginx/URL 生产逻辑或放宽全局 strict。修复后 focused suite 与 root 两项均通过。完整 server/Web 套件仅运行一次；未重复无关回归。Lint 仍因缺少 ESLint 不可用，根 npm test 的 shared script 边界不变；本次未刷新 audit、未 push/tag/Release。

完整命令、RED/GREEN 输出、变更路径与自审边界见 [Task 4 report](../.superpowers/sdd/2026-09-29-release-auto-update-implementation/task-4-report.md)。

## Task 5: Durable updater primitives / fix round 1/5 (2026-10-28)

- Node-only `@filestation/updater@0.2.0` directly depends on dotenv/shared/update-core/koffi. Root build/typecheck retain explicit shared → update-core → updater → server → web ordering.
- Journal records are append-only, sequenced and checksummed, with durable intent → action → durable completion. Ordinary open/read never truncate partial tails; append refuses an unrepaired tail. Explicit `repairJournalTail` requires retained recovery ownership and verified writer exit, with journal write-queue coordination. Status remains a secret-free whitelist projection.
- Owner/recovery records retain exclusive creation. A permanent OS guard now serializes stale-generation inspection → quarantine → replacement and remains held for the whole recovery handle lifetime: Windows CreateFileW share=0, Linux native flock(LOCK_EX|LOCK_NB). The guard path/inode must never be replaced or removed. Contention/unknown identity fail closed; process exit automatically releases kernel exclusion.
- Process identity distinguishes confirmed absence (ENOENT / explicit CIM no-process), verified PID reuse and ESRCH from permission/query/malformed-response failures. Unknown identity throws. Boot mismatch remains fail closed; PID/port alone cannot prove death.
- Authenticated `recoverAttempt` verifies attempt/expected fence, recovery actor and stopped old owner; durably binds the actual recovering process, advances fence and preserves phase plus the pending filesystem intent. Different-PID restarts before/after owner replacement are covered. COMMITTED rejects rollback transitions. Handoff still requires matching inherited identity and proven old-process exit.
- Windows uses real CreateFileW write-through, WriteFile, FlushFileBuffers and MoveFileExW write-through; Node fs.sync maps to FlushFileBuffers but plain Windows rename is not write-through. Complete protected DACL replacement/readback retains only current user/SYSTEM/Administrators and removes explicit Everyone/Users grants. POSIX file/directory modes remain 0600/0700 with fsync.
- Current-link recovery covers Windows stage/detach/attach intent/action/completion boundaries, completed-history gaps and restore/cleanup recovery crashes followed by repeat recovery. Complete-payload eight-state real junction detach matrices fail closed except uniquely recoverable combinations. Linux uses same-directory symlink plus rename.
- Windows actual volume IDs now use canonical GetVolumeNameForVolumeMountPointW GUIDs. Mount aliases aggregate all concurrent artifact/retained-release/DB/WAL/SHM/snapshot/restore/migration budgets and margin; maintenance rechecks remain required and unique rollback assets are never deleted. Separate volumes remain separate. Large DB/logical/snapshot fixtures each dominate the migration minimum; native-flush-boundary failure tests assert no action/completion.
- This round: updater **7 suites / 59 passed / 2 skipped**; core **6 suites / 92 passed / 1 skipped**; release tools **45/45**; root typecheck/build exit 0 and updater/core dist exist. Later test-only fixture improvements passed corresponding journal/volume suites; unchanged heavy suites were not repeated. Previous server unit **172 passed / 20 todo**, E2E **85 passed**, Web no-cache **186 passed** are historical results, not new runs. Lint remains unavailable; root npm test still fails on shared's missing test script.
- Local runtime is Node 22.14.0 Windows x64: real Win32 guard cross-process exit/kill, write-through, flush, rename, CIM, exact ACLs, junction recovery and volume GUID probe ran. Linux flock adapter sequences ran with injection only. The two updater skips are real Linux /proc identity and POSIX symlink switching because the host is Windows; core's one skip is its file-symlink fixture whose probe catches EPERM/EACCES. **Real Linux and Node 20.17 hosted checks remain pending.** Independent review remains pending after this fix commit.

Task 9 orchestrator, maintenance snapshots/restoration, global WriteBarrier and the remaining update lifecycle commands remain outside Task 5. No external service/API calls, push, tag or release. Exact RED/GREEN evidence, changed paths and self-review limits: [Task 5 report](../.superpowers/sdd/2026-09-29-release-auto-update-implementation/task-5-report.md).

## Task 6: Managed bootstrap, stable launcher and pre-write validation (2026-10-28)

- Added `filestation-updater bootstrap|launch|status|recover`, thin Windows/Linux bootstrap/start scripts, and a server-side launcher/preflight split. Root `.env` values load before server module imports; existing process variables win. Managed launch validates install root cwd, current junction/symlink realpath, installed metadata and absolute canonical DB/storage/temp paths before importing `AppModule` or creating directories/opening SQLite.
- Bootstrap uses the existing durable filesystem, process/boot identity and journal contracts. It requires a stopped old boot/PID/process-creation identity, writes a same-parent exclusive bootstrap lock only after read-only path/process/space checks, resolves relative path changes explicitly, preserves default canonical data locations, and fails closed on stale/direct release execution or metadata drift.
- The protected backup is built by an explicit, symlink-safe tree walk rather than a recursive copy of the install destination. It stores a manifest, verified SQLite snapshot, recoverable legacy source and separate `env/legacy.env`; `.git`, logs/caches, database/WAL/SHM and `data/storage`/`data/temp` are excluded from the source copy and runtime storage is never copied wholesale. Nginx files/services are never modified or reloaded.
- `apps/server/dist/bootstrap/bootstrap-snapshot.js` is an independent direct-`sqlite3` CLI. It opens source/snapshot connections read-only, uses `VACUUM INTO ?`, verifies `integrity_check` and `foreign_key_check`, removes a failed output, and never imports or starts Nest.
- Managed startup records `FILESTATION_INSTALL_ID`, `FILESTATION_INSTALL_ROOT` and the real release root. Normal startup calls `app.enableShutdownHooks()`. Active update recovery remains fail closed with Task 9 guidance rather than inventing orchestration or mutating journal state.
- Added the minimal fresh-CI closure repair: server directly depends on `@filestation/updater`; CI/tag verification now build shared → update-core → updater before server tests; release artifacts include updater/update-core manifests+dist and the thin launcher/bootstrap scripts. Task 11 still owns final v0.2.5 notes, evidence gates, hosted Linux and full end-to-end upgrade acceptance.
- Task 6 Windows-local evidence: focused updater **3 suites / 22 passed**; full updater **10 suites / 81 passed / 2 skipped**; bootstrap/launcher fixtures use real junctions and protected DACLs under elevated fixture execution; server bootstrap **3 suites / 9 passed**; script checks **2 passed / 1 skipped** (Linux `bash -n` pending); release tools **47/47**; full update-core **92 passed / 1 privilege-dependent symlink skip**. Additional required repository counts are recorded in the Task 6 report.
- Local runtime is Node **22.14.0 win32 x64**. Real Linux/Node 20.17 hosted execution, physical power-loss durability, actual Nginx/FRP validation, a real candidate archive, and manual upgrade/rollback drills remain pending. No claim is made that Task 6 completes stable release or Task 9.

### Task 6 fix round 1/5 (2026-10-28)

- Addressed the ten Important review findings: actual CommonJS CLI loading and dotenv path wiring, copied workspace-link relocation, strict comparable boot/process proof, managed-layout missing-metadata rejection, fresh canonical target checks, read-only strict journal inspection, pre-import recovery/COMMITTED authority gating, recovery-asset idempotence validation and asset/parent flush before publication. Shared disk preflight is used by the real launcher and direct server entry; legacy source startup remains available.
- Compiled CLI tests now execute non-dry synthetic bootstrap and a harmless fixture server import, with dotenv-only custom paths, process precedence, install/release identity and wrong-cwd rejection. Fixtures move the old source away and execute dependencies from backup/release/standalone/restored trees. Linux bash syntax plus actual fixture bootstrap/launch dry-run branches are implemented, explicitly pending execution on Linux.
- Latest verification: full updater **10 suites / 111 passed / 2 platform skips** (Task 6 subset **52/52**); server bootstrap **12/12**; script **3 passed / 2 Linux skips**; server unit **184 passed / 20 todo**; E2E **85/85**; Web no-cache **186/186**; update-core **92 passed / 1 privilege skip**; release tools and release-gate tests **47/47 each**; root typecheck/build exit 0. The report records the initial parallel updater timeouts and audit-clock timing failure and their serial reruns; no unrelated production/test cleanup was made. Existing ts-jest warnings remain disclosed.
- No real data/env bootstrap, user-process stop, Nginx/service mutation, external/hosted calls, push/tag/Release, Task 7 or controller-ledger changes. Product version remains **0.2.0**; Task 5 report stays intentionally unstaged. Linux/Node 20.17, physical power loss, hosted candidate and manual release acceptance remain pending; Task 9 recovery still fails closed. See the appended [Task 6 report](../.superpowers/sdd/2026-09-29-release-auto-update-implementation/task-6-report.md).

### Task 6 fix round 2/5 (2026-10-28)

- Bound startup-mode detection to the current server's `apps/server/dist` deployment root, actual bootstrap `releases/v<version>-<fingerprint>/apps/server/dist` / `current` structure, standalone `updater/dist/cli.js`, explicit install root and specific metadata/recovery markers at the deployment/cwd. Generic `updater`/`releases`/`current` entries are checked only at the actual deployment root; unrelated children of ancestors or an unrelated cwd no longer turn legacy startup into a managed-metadata error. Owned layouts, old releases, explicit managed env and dangling markers still fail closed before import/writes.
- RED: six unrelated-sibling/cwd regressions failed; an additional four owned-layout/dangling-current retention checks failed during narrowing. Final GREEN: server bootstrap **3 suites / 29 passed** (startup-mode **23**, existing preflight/snapshot **6**), retained updater launcher **19/19**, scripts/compiled non-dry fixture **3 passed / 2 Linux skips**. Root typecheck/build passed; final affected server typecheck/build also passed after the last bounded marker change. Working/staged diff checks passed. Existing ts-jest warnings remain; unchanged server full-unit/E2E, Web and full updater suites were not repeated in this bounded round.
- Synthetic temporary Windows fixtures use actual junctions and bootstrap release names; real Linux/Node 20.17 and existing hosted/manual/durability acceptance remain pending. No agents, external calls, push/tag/release or unrelated changes. The appended Task 6 report stays local and unstaged alongside the untouched Task 5 report.

### Task 6 fix round 3/5 — chapter C46-1 through C46-6 (2026-10-28)

- Addressed all six chapter findings. Bootstrap excludes the canonical union of original/proposed DB/WAL/SHM/storage/temp, including runtime aliases; `database.sqlite` verifies the original DB, while a changed target gets its own `target-database.sqlite` and manifest identity/receipt. Original runtime data is not copied into either code tree. Old/new snapshot and WAL bounds feed the existing volume planner.
- Bootstrap now requires an explicit original `NODE_ENV` (production/development/test), validates production JWT presence before locks/directories, and requires secure resolution of process-only production variables. `--production-env-resolution service` records names/source only; it never persists shell secrets. Managed production metadata enforces effective mode/secret before imports/writes, and service mode requires both values from the actual calling environment, preventing stale dotenv fallback. Normal legacy startup is unchanged.
- Managed paths use dotenv quoting selected by exact parse round-trip, with control/unrepresentable paths rejected before publication and preservation checks for unrelated values. Idempotent success requires exclusive bootstrap ownership and no publication marker/foreign bootstrap lock; interrupted publication returns bootstrap-recovery-required without editing another owner's state. Launch/status also recognize the parent bootstrap lock.
- Root typecheck/dev establish emitted shared → update-core → updater prerequisites through `build:runtime` / `dev:prepare`. Two isolated fresh fixtures start without dist, compile real TypeScript dependencies and load the emitted runtime. Linux docs/help consistently advertise **bash scripts/<helper>.sh**; private files remain 0600. A real publisher → verified-extractor Linux branch checks 0600 helpers using those advertised commands; execution is explicitly pending on Linux.
- Verification: full updater **11 suites / 137 passed / 2 Linux skips** (Task 6 subset **78/78**); server unit **201 passed / 20 existing todo** including bootstrap **29/29**; E2E **85/85**; Web no-cache **186/186**; core **92 passed / 2 skips**; release tools/gate **47/47 each**; combined scripts/fresh prerequisites **6 passed / 2 Linux skips**. Root typecheck/build passed. The final localized dotenv preservation check also passed **14/14**, final updater typecheck/build passed, and rebuilt compiled CLI non-dry fixture passed again. Existing ts-jest warnings and expected error-boundary stderr remain disclosed; no unrelated configuration cleanup or unchanged full-suite repetition after those localized checks.
- CURRENT and operator docs are updated; the detailed round-three report remains local/unstaged with the untouched Task 5 report. No controller progress, Task 7, agents, real data/env bootstrap, process stop, service/Nginx mutation, external calls, push/tag/release or publisher-key changes. Version stays **0.2.0**. Real Linux/Node 20.17, hosted/native production closure, physical power-loss and manual release acceptance remain pending; chapter scoped re-review is required before Task 7.

## Task 7: Gated startup, global WriteBarrier, snapshot and durable handoff (2026-10-28)

- Fix-round 1 addresses independent review R1/P1, R2/P1 and R3/P2: requests disconnected during asynchronous authentication are rejected before handler entry if their lease was released; snapshots close the verifier, flush the finished file and then its parent directory before returning a receipt; post-queue and post-open freeze assertions now run inside their release/close finally scopes. Flush errors prevent receipt return and `SNAPSHOT_READY`. No timeout workaround or weaker gate was added.
- Fresh fix-round verification: serial server unit **41 suites / 250 passed / 20 todo**, full E2E **11 suites / 87 passed**, Web no-cache **17 files / 186 passed**, root typecheck/build and diff-check passed. Eight added regressions cover delayed-auth disconnect/rejection, flush ordering/faults with real coordinator publication rejection, and deferred queue/open cleanup with an actual closed SQLite connection. Independent scoped re-review remains required; **Task 8 stays blocked until that review is clean**. Task 9 authority/orchestration remains deferred.

- Added a process-wide `WriteBarrierService`/`WriteFreezeService`. A global Nest guard takes the write lease before route authentication; a global interceptor runs handler work inside that lease. Database and HTTP business endpoints return stable `503 UPDATE_MAINTENANCE` with `Retry-After: 5` after admission closes, including requests that would otherwise fail authentication. Only the method-level side-effect-free `/api/v1/updates/status` and capability-bound internal health route bypass this gate.
- Request leases now require both response `finish`/`close` and handler completion, so a streaming response or client disconnect cannot release an active writer early. Upload owner finalization forks a separately counted lease that survives request release. Storage startup/scan and Cron work require explicit activation and background leases. File lifecycle, audit purge, recovery cleanup, upload finalizers and direct filesystem finalizers all stop acquiring work during maintenance.
- TypeORM source connections are irreversibly switched to `PRAGMA query_only = ON` after successful snapshot verification. A shared frozen latch also guards `DataSource`, repository, `BEGIN IMMEDIATE`/new independent sqlite connections, query helpers and storage operations. Focused tests use real SQLite files and assert repository insert, raw query, a newly created immediate-transaction service and storage write all fail after freeze.
- The SQLite snapshot uses `VACUUM INTO ?` into `<installRoot>/backups/<attempt>/update-snapshot.sqlite`, rejects symlinked backups/destination directories and verifies source and an independently reopened snapshot with `integrity_check` and `foreign_key_check`. The test disables WAL auto-checkpoint and proves a committed row present only in the WAL is included.
- Startup execution modes are distinct from legacy/managed installation detection. `--startup-mode=normal|validate|gated` is parsed separately; environment variables and attempt flags without the explicit mode remain normal. Non-normal modes require a complete attempt and fail closed through an injectable `TrustedStartupAccess`; the default implementation refuses because Task 9 owns inherited-channel capability verification and transport.
- Validate mode imports only Config + `DatabaseModule` + internal health and listens on a random loopback port. Synthetic tests assert migrations/PRAGMA health, attempt heartbeat, package/dependency reporting, no business routes, no storage/temp directories, no init-token write and unchanged DB/storage fingerprints. Gated mode imports the full application only after trusted authorization, closes the barrier before initialization, serves maintenance until the matching durable `COMMITTED` journal record, then runs storage/lifecycle/post-commit activation under a private committed lease before opening admission.
- Added `DatabaseSnapshotService.freezeSourceDatabase()`, `ShutdownCoordinator.handoff()` and injectable `HandoffSpawner`. Fake-spawner tests prove snapshot, freeze, waiting-process start, `app.close()` and only-then `HANDOFF_READY` ordering; a failed close leaves a pending close intent and never writes `HANDOFF_READY`. The default spawner refuses because Task 9 owns the real `continue --attempt` command and old-process exit orchestration; Task 7 never writes `OLD_STOPPED`.
- `StorageService.activate()` and `FileLifecycleService.activate()` replace unconditional bootstrap work. Normal startup calls both explicitly before public listen; validate/gated startup keep them closed. No WebSocket gateway exists today; any future gateway must acquire `source: 'ws'` before command handling.
- Task 8 should extend the existing method-level `/api/v1/updates/status` controller with check/prepare/install rather than add duplicate routes. Task 9 owns real inherited capability transport, promote protocol, updater continuation, `OLD_STOPPED`, live process-exit proof and old-release restart coordination. This task did not add install orchestration or real startup authority.
- Local limits remain: Node **22.14.0 win32 x64** only; real Linux/Node 20.17 hosted execution, physical power loss, actual managed-upgrade process handoff, live candidate/Release, Nginx/FRP and manual acceptance remain pending. No real data/env bootstrap, external service call, process stop, push/tag/publication or production key use occurred. Product version remains **0.2.0**. Exact RED/GREEN commands and self-review limits are in [Task 7 report](../.superpowers/sdd/2026-09-29-release-auto-update-implementation/task-7-report.md).

## Task 8: Update check, exact preparation, admin confirmation and install handoff (2026-10-28)

- Extended the existing `UpdateStatusController`/`UpdateStatusModule` seam into the single `/api/v1/updates` route owner. `GET /status`, `POST /check`, `POST /prepare` and `POST /install` all require bearer-admin authentication; API-token principals fail through the JWT endpoint-scope guard and refresh-cookie-only requests fail before controller code. Status remains the only side-effect-free maintenance-readable route.
- Check performs a nonblocking startup refresh, coalesces concurrent requests, applies a jittered six-hour cache and a manual-check cooldown, retains the last successful view on failure, and never downloads an artifact. It consumes the signed update-core release source, accepts stable SemVer only, exposes both bilingual summaries and uses the actual `<installRoot>/updater/package.json` version for `min_updater_version`; an application release's bundled updater copy is not evidence of the active updater. The production publisher key remains `UNCONFIGURED`, so configured production checks fail closed without a network request.
- Prepare verifies the selected manifest/artifact digests against the server-owned checked candidate, preflights all affected volumes, streams a bounded redirect-checked download, enforces declared and observed sizes plus SHA-256, and uses Task 4 archive policy and Task 5 volume planning. It creates one random private staging tree on the install volume, binds the exact version/platform/arch/archive/payload bytes/path/expiry into a frozen receipt, and atomically removes that receipt from the in-memory store on first consume. Failure removes only that invocation's staging tree.
- Install verifies the bearer admin's password and, when enabled, a TOTP step through `AuthService.verifyUpdateConfirmation()`. The facade shares the existing account lockout, trusted `req.ip` throttle and atomic TOTP-step consumption without issuing a JWT, refresh session, login challenge or recovery fallback. The prepared receipt is consumed exactly once inside the request lease; a journaled `PREPARED` attempt returns `202`, and the coordinator waits for both response `finish` and that request's maintenance lease release before closing admission.
- Response close preserves `PREPARED` and does not continue in the background. A later fresh reauthentication can supersede only the exact abandoned attempt known to that coordinator, under its retained OS guard and owner lock. Restarted/live/unknown owners, including PID reuse, require manual recovery until Task 9; PID difference, heartbeat expiry and port state never prove death. Docker, unmanaged, unsupported-platform and invalid managed/updater layouts fail on the server before download, attempt creation or executor start.
- `UpdateInstallExecutor` contract **version 2** supplies the exact attempt/receipt and retained owner lock, journal and recovery OS guard. The executor must retain authority through Nest close and the final `HANDOFF_READY` append; the child can take over only after old-process exit and fenced recovery. The default `RefusingUpdateInstallExecutor` reports unavailable and leaves the attempt `PREPARED`; it does not fake install completion. Journal writes cover confirmation/maintenance/failure state, while rollback/success constants are reserved for the recovered updater version and post-handoff journal events owned by Task 9.
- `apps/server/package.json` now declares `@filestation/update-core` as a direct production dependency; `npm ls @filestation/update-core --workspace=@filestation/server --omit=dev` resolves the direct workspace edge. A local `npm install --package-lock-only --ignore-scripts --offline` refresh printed `found 0 vulnerabilities`; this is recorded only as offline install output and is **not** a fresh full/production registry audit or a release security claim. Task 11 owns the fresh complete audit.
- Verification: server unit **45 suites / 273 passed / 20 todo**; full server E2E **13 suites / 99 passed**; Web no-cache **17 files / 186 passed**; root typecheck/build and `git diff --check` passed. Tests used synthetic signed manifests, ephemeral Ed25519 keys/archive bytes and isolated managed-install roots. Real GitHub fetch/signing, Linux x64/Node 20.17 hosted execution, Task 9 spawner/capability transport, physical power-loss recovery and manual upgrade/rollback remain pending. Product version remains **0.2.0**.

- Task 8 fix-round 1 addresses review R1/R2/R3: the Task 5 recovery OS guard now spans journal open/read/abort/begin, the accepted PREPARED lifetime and handoff; `UpdateLock.acquire` publishes the durable owner and fence. Same-coordinator mutations are serialized, and other coordinators/processes cannot mutate under that ownership. All public checks that would fetch obey the attempt cooldown regardless of `force`, including failed refresh of an expired successful cache.
- **R4/controller ledger deferred:** expiry prevents installation but there is no automatic staging expiry sweep. Unconsumed staging is reclaimed on attempted expired consumption, explicit discard or module destruction; consumed abandoned/refused PREPARED staging has no automatic reclamation. A future bounded cleanup must preserve active executor assets. This round does not claim automatic expiry cleanup or Task 9 completion. Independent clean review is required before Task 9 starts.
- Fix-round 1 verification (each command exit checked independently): server unit **45 suites / 280 passed / 20 todo**, full E2E **14 suites / 101 passed**, Web no-cache **17 files / 186 passed**, root typecheck/build and diff-check passed. The strengthened real-child fixture then passed **1 suite / 2 tests** with actual Nest `app.close()`, post-close `HANDOFF_READY`, OS-guard contention and natural process-exit release. One intermediate test wrongly expected full journal history in `inspect().records` (`[1,2,3,4]` versus `[4]`); final assertions check the entire raw sequence plus strict inspection, old ABORTED completion and increasing fences. Exact failures and commands are preserved in the Task 8 report. Linux/minimum-Node/hosted/manual/power-loss execution and fresh Task 11 registry audits remain pending.

## Task 9: External updater orchestration, capability, commit and rollback (2026-10-28)

- Added a single internal protocol owner at `GET /api/v1/internal/update/health` and `POST /api/v1/internal/update/promote-ready`. Claims bind attempt, fence, purpose, method, startup stage and expiry; validation uses constant-time HMAC comparison. Readiness payloads use canonical data and deterministic receipts. Loopback, an administrator JWT or a refresh cookie cannot replace the capability.
- The capability key travels only through an inherited anonymous pipe. The server reads and verifies it before importing business modules; `RefusingTrustedStartupAccess` remains the normal/default boundary and an absent or malformed inherited frame fails startup. Production handoff consumes the exact Task 8 executor-v2 lock, journal and recovery OS guard, records the prepared payload and identity hash, keeps the guard through post-close `HANDOFF_READY`, then exits.
- `filestation-updater continue --attempt <id>` waits for a verified old boot/PID-creation/heartbeat/port state, takes the matching recovery ownership and advances the fence before writing `OLD_STOPPED`. Only the updater writes that state and later states. It installs the staged release, switches `current`, runs an isolated validation process and gated service, verifies the promote receipt/schema, and flushes `READY_TO_COMMIT` then `COMMITTED`. A later independent normal-process health/version check is journaled before retention.
- Pre-commit failure paths preserve the verified snapshot and restore `.db`, `-wal`, `-shm` and `-journal` as one journaled diagnostic set, fsync a separate restore copy and atomically publish it. `COMMITTED` is never rolled back and only starts the new release. Retention is gated on a durable post-commit restart record and conservatively preserves current/previous releases and bootstrap snapshots. `cleanup --bootstrap-backup <exact-id>` removes only that backup's `env` and `legacy-source` trees.
- Delayed audit reconciliation writes deterministic `(attempt,event)` rows under a database unique index only after a terminal journal state, so maintenance writes no audit and retries remain idempotent. CI now declares an explicit Windows/Linux Node 20 updater matrix. Nginx rejects the exact internal protocol routes for both root and `/fs/` deployment, including case and trailing-slash variants.
- Initial verification used the local results listed above. The following fix-round record supersedes the initial operator-recovery and diagnostic-retention limitations. Product version remains **0.2.0**; publisher key remains `UNCONFIGURED`.

### Task 9 fix round 1/5 — T9-R01 through T9-R09

- Child termination retains live ownership until identity-bound exit is proved after graceful/forced waits. A private process ledger is flushed before releasing each inherited startup pipe, allowing recovery to stop all recorded children before any DB detach, replacement or snapshot restore. Old application handoff still retains the exact Task 8 handles and never writes `OLD_STOPPED`.
- Initial and pending states now reach production recovery. A local operator must supply exact attempt/fence and pass private Windows ACL/owner or POSIX owner/mode verification before obtaining recovery ownership; the authority cannot be replaced by a boolean, JWT or loopback request. Reboot recovery verifies the protected authority and prior boot/process state. Pending forward operations retain their evidence and are resolved before rollback. Repeated heartbeat checksums now exclude the previous checksum.
- Rollback deliberately selects the original release with a journaled reverse switch, completes its terminal record and launches the old version through the stable launcher. Restore retries recognize a published DB by the verified snapshot hash and detached sidecar manifest, including after owner/fence replacement. `COMMITTED` recovery completes pending commit/restart work and never restores the old database.
- Post-commit verification and retention retain both owner authority and the recovery OS guard. The stable launcher creates a fresh independent process group, checks running version/database health and returns an inherited IPC proof bound to nonce, attempt/fence, PID/creation identity, boot and release; port ownership must match. Generic HTTP 200/legacy unbound verification records cannot enable retention. The normal app reconciles the delayed verification audit after its completion becomes durable.
- Retention scans the validated complete attempt history and backup/diagnostic metadata before pruning releases. Current/previous and referenced releases, all active/unique/latest snapshots and bootstrap recovery assets remain protected. Latest failed diagnostics require exact-ID administrator acknowledgment; at most two other diagnostic sets are retained. Service-only runtime settings, including production JWT/mode/port and supported Web/CORS/deployment settings, cross both handoff boundaries only in the bounded inherited pipe.
- Verification: updater excluding production recovery **15 suites / 187 passed / 2 platform skips**; affected lock/capability/orchestration/rollback/retention/operator checks **6 suites / 68 passed**, followed by the final retention history regression **6/6**. The production matrix first returned **22 passed / 3 failed** in 705.8s; after fixing heartbeat encoding and pending terminal completion, the three failed cases plus COMMITTED pending cases passed **5/5**, and gated-health rollback passed **1/1**. Together these runs cover all **27 distinct current production-recovery cases**, without claiming a new all-green full-matrix run. Fixtures use real updater/CLI/OS guard/journal/link/process/IPC paths with synthetic business listeners and temporary DB byte fixtures; they are not a real installed-service or physical-power-loss drill. Worker waits are bounded at 60s, with a further 10s forced-exit bound.
- Repository checks: server unit **51 suites / 294 passed / 20 todo**; server E2E **16 suites / 115 passed**; Web no-cache **17 files / 186 passed**; final handoff/startup checks **6/6**; root typecheck/build and diff-check passed. The final localized retention change additionally passed updater build/typecheck. Existing ts-jest transform warnings and expected lifecycle/MCP/Web error logs remain; lint is unavailable and root npm test is not a complete gate because shared has no test script.
- No real GitHub/API/signing calls, user installation/data/env mutation, user-process stop, agents, push/tag/release or version/key changes. Hosted Linux/Windows/Node 20.17, real Nginx/FRP, physical power loss and manual upgrade/rollback acceptance remain pending. See the appended Task 9 report for per-ID evidence and the initial failed outputs; Task 5/6 reports remain unstaged.

### Task 9 fix round 2/5 — T9-F1-01 through T9-F1-03

- Scoped to the three Important findings from the fix-round-1 review, which left original R03/R06 open. The seven addressed original findings were not reimplemented. Normal inherited continuation now waits for matching `HANDOFF_READY` and proved old-process exit through preceding phases; only explicit operator recovery dispatches those phases into rollback. A transient partial append is retried read-only within the handoff deadline.
- Recovery acquires and retains the native OS guard before directory protection or repair-capable journal open. Both normal takeover and operator recovery consume the exact journal returned by that retained recovery handle. A rejected contender performs no root protect/write/repair and cannot alter the live writer's journal bytes.
- Retiring `update.processes.json` no longer loses terminal-child authority: under retained ownership, recovery can use the validated journal's matching terminal intent/completion, release/version, health/nonce and boot/PID-creation identity. It proves that exact child exited before starting a fresh intended version and requiring the existing signed IPC/port/version proof. It does not adopt an unrelated listener or use a public HTTP 200 as proof.
- Fresh focused evidence: unit RED **4 failed**, then GREEN **4/4**; full affected lock/orchestrator/recovery-guard **3 suites / 49 passed**. Production RED **4 failed** (early pipe, held-guard contender, ledger-retirement crash for commit and rollback), then GREEN **8/8** across delayed handoff, contender and six commit/rollback retirement/owner-release/recovery-release windows, **301.563s**. A final focused run including partial-tail waiting, existing validation-startup failure and unrelated HTTP-200 refusal passed **3/3**, **91.247s**; the final bounded old-process exit fixture passed **1/1**, **31.259s**. These are **10 distinct production cases across focused runs**, not a full 35-case matrix rerun; unselected cases were filtered out, not platform skips.
- Updater build, updater/server typechecks and working/staged diff checks passed. As requested for this scoped round, unchanged server full suites, Web and the broad updater/production matrix were not rerun; prior-round results above remain historical. Actual native Windows guard/junction/process/IPC paths used temporary fixtures with synthetic business listeners/DB bytes; hosted Linux/Windows/Node 20.17, actual installation/physical-power-loss/Nginx/FRP acceptance remain pending. Version **0.2.0**, key `UNCONFIGURED`, external-call and no-push/tag/release boundaries remain unchanged. No subagents; source edits used apply_patch; Task 5/6 reports remain unstaged. Independent scoped re-review is required to confirm closure of original R03/R06 and the three fix-round findings.


## 设计决策摘要

### 技术栈
- **后端**: NestJS 10 (Node.js/TypeScript)
- **前端**: React 18 + Tailwind CSS（shadcn/ui 风格组件，未引入 shadcn 依赖）
- **数据库**: SQLite (TypeORM, WAL 模式, busy_timeout=5000)
- **构建**: Vite 6 + npm workspaces

### 核心架构决策

1. **文件公开方式**: 统一走 `shares` 表，文件始终私有
2. **上传协议**: HTTP 分块上传（非 WebSocket 传文件主体）
3. **上传完成**: 三阶段分离（抢占 → 处理 → 完成）+ 租约心跳 + 崩溃恢复
4. **下载计数**: 先抢占 `download_sessions`，再扣减分享额度
5. **直链规则**: `type=direct` 必须 `protection=none`（Phase 3 实现）
6. **初始化安全**: 一次性 Token（哈希存储 + timingSafeEqual + 10 分钟过期）；Nginx `allow/deny` 为可选加强层
7. **临时码**: 130 bit 熵（26 字符 Crockford Base32），Argon2id 哈希（Phase 4 实现）
8. **Nginx 可选**: 单进程模式后端自托管前端静态文件（ADR-0004）

### 数据库关键设计

- 时间字段：Unix 毫秒 (INTEGER)，UTC
- 限速单位：bytes_per_second (INTEGER)
- 分块存储：独立 `.part` 文件，完成时合并 + fsync + 原子 rename
- 文件夹删除：MVP 仅允许删除空文件夹
- 存储路径：环境变量控制，非热更新
- 21 张表 + 初始迁移 `1700000000000-initial-schema.ts`

## 开发里程碑

### Phase 1: MVP（已完成，2026-09-01 验证通过）

- [x] 项目脚手架（NestJS + React + SQLite）
- [x] 安全初始化（一次性 Token，header 传递；Nginx allow/deny 可选）
- [x] 账号密码登录 + JWT + Refresh Token（HttpOnly Cookie）
- [x] 登录锁定（账号维度固定锁定 + IP 维度独立限速 + 计时扁平化）
- [x] 文件上传（分块 + upload_token + 三阶段完成 + 租约恢复）
- [x] 文件下载（Range + download_session + 416 处理）
- [x] 文件夹 CRUD（仅空文件夹删除）
- [x] 文件有效期 + 自动过期（生命周期 Cron + 启动全量扫描）
- [x] 分享链接（page 类型，统一 access 流程，下载票据四层重校验）
- [x] 基础设置页（默认有效期/分块大小/清理宽限/登录锁定参数）
- [x] Nginx 可选化（单进程静态托管模式，ADR-0004）

### Phase 2: 可靠性（实现/自动化完成，发布验收待完成）

- [x] TOTP 认证（AES-256-GCM 密文、管理员 setup/confirm/disable、active TOTP 总触发单次 login_challenge 两步登录；`totp_required` 只约束启用前置与禁止 disable，不切换登录挑战策略）
- [x] API Token 管理、exchange 短期 JWT 与 scopes（默认拒绝，scope 以数据库为准）
- [x] 恢复码后端（Argon2id、24 小时、一次性消费、账户/IP 防线、带租约的持久化逐请求 IP reservation、单事务消费+旧 session 撤销+新 session 插入；Swagger/OpenAPI 文档；第三轮修复由 GPT-5.6 Sol 最终批准，无 Critical/P1/P2）
- [x] 恢复码前端（设置页以密码和启用时的 TOTP 生成、一次性展示、复制/下载；登录页用户名+恢复码应急登录）
- [x] 断点续传 UI（本地续传记录校验、服务端状态探测与重试、重新选择原文件续传、确认放弃；存储不可用时不阻断当前上传）
- [x] LAN HTTP Web 上传 SHA-256 兼容（优先 WebCrypto，SubtleCrypto 缺失或拒绝时回退至 `@noble/hashes@1.8.0`；保持 `X-Part-Checksum` SHA-256 契约，并提供专用计算失败提示）
- [x] 审计日志（管理员查询、90 天保留、关键操作埋点）
- [x] 内嵌 MCP 服务（默认关闭、Streamable HTTP、11 个工具、API Token scope 校验与按 handler callsite 的审计埋点；不是每次尝试的完整账本）
- [x] Web API Token 管理、MCP 设置与审计日志分页/操作过滤页面
- [x] 前端全局导航与移动端适配（文件夹抽屉、文件卡片、触屏操作、分享/设置页布局）
- [x] 并发/压力测试（下载额度、同 session complete 幂等、冲突分块竞争、不同 session 并发上传/完成）

#### 相关实现边界（as-built）

- **TOTP 策略：** 单管理员只要已有 active TOTP，密码登录就总是要求 TOTP challenge；`totp_required` 开启前必须已启用 TOTP，开启后禁止移除 authenticator，需先关闭策略。此设置不决定当前登录是否弹出二次验证。
- **API Token 双路径：** REST exchange 签发 1 小时 `api_token` JWT；JWT Guard 每次请求回查 Token 行、scope、撤销与到期，所以吊销后下一个请求失败。MCP 每次请求直接验证原始 API Token，不先 exchange。两者都不能追溯取消已鉴权的在途请求。
- **MCP 审计边界：** `mcp.tool_called` 只在代码中的各 handler audit callsite 落记录，并非 attempt 计数。协议/schema/auth/scope 前置拒绝、16 MiB MCP body 超限、MCP 超文件上限、Base64 格式/解码字节上限都可能在对应审计前拒绝。`server_info`/列表类工具先审计再读取服务，mutation 多数在服务成功后审计；该 action 不能统一表示成功或失败。
- **LAN HTTP 上传：** 非安全 LAN HTTP origin 可能没有可用的 `crypto.subtle.digest`。`FileUpload` 现在通过共享 `uploadChunks` helper 在 native digest 不可用或拒绝时使用 `@noble/hashes` 计算相同的 SHA-256 hex；服务器端分块 checksum 校验和请求 header 未改变。继续续传会提示用户再次选择最初的同一文件，现有文件名与大小检查、隐藏 picker 可访问性、单飞和中止语义保持不变。

#### 发布验收状态

- **实现 + 自动化验证：** Phase 2 功能已实现；Task 13 独立复审 APPROVED。Task 15 focused FileUpload/SHA-256 测试 2 files / 32 passed，完整 Web Vitest 16 files / 137 passed，root typecheck/build 与 `git diff --check` 均退出 0。Lint 未改且仓库仍缺 ESLint，可用性沿用已知限制。
- **用户验收：** 用户实际 MCP 客户端已通过 `server_info`、上传、列表、分享、浏览器下载/读回、审计查询及 Token 吊销；直接 MCP `download_file` 工具仍不存在。375px 真实浏览器/设备、TOTP 启用/登录/禁用与恢复码流程、刷新页面后的续传仍需用户验收。当前 Codex 内置浏览器访问 localhost 为 `ERR_BLOCKED_BY_CLIENT`，未重试，像素 QA 仍待办。
- **依赖安全门：** 2026-10-28 fresh registry audit 显示 full **4 Critical / 7 High / 25 Moderate / 9 Low**、production **1 Critical / 5 High / 19 Moderate**，两条命令均 exit 1。该 snapshot 不是风险接受，也不代表发布通过；Critical/High 处置或单独风险接受前 tag/sign/publish 必须保持 blocked。

### Phase 3: 多入口传输

- [ ] 入口管理（public_base_url）
- [ ] 客户端探测与选路
- [ ] Nginx 配置生成（含 CORS）
- [ ] 跨入口授权与切换
- [ ] 入口限速
- [ ] 直链分享（302 + Token）

### Phase 4: 增强功能

- [ ] WebAuthn
- [ ] P2P 传输
- [ ] 临时码（完整功能 + 配额预留）
- [ ] 文件夹分享
- [ ] 统计面板

## 关键约束

### 安全约束

- 用户上传的 HTML/SVG/JS 强制 `attachment`
- 允许 inline 的 MIME 白名单：图片/视频/音频/PDF
- 必须设置 `X-Content-Type-Options: nosniff` 和 `Content-Security-Policy: sandbox`
- 禁止 `Access-Control-Allow-Origin: *`
- 禁止在 URL 查询参数中传递密码或长期 Token

### SQLite 约束

- 禁用 `SELECT ... FOR UPDATE`（SQLite 不支持）
- 写事务中禁止文件 I/O 或网络请求
- 使用独立 sqlite3 连接执行 `BEGIN IMMEDIATE`；进程内事务入口串行排队，避免竞争连接的 busy wait 占满 libuv 工作线程并阻塞持锁事务
- 并发抢占使用条件 UPDATE

### 部署约束（2026-09-01 更新）

- **默认单进程模式**：`npm start` 监听 `0.0.0.0`，后端自托管前端，Nginx 非必需（ADR-0004）
- **Nginx 反代模式**：`npm run start:bynginx` 只监听 `127.0.0.1`
- 公网（FRP）部署建议 Nginx 模式：初始化端点可获得 Nginx 层本机限制；无 Nginx 时仅由一次性 Token 保护
- 生产环境必须设置 `JWT_SECRET`
- Nginx 模式下 Nginx 必须覆盖 `X-Entry-Id` Header（Phase 3 多入口）
- 应用未启用 Express `trust proxy`：经 Nginx 请求的审计 `req.ip` 是应用看到的直接 peer，通常为 Nginx 地址，不是原始客户端 IP；Nginx 上游的 `X-Forwarded-For` 不会自动变成可信 `req.ip`。
- MCP `share_url_absolute` 使用请求 scheme/`Host` 构建便利展示值；即使经过 Nginx 设置 `$host`，也不作为可信公开 origin。相对 `share_url` 才是规范值；Phase 3 入口能力计划从配置/校验后的 `public_base_url` 派生对外链接。

### 上传部署不变量（2026-09-26 更新）

- 孤儿扫描依赖最终存储名和 owner token 均为 UUIDv4，并识别 `<stored UUID>.verify-<owner UUID>.tmp` 与旧版 `<stored UUID>.tmp`。不得擅改 staging 命名、UUID 格式或清理其他 owner 的临时文件。
- **混合版本并写不受支持。** 新旧版本不能同时操作同一 SQLite 数据库和 storage；升级时需先 drain/stop 全部旧进程，再启动新版本。DB lease 是 owner claim/fence，不是跨进程文件系统 CAS；旧版使用共享临时文件命名。

### 自动化验证边界

- **Task 2 release foundation（2026-10-27，仅本地自动化）：** 根包与 server/web/shared workspace 已统一为 `0.2.0`；新增 `release-notes/v0.2.0.json`、CHANGELOG、更新类型和固定公钥 sentinel。`release-tools.test.mjs` 先观察到模块缺失 RED，后覆盖版本/tag/workspace、分类省略与双语 item ID、patch breaking fail-closed、初始/prior tag migration、非线性/不可达 tag、RFC 8785、Ed25519 篡改/长度/密钥绑定、artifact URL/size/hash、确定性 ZIP/tar.gz、PR metadata 草稿、relative path/目录边界过滤、native smoke 输出脱敏和 workflow 隔离，现为 31/31 passed。生产 Windows x64 在 `SOURCE_DATE_EPOCH=1704067200` 下由 `npm ci --omit=dev` 本地缓存闭包打包，archive 50,770,078 bytes、unpacked 177,055,021 bytes、SHA-256 `9722bad0b5d5fa5d17721fc1dd240fe78aa218e1983f1f567da7e840f5ecc48f`。解压到全新临时绝对路径后，`sqlite3@6.0.1`、`bcrypt@6.0.0`、无账户初始化 DB 与 `/api/v1/settings/public` smoke 通过。该结果不等同于 GitHub hosted Windows/Linux、真实 candidate run 或人工验收。
- **Task 2 签名与发布边界：** `release-platform.yml` 只执行 workflow-call 构建、smoke 与 SHA-256 输出；`release-candidate.yml` 仅生成无签名 candidate/provenance，不接触签名 secret 或 Release；`release.yml` 只在 `v*` tag 上运行全套门禁，从 evidence 的精确 source commit 复用平台构建，并只允许 candidate→tag 改变 release evidence 与 CURRENT-STATE。`release-signing` protected environment 是唯一读取 base64 PKCS#8 secret 的任务，签名前同时验证私钥与仓库固定 SPKI 公钥绑定。当前 fixed public-key module 明确为 `UNCONFIGURED`，没有 publisher key、fixture production key 或远程/runtime trust root；在 reviewed SPKI 公钥 provision 前 signing 必须失败。部署前置条件记录于 [UPDATING.md](UPDATING.md)。
- **Task 1 release CI gate（2026-10-27）：** `scripts/ci/verify-release-gate.test.mjs` 先观察到模块缺失 RED，初版 14/14 passed；首轮复审补齐两版本的缺失/null/错误 candidate 与 failed 状态测试，现为 47/47 passed，且 CI 显式执行该 Node suite；覆盖 candidate source/run/platform digest、375px/TOTP-恢复码/刷新续传、`v0.2.5` Linux/Windows 更新项、未知版本/schema/字段 fail closed，以及仅按结构化状态判断、不扫描自由文本。PR/master workflow 监听 `master`，使用完整 fetch depth，先构建 shared，再按 server unit、server E2E、Web no-cache、typecheck、build、diff-check 顺序运行。`v0.2.0` 结构化文件中的 candidate 和人工项保持 pending，未将其转为自动化通过或 stable release。
- security-gate round 显式运行 server unit：25 suites / 172 passed / 20 todo；完整 server E2E：10 suites / 85 passed；Web `npx vitest run --no-cache`：15 files / 131 passed；并发/恢复/文件夹聚焦回归 3 轮各 3 suites / 18 passed；root `npm run typecheck`、`npm run build`、`git diff --check` 通过。
- 根 `CI=true npm test` 已实际运行：server 25 suites / 172 passed / 20 todo、Web 15 files / 131 passed，随后因 `packages/shared/package.json` 没有 `test` script 以 exit 1 结束；显式 shared workspace 同样返回 `Missing script: "test"`。不能把根聚合报告成全绿；server/Web 显式 no-cache 命令均独立 exit 0。
- Lint 复核：server 与 Web 的 `npm run lint` 都因找不到 `eslint` 可执行文件退出 1；shared 没有 `lint` script。Lint 状态是不可用，不是通过。

### 依赖审计快照与处置（2026-09-26）

基于 baseline `df26fc5` 与修复后 `package-lock.json`，此前通过 registry 分别执行 `npm audit --json` 和 `npm audit --omit=dev --json`。本次续作尝试再次刷新时默认环境返回 registry 连接 `EACCES`，请求提升网络权限也被拒绝，因此下表是最近一次成功审计快照而非本次续作的新结果；期间未再修改依赖。`npm audit` 命令仍因 Moderate/Low advisories exit 1；不要将其表述为 audit 全绿。

| 范围 | 修复前 | 最近成功快照 Critical / High / Moderate / Low | findings | direct / transitive |
|------|-------:|------------------------------------------------:|---------:|--------------------:|
| 全依赖 | 46（2 / 19 / 19 / 6） | 0 / 0 / 23 / 2 | 25 | 15 / 10 |
| `--omit=dev` 生产闭包 | 28（1 / 13 / 11 / 3） | 0 / 0 / 16 / 1 | 17 | 12 / 5 |

以下内容是 **2026-09-26 的历史 audit 快照**，仅用于解释当时完成的依赖修复；它已被本页顶部 2026-10-28 fresh audit 取代。历史快照当时将 Critical/High 清零，但仍保留 Moderate/Low；所有包级 direct/transitive、runtime/dev、advisory 与 `fixAvailable` 明细见 [security-gate report](../.superpowers/sdd/security-gate-report.md)。

- **原生产 Critical `tar` 链已移除：** `sqlite3@6.0.1` 替换 sqlite3 5/node-gyp8 安装链，`bcrypt@6.0.0` 移除旧 `@mapbox/node-pre-gyp` 链；未修改应用上传路径。旧 bcrypt hash 与新登录验证、SQLite/原生安装回归均通过。
- **原 Vitest Critical 已修复：** Web 升级至 `vitest@4.1.11` + `vite@6.4.3`，符合当前 Node20.17 最低版本；4.1.11 同时覆盖影响 Vitest4.0–4.1.10 的后续 advisory。Vitest4 将一处通用 mock 返回类型收窄为明确登录回调签名，类型检查修正仅在测试文件。
- **原生产 High 已清零：** `@nestjs/platform-express@10.4.22 → multer@2.3.0` 精确 override（非 Nest 官方组合；upload/MCP/full E2E 与 typecheck 通过）；`@nestjs/serve-static@4.0.2 → path-to-regexp@1.9.0`，并显式保持 Express4 的 `path-to-regexp@0.1.13`，避免错误复用。静态 asset、SPA fallback、API/exclude E2E 通过，`npm ls --all` clean。
- **Dev High 已清零而保留 Nest10：** `@nestjs/cli@10.4.9 → glob@11.1.0` 与 `external-editor@3.1.0 → tmp@0.2.7` 均为精确 parent override；CLI build、clean dependency tree 通过。`tmp@0.2.6` 会引入新的 GHSA-7c78-jf6q-g5cm High，最终选用 npm advisory 首个修复版本 0.2.7。官方 `@nestjs/cli@12.0.7` 实验在当前 Node22.14 下因 Nest CLI/Angular DevKit `ERR_REQUIRE_CYCLE_MODULE` 导致 `nest build` 失败，已完整回滚，未升级任何 Nest runtime 包。
- 根 `engines`、README、AGENTS 已同步为 Node `>=20.17.0`（sqlite3 6 的要求）；TypeORM `0.3.31` peerOptional 明确支持 sqlite3 `^5.0.3 || ^6.0.0`。
- **仍未运行 `npm audit fix --force`。** 剩余生产 moderate 主要涉及 Nest10 依赖族、`file-type@20.5.0`、`qs`、React Router6 与 `uuid@9`；主要官方升级建议分别要求 Nest12、file-type21、React Router7、uuid14。开发 Moderate/Low 包含 `ajv`/webpack/Angular Devkit，官方 CLI 修复建议 Nest CLI12；应另行制定 major/toolchain 兼容计划。Production Low `body-parser` 也随 Nest platform-express12 的 audit 修复建议出现。保持当前兼容性并在后续计划处置，不为数字强行跨 major。
- 在本机默认 npm `10.9.2` / Node `v22.14.0` 下，把 root 与三个 workspace manifest、lockfile 复制到独立 Temp 副本，`npm ci --ignore-scripts --no-audit` 安装 1077 packages 且退出 0，`npm ls --all` exit 0；副本随后删除。
- **最终独立安全复审：APPROVED（无 Critical/P1/P2），审阅范围 `df26fc5..7a5ba50`。** Reviewer 实际复跑 server unit 25/172（20 todo）、full E2E 10/85、Web no-cache 15/131、root typecheck/build、ServeStatic focused E2E 2/2、`git diff --check`，并检查 `npm ls --all`、SQLite native binding load/version、bcrypt6 hash round-trip 与预期依赖子树。批准仅代表此安全修复轮；不代表 `npm audit` 全绿或 Phase 2 发布验收完成。
- 剩余风险/边界：registry audit 刷新因 `EACCES` 未成功，数字沿用最近一次成功快照；隔离 `npm ci --ignore-scripts` 跳过 lifecycle scripts，只证明 lock/tree 可复现，不单独证明 clean-room 原生安装；当前 host 的 native binding load 与运行测试另有验证。精确 parent override 在 parent 升级时需重新审查，尤其非官方 Nest10/Multer2 组合。Moderate/Low advisories 与真实 MCP 客户端、375px、TOTP/恢复码、刷新续传用户验收仍 pending。

## 文档引用

- **设计文档**: [docs/superpowers/specs/2026-07-28-filestation-design.md](superpowers/specs/2026-07-28-filestation-design.md)
- **Phase 1 实施计划**: [docs/superpowers/plans/2026-07-28-phase1-mvp-v1.7.md](superpowers/plans/2026-07-28-phase1-mvp-v1.7.md)（历史实现计划）
- **Agent 手册**: [AGENTS.md](../AGENTS.md)
- **架构决策**: [docs/adr/](adr/)
- **MCP 决策**: [ADR-0005](adr/0005-mcp-embedded-with-api-token.md)

## 待办事项

### Phase 2 后续

- 发布门：完整依赖图的 Critical/High 已清零并获原安全代理批准；固定 publisher SPKI 与 protected `release-signing` 环境已配置，实际私钥/公钥配对仍需受保护签名任务校验。仍需成功的精确源提交双平台 candidate、同制品 bootstrap/update/pre-COMMITTED rollback 和人工验收，记录 source commit/run ID/双平台 digest 后更新 `release-evidence/v0.2.5.json`。本轮隔离 Docker/Nginx API 检查不等于同制品正式验收，浏览器更新状态契约缺陷正在修复；hosted Windows 测试预算修正已补齐双 worker 外层预算（HB-I01 CLOSED），原 Sol xhigh 对三个冻结测试文件 **APPROVED / PASS**。首轮 4 passed / 3 failed，第二轮 4 selected passed / 3 filtered；七个不同场景具有跨轮通过证据，并非一次完整 7/7。新生产共享冲突修复的完整七场景已独立通过，原 Sol xhigh 最终审阅 **APPROVED / PASS**；新 hosted run 仍待执行。375px、TOTP/恢复码、刷新续传等人工项仍 pending，stable tag/sign/publish 继续禁止。
- 用户手动验收：375px 小屏/设备；TOTP 与恢复码流程；刷新页面后的上传续传。真实 MCP 客户端上述用例已通过；直接 MCP `download_file` 工具尚未实现。

### 待设计（Phase 3+）

- WebAuthn RP ID 配置策略
- P2P 传输协议细节
- 统计面板数据聚合策略
- 多入口部署下的 CORS 白名单生成

## 风险与缓解

| 风险 | 影响 | 缓解措施 |
|------|------|---------|
| SQLite 并发性能 | 多用户上传下载时锁定 | WAL 模式 + 短事务 + busy_timeout；需要即时事务的进程内调用串行进入 |
| 大文件上传内存 | 分块合并时内存溢出 | 流式合并 + 临时文件 + fsync |
| FRP 配置复杂性 | 用户配置困难 | 提供 Nginx 配置生成器（Phase 3） |
| 无 Nginx 公网暴露 | 初始化端点少一层本机限制 | 一次性 Token 哈希存储 + 短有效期；文档建议公网用 Nginx 模式 |
| 实际签名密钥配对未验证 | Secret 与固定公钥不匹配时签名失败 | 公钥及受保护环境已配置；只在满足正式发布证据和人工审批后由签名任务验证配对，不读取或复制私钥 |

## 变更日志

- **2026-07-28**: 项目初始化，设计文档 v2.2 完成，AGENTS.md 建立
- **2026-07-30**: Phase 1 实施计划经两轮外部评审迭代至 v1.7；MVP 实现完成
- **2026-07-31**: 浏览器端到端验证通过（初始化→登录→上传→分享→下载→文件夹全流程）；修复验证发现的 5 个 bug
- **2026-09-01**: Nginx 可选化（ADR-0004）：默认单进程模式托管前端，`start:bynginx` 保留反代模式；代码推送至 GitHub
- **2026-09-24**: Phase 2 API Token 管理、exchange 与 scope 授权落地；API token JWT 每次请求检查吊销状态，scope 从数据库读取
- **2026-09-25**: Phase 2 审计日志落地；关键认证/文件/分享/设置操作埋点，管理员分页查询，IP 匿名化与 90 天清理
- **2026-09-25**: Phase 2 内嵌 MCP 服务落地；默认关闭的无状态 Streamable HTTP 入口、11 个工具、逐工具 scope 与审计，上传总大小及分块上限
- **2026-09-25**: Phase 2 Web 设置页增加 API Token 签发/吊销与 MCP 配置，新增受保护的审计日志分页、过滤页面
- **2026-09-25**: Phase 2 TOTP 后端落地；AES-256-GCM 密文存储、管理员启停、active TOTP 总触发单次登录挑战；`totp_required` 要求启用前置且阻止策略开启时禁用，并提供派生状态
- **2026-09-25**: Task 8 并发复修；即时事务连接独立于 TypeORM，并在进程内排队，避免 SQLite busy wait 导致的线程池饥饿
- **2026-09-25**: Task 9 TOTP 前端落地；登录两步验证、设置页启停、`totp_required` 策略开关与异步响应竞态保护
- **2026-09-25**: Phase 2 Task 10 恢复码后端落地；Argon2id 单次码、原子替换/消费、账户锁定、IP 限速与全会话吊销；复审待安排
- **2026-09-25**: Task 10 复审修复；原子预留恢复 IP 因子 admission，恢复码/会话替换同事务提交，覆盖不同有效码跨独立 SQLite 队列并发及 refresh 轮换；新增恢复端点 OpenAPI 契约与 `/api/docs` 文档
- **2026-09-26**: Task 10 第二轮复审修复；将恢复因子 IP admission 改为有 TTL 的逐请求持久 reservation，成功仅结算自身并保留其他在途请求，过期/异常释放有持久失败语义；全量验证通过，等待独立复审
- **2026-09-26**: Task 10 第三轮复审修复；IP 冷却到期后在新 admission 前重置历史失败计数，但仍将未过期 reservation 计入并发上限；TTL 结算先归一过期窗口再结算本批失败，达到阈值时正确重新锁定
- **2026-09-26**: Task 10 第三轮修复获独立复审 APPROVED（提交 `3c9d7a1`）；记录非阻断性能观察：恢复 IP reservation 的 `system_meta` GLOB 扫描为 O(N)，后续可按实际负载评估专表/索引
- **2026-09-26**: Phase 2 Task 11 恢复码前端实现；新增设置页一次性生成/展示/复制/下载与统一错误提示的登录恢复模式；Web 12 files / 86 passed、Recovery E2E 12 passed、typecheck/build 通过。IAB localhost 阻塞未重试，桌面/移动像素验收待有可用浏览器环境补做；独立复审待安排
- **2026-09-26**: Phase 2 Task 11 首轮复审修复；生成请求 pending 时保持单飞并阻止取消/再次提交，添加 beforeunload 防误离开提示；认证 pending 时锁定登录模式切换，避免 HttpOnly refresh cookie 已设置但前端丢弃 token 响应；TOTP 启停成功后父页立即同步派生状态并保留 totp_required 草稿。Web 12 files / 91 passed、Recovery 与 TOTP E2E 各 12 passed、typecheck/build 通过；当时记录的 SPA 页面卸载风险已由下一条的应用级 Provider 消除，断网、整页关闭/卸载或进程终止时仍有协议级结果送达风险
- **2026-09-26**: Phase 2 Task 11 第二轮复审修复最终获独立审阅 APPROVED（无 Critical/P1/P2；实现提交 `d0e0f4f`）；RecoveryGenerationProvider 放在 App/BrowserRouter 之间，生成锁、一次性结果与错误跨 React Router 页面卸载保留，至用户明确确认已保存后才从内存清除。Web 12 files / 92 passed、Recovery 与 TOTP E2E 各 12 passed、typecheck/build 通过，lint 不可用；整个 App/页面关闭、崩溃或网络中断时仍有接口协议级结果送达风险，为非阻断项；像素视觉 QA 待可用浏览器环境补做
- **2026-09-26**: Phase 2 Task 12 断点续传 UI 完成首轮实现；FileUpload 在 StrictMode/卸载下隔离过期状态探测，按服务端 GET/resume 契约恢复并跳过已收分块，localStorage 不可信数据与 quota/禁用异常安全处理，明确终态才清理，放弃请求携带上传 token；Web 15 files / 124 passed、uploads resume E2E 3 passed、root typecheck/build 通过；lint 因仓库未安装 ESLint 不可用；已知 IAB `ERR_BLOCKED_BY_CLIENT` 不重试，视觉待有可用浏览器环境补做，独立复审待安排
- **2026-09-26**: Task 12 首轮复审修复：API GET/POST/PUT/DELETE 支持向后兼容的可选 AbortSignal；组件卸载终止探测及上传/恢复/放弃请求，旧分块循环在中止后立即停止；服务端可能已提交但浏览器响应中止时保留续传记录并由重挂载 GET 对账；恢复文件选择器隐藏于键盘/读屏导航，仅由“继续上传”按钮触发。Web 15 files / 131 passed、uploads resume E2E 3 passed、root typecheck/build 通过；最终独立复审待安排
- **2026-09-26**: Task 12 最终独立复审 APPROVED（提交 `e4478c6`；无 Critical/P1/P2）。复审修复后 Web 15 files / 131 passed、uploads resume E2E 3 passed、server 单测 25 suites / 167 passed，typecheck/build/diff-check 通过。接受的非阻断限制：请求中止不能撤销服务端已接收的分块/完成操作，已知 session 可由重挂载 GET 对账；初始化响应在返回 upload id/token 前丢失可能留下不可由浏览器恢复的孤儿 session；真实浏览器文件选择器视觉/交互验收受 IAB localhost `ERR_BLOCKED_BY_CLIENT` 限制，未重试。
- **2026-09-26**: Phase 2 Task 13 并发/压力 E2E 完成；新增 HTTP 并发覆盖：10 路下载在 `max_downloads=2` 下严格为 2×200/8×410 且 used=2、同上传 5 路 complete 返回同一 file_id 且只创建一行 file、同 part 不同字节恰一方成功并读回获胜字节，以及 5 个不同 upload session 的 part/complete 并行回归。RED 暴露 TypeORM SQLite QueryRunner 共享连接事务错乱：下载 quota count 出现 5xx，complete stage 1/3 在并发时分别出现事务状态错误和外键错误；相关短写事务改用独立 SQLite `BEGIN IMMEDIATE` 队列，文件 I/O 仍在事务外，同 session complete loser 在提交后等待 durable completed 状态。并发 E2E 连续 3 轮通过；server 单测 25 suites / 167 passed / 20 todo、完整 E2E 8 suites / 71 passed、Web 15 files / 131 passed，root typecheck/build 与 `git diff --check` 通过。Lint 不可用（server/web 缺少 ESLint，共享包无 lint 脚本）；Task 13 独立复审待安排。
- **2026-09-26**: Task 13 首轮复审修复：HTTP/Storage barrier 断言真实参与数；同 upload losers 改用每进程单一指数退避 observer（250ms→5s）和不随 heartbeat 延长的 15 分钟 hard deadline，支持客户端断连与模块销毁取消；FileLifecycle verifying recovery 改用显式 camelCase SQL aliases、独立立即事务与 `.changes`，新增五个恢复场景；part claim/ready 也迁入独立立即事务，并以 `.changes===1` 保护一次性 received_size 更新。并发/recovery/folder E2E 连续 3 轮各 12 passed；完整 server unit 25 suites / 171 passed / 20 todo、E2E 9 suites / 77 passed、Web 15 files / 131 passed，root typecheck/build/diff-check 通过。Lint 仍不可用；第二轮独立复审待安排。
- **2026-09-26**: Task 13 第二轮复审修复（提交 `b5c262c`）：normal complete 与 FileLifecycle recovery 共用 owner-guarded 独立 SQLite heartbeat，覆盖完整 stage2 至 stage3 提交；renew 必须命中未过期 lease 与当前 owner，失权会 abort combine/hash 并阻止 rename/finalize，模块销毁及异常路径清理 heartbeat。新增短 lease + 可控 I/O gate 的跨 lease/独立 lifecycle 竞争、恢复与正常 complete owner replacement 不发布回归。Focused concurrency/recovery/folder E2E 连续 3 轮各 16 passed；server unit 25 suites / 172 passed / 20 todo、全量 E2E 9 suites / 81 passed、Web 15 files / 131 passed，root typecheck/build/diff-check 通过。Lint 不可用（server/web 缺少 ESLint，shared 无 lint script）；等待最终独立复审。
- **2026-09-26**: Task 13 第三轮复审修复：RED 用真实 `StorageService.combineParts` 和两个独立 FileLifecycle/SQLite immediate transaction 实例复现旧 owner abort cleanup 删除 replacement 的共享 `<stored>.tmp`，改为 `<stored>.verify-<owner UUID>.tmp` owner 专属 staging；合并后通过 heartbeat 立即续租并再次 owner-guard，再原子 rename 发布，失败只 unlink 自身 staging。启动孤儿扫描保护匹配 token 且 lease 未过期的 staging，清理过期 owner staging 与旧版 `<stored>.tmp`；旧版无 lease 行按 5 分钟 legacy 窗口保护。另将 VerifyLeaseError('lost') 映射回 HTTP 409 `UPLOAD_FINALIZE_LOST`，仅 request 已 abort 时把 cancelled 变为可由 Controller 吞掉的 AbortError。三项新/收紧回归均先 RED 后 GREEN；focused concurrency/recovery/folder E2E 连续 3 轮各 18 passed，server unit 25 suites / 172 passed / 20 todo、全量 E2E 9 suites / 83 passed、Web 15 files / 131 passed、root typecheck/build/diff-check 通过。Lint 不可用；滚动升级不应让未升级旧进程与新版本并行写同一 DB/storage，部署时先停止旧进程，避免旧版共享临时路径和非原子 owner fence 窗口。
- **2026-09-26**: Task 13 最终独立复审 APPROVED（无 Critical/P1/P2），批准代码提交 `414aa1e8e34ff37e6bcce8882d0eab02e6053cde`。最终验证记录：focused concurrency/recovery/folder E2E 连续 3 轮各 18 passed；server unit 25 suites / 172 passed / 20 todo；server E2E 9 suites / 83 passed；Web `npx vitest run --no-cache` 15 files / 131 passed；root typecheck/build 与 `git diff --check` 通过。测试中的 owner-loss AbortError/被拒 complete 与 MCP `request entity too large` 是回归用例预期日志；默认 Web Vitest 在 131 项均通过后写 cache 遇 EPERM，`--no-cache` 全量复跑 exit 0。孤儿扫描依赖不变量：final stored name 与 owner token 均保持 UUIDv4，才能匹配 `<stored UUID>.verify-<owner UUID>.tmp` / legacy `<stored UUID>.tmp` 并回收孤儿。部署残余边界：新旧版本不能同时对同一 DB/storage 做 finalization，升级前先 drain/stop 旧进程；数据库 lease fence 不是跨进程文件系统锁。
- **2026-09-26**: Task 14 文档收尾更新设计 v2.3、ADR-0005、Agent 手册与 README；补充 Task13 混合版本部署硬限制、UUID staging 不变量、Phase2 用户验收 pending 和 npm audit gate。文档变更后 server unit 25 suites / 172 passed / 20 todo、完整 E2E 9 suites / 83 passed、Web no-cache 15 files / 131 passed、typecheck/build/diff-check 通过；根 `CI=true npm test` 最终因 shared 缺少 `test` script exit 1，lint 因无 ESLint 无法运行。npm audit 当前快照 46 findings（production 闭包 28，含 Critical `tar@6.2.1`），未运行自动修复/大版本升级；发布 security gate 与真实 MCP/375px/TOTP-recovery/刷新续传手动验收均仍 pending，未宣称 Phase2 发布验收完成。
- **2026-11-02**: 管理员 access JWT 增加数据库 session `sid` 绑定与逐请求有效性/账户归属检查；refresh 在稳定 session 行轮换凭据，恢复与登出即时撤销既有 access，无 `sid` 旧 JWT fail closed 并可经 refresh 恢复。新增 10 项 session-binding E2E，覆盖登录、TOTP、refresh、recovery、logout、legacy token、session expiry、并发刷新及 refresh/recovery、refresh/logout 竞争；设计文档升级 v2.4。未发布，未修改 release-evidence。
- **2026-09-26**: Task14 首轮独立文档审阅 REJECTED（5×P2）；对照 Controller/Service/migration/Nginx 配置修正 MCP 审计 callsite 语义、API Token hash 查询与 REST/MCP 双认证轨、TOTP 策略/登录响应、普通上传 scope 说明、反代 IP 与 Host 边界；移除不存在的 `FILESTATION_INIT_TOKEN` 环境变量并说明当前无 CHANGELOG 时记录于本文件。仅改文档，`npm run typecheck` 与 `git diff --check` 通过；依赖安全门仍 blocked/pending，等待复审。
- **2026-09-26**: Task14 第二轮独立复审修正 ADR-0005 中 MCP 拒绝请求体的有界排空说明并获 APPROVED；随后 Phase2 security-gate 独立修复轮以 `df26fc5` 为基线升级 sqlite3/bcrypt/Vite/Vitest，修复 production tar Critical、Vitest Critical 与可兼容 High。最近一次成功的 registry audit 快照从全量 46（2C/19H/19M/6L）、生产 28（1C/13H/11M/3L）降至全量 25（0C/0H/23M/2L）、生产 17（0C/0H/16M/1L）；Moderate/Low 仍使 audit exit 1。续作期间再次 audit 因 registry 网络 EACCES 且权限提升请求被拒，未产生新快照；`npm ls --all`、临时副本 `npm ci --ignore-scripts`、server unit 25/172、E2E 10/85、Web 15/131、focused 并发/恢复/文件夹 3 轮各 18、root typecheck/build 和 diff-check 均通过。Lint 不可用；真实 MCP/375px/TOTP/恢复码/刷新续传手动验收仍 pending。
- **2026-09-26**: Phase2 security fix commit `7a5ba50` 获最终独立 security review **APPROVED**（无 Critical/P1/P2）。Reviewer 实际重跑 server unit 25/172、full E2E 10/85、Web no-cache 15/131、root typecheck/build、ServeStatic focused E2E 2/2 与 diff-check；并核对 clean npm dependency tree、native SQLite binding、bcrypt6 hash 与 dependency placement。非阻断残余：registry audit refresh 因 EACCES 继续使用最后成功快照；隔离 `npm ci --ignore-scripts` 跳过 install scripts，不作为 clean-room 原生安装证据；scoped overrides 升级需重审；Moderate/Low 与用户手动验收仍 pending，不代表 Phase2 发布批准。
- **2026-09-26**: Task 15 修复 LAN HTTP Web 上传在首次分块前失败的问题：`FileUpload` 通过共享 `uploadChunks` helper 优先使用 SubtleCrypto，缺失或拒绝时回退到显式依赖 `@noble/hashes@1.8.0`，仍发送准确的 SHA-256 `X-Part-Checksum`；总计算失败显示专用错误并保留待续传状态，继续操作提示重新选择原文件。TDD RED 观察到首个 PUT 为 0、通用上传中断文案及续传说明缺失；focused GREEN 2 files / 32 passed，完整 Web 16 files / 137 passed，root typecheck/build/diff-check 通过。用户实际 MCP 客户端验收记录为通过：`server_info`、上传、列表、分享、浏览器下载/读回、审计查询及 Token 吊销；直接 MCP `download_file` 不存在。375px、TOTP/恢复码和刷新续传手动验收仍 pending；Lint 未运行，仓库已知缺少 ESLint。
- **2026-10-27**: Task 1 修复发布 CI 并落地版本化 release gate：workflow 改为在 `master` 的 push/PR 运行，先构建 shared，再执行 server unit、server E2E、Web no-cache、typecheck、build 与 PR merge-base/本地 diff-check；移除不可用 lint 与根 `npm test`。新增严格结构化证据校验脚本、14 项 Node tests 与 `verify:release-gate` script，支持 `v0.2.0` Phase 2 人工项及 `v0.2.5` Linux/Windows 更新项，未知版本/schema/字段和非 passed 状态 fail closed。`v0.2.0` candidate provenance/digest 与三项真实人工验收保持 pending，命令按设计 exit 1；未创建 tag/release。验证：server unit 25/172（20 todo）、server E2E 10/85、Web 16 files/137、root typecheck/build 通过。
- **2026-10-27**: Task 1 首轮复审修复：补齐 v0.2.5（同时覆盖 v0.2.0）sourceCommit/runId/两平台 digest 缺失、null 与格式错误以及 failed 验收状态测试；CI 增加独立 Node gate tests step，未执行 pending production evidence gate。Focused Node tests 47/47、workflow YAML/命令检查与 diff-check 通过；本轮按要求未重跑未变的重型 suites，真实验收仍 pending。
- **2026-10-27**: Task 2 release foundation 本地实现：统一四处产品版本为 `0.2.0`，新增双语版本化 Release Notes/CHANGELOG、shared update protocol types、固定公钥显式 sentinel、确定性发布工具、双平台可重定位制品与 native smoke、候选 provenance、tag 重建 digest 匹配以及唯一 protected signing job。Task 2 focused Node tests 31/31；server unit 25/172（20 todo）、server E2E 10/85、Web 16/137、typecheck/build 通过。Windows x64 生产闭包制品在全新临时目录完成 SQLite/bcrypt/公共设置 smoke，archive SHA-256 为 `9722bad0b5d5fa5d17721fc1dd240fe78aa218e1983f1f567da7e840f5ecc48f`。未调用 GitHub API、未 push/tag/创建 Release；真实 candidate Actions、hosted Linux、人工验收、publisher SPKI/PKCS#8 provision 与签名发布均保持 pending。
- **2026-10-27**: Task 3 canonical root/subpath URLs：新增 `base-url` helper 与根路径/`/fs/` 回归；所有浏览器 API、BrowserRouter、分享复制/列表、下载票据和 MCP 路径统一从 `import.meta.env.BASE_URL` 派生；`FILESTATION_BASE` 仅映射 Vite `base`，拒绝外部 absolute URL，HTML favicon/assets 使用构建 base；Nginx 文档提供 `/fs/api/` 去前缀代理和两套初始化 allow/deny，refresh Cookie 维持框架默认 `Path=/`。Focused Web 5 files / 45 passed；full Web 17 files / 158 passed；root 与 `/fs/` 构建通过并核对 `/assets/` 与 `/fs/assets/`；server unit 首次发生既有 90 天审计 cutoff 的 1 ms 时序抖动，随后 full rerun 25 suites / 172 passed（20 todo），full E2E 10 suites / 85 passed。版本保持 `0.2.0`；未调用外部服务、未 push/tag/Release。

---

*此文档每次功能变更后必须更新*
# 2026-10-31 Windows 真实托管部署验收发现

- 使用候选 source commit `6378ea7d22e7dd79f8cf7afc41b83440272ea018`、run `41100346503` 的 Windows 无签名候选包，在隔离 Windows 测试目录完成 bootstrap dry-run 和实际 bootstrap；原进程运行时被正确拒绝，数据路径保持不变。
- 实际托管启动失败：bootstrap 的通用排除规则删除了 `node_modules/typeorm/cache` 中的运行代码，启动报缺少 `QueryResultCacheFactory`。相同规则影响源码备份和独立 updater 依赖；bootstrap 成功及清单自洽不能证明备份可恢复。已有缺损托管目录必须保留供诊断，不得直接认定幂等成功或依赖该备份恢复。
- 已停止失败的托管启动并恢复原隔离非托管测试服务；后端和反代入口返回 HTTP 200。真实托管启动、同制品更新和回滚仍未通过，禁止据此次 bootstrap 宣称发布验收完成。
- 后续本地修复调整依赖复制排除规则，记录并校验四棵复制树、拒绝旧复制策略，纳入环境文件和清单空间预算；拒绝链接复制根，并在首次发布前验证恢复资产。Windows 聚焦 bootstrap 全套 45 项通过（之后新增的链接与失败清理 4 项另行通过）；服务端 unit 327、full E2E 122、Web 251、根 typecheck/build 在最后一轮局部 updater 变更之前通过，最终 updater typecheck/build 通过。独立复审关闭已确认的链接根 P1，但修复制品尚未在真实服务器重测，也尚未完成真实更新及回滚验收。
- 候选 `69651931ec4e5156f54a13c399d096c326a9ce54` 的 CI `41202993358` 和无签名 candidate `41202993342` 双平台成功。2026-10-31 Windows 真实重测中，同制品 bootstrap 完成、快照完整性为 ok，旧 TypeORM cache 缺失已消除；但托管启动失败，受控诊断确认 Node 将同一实体模块以 `D:\Program` 和 `D:\program` 两种路径分别加载，TypeORM 连接中的实体类与 Nest 服务请求的同名实体类不相同。启动失败后进程未自行退出，亦需修复清理。原隔离非托管站点已恢复；新托管启动、同制品更新和回滚验收仍未通过，正式发布继续阻断。
