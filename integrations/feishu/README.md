# 飞书判标与标书初稿联动

员工在飞书项目卡片查看预读结论、原文位置和待核实事项，选择跟进、暂缓或不投。确认跟进且证据核验通过后，可以生成标书初稿；建议章节、完整目录、待补事实和正文失败清单持续更新到每个项目固定的一份飞书在线确认文档，完成的 Word 初稿发送到当前白名单目标群。未进入预读报告的标项可从群内长期入口打开本机易标，直接上传招标文件生成。

本模块是易标的独立 Node 服务，复用现有招标文件预读服务；不会修改旧飞书平台的运行代码。默认关闭外部投递。没有模型配置时，不会把模板文本冒充 AI 生成结果。

```mermaid
flowchart LR
  A[现有判标雷达接入] --> B[持久标讯收件箱]
  B --> C[既有预读与文件获取服务]
  C --> D[版本化 handoff]
  E[只读公司台账和归属核验] --> F[证据匹配]
  D --> F
  F --> G[飞书判标卡]
  G --> H[员工确认跟进]
  H --> I[独立易标工作区]
  I --> J[目录及待补事实确认]
  J --> K[Word 初稿群文件]
```

## 启动

需要 Node.js >=22.13，推荐本机已验证的 Node 24。服务本身不增加 npm 依赖。编写 Worker 还需要 `client` 的 Electron 和原生依赖完成安装，参见 [本机搭建记录](../../docs/local-setup.md)。

```powershell
Set-Location E:\WorkSpaces\OpenBidKit_Yibiao\integrations\feishu
Copy-Item .env.example .env   # 仅首次；已有配置不要覆盖
npm.cmd test
npm.cmd start
```

默认监听 `127.0.0.1:4381`。`GET /health` 检查进程响应与实例所有权；失去租约后返回 503，由 [Windows 监管器](deployment/README.md) 停止旧实例再重启。`GET /ready` 检查本地接入配置、台账快照新鲜度和实例所有权，未就绪为 503；它不代替真实飞书/模型连通性验收。卡片可通过专用 CLI 机器人长连接接收，或由现有网关/TLS 反向代理转发到 `/lark/events`，同一应用只选一个接收通道。内部管理 API 不能直接公开。凭证和公司资料位于被 Git 忽略的 `.env`、`data/` 中。

## 必要配置

| 配置 | 用途 |
| --- | --- |
| `BID_API_KEY` | 至少 32 字符随机内部接入密钥；以 `Authorization: Bearer ...` 调用管理接口 |
| `BID_COMPANY_ID` | 已确认的唯一公司主体完整名称 |
| `BID_VAULT_DATABASE` | 现有 BidVault SQLite 数据库绝对路径，只读 |
| `BID_VAULT_FILES` | BidVault **data 根目录**，不是其 files 子目录；数据库相对路径自带 `files/` |
| `BID_VAULT_MAPPINGS` | 逐条核实的主体、更新时间、附件哈希映射 JSON 文件 |
| `BID_RULES_FILE` | 按 taskId/documentVersion/checksum 绑定的已核实结构化条款规则 |
| `PREREAD_BASE_URL` | 既有预读服务的内部 origin，仅允许内网/本机地址 |
| `PREREAD_HANDOFF_API_KEY` | 读取 handoff 的原始 key |
| `PREREAD_RELAY_AUTHORIZATION` | 接收标讯的**完整** `Bearer ...` 头，与 handoff key 分开 |
| `BID_SOURCE_CHAT_IDS` / `BID_SOURCE_SENDER_IDS` | 雷达来源群和发送者白名单，逗号分隔 |
| `BID_GROUP_FILE_SOURCE_ENABLED` | 在当前正式/测试目标群自动接收成员发送的招标文件 |
| `BID_GROUP_FILE_CLI_PROFILE` / `BID_GROUP_FILE_START_AT` | 读取目标群历史和下载文件的独立用户 profile，以及首次启用时间 |
| `BID_GROUP_FILE_MAX_BYTES` / `BID_GROUP_FILE_ALLOWED_EXTENSIONS` | 文件上限和类型；默认 30 MiB，仅 `pdf,doc,docx` |
| `LARK_APP_ID` / `LARK_APP_SECRET` | 飞书应用机器人身份 |
| `LARK_VERIFICATION_TOKEN` / `LARK_ENCRYPT_KEY` | 卡片事件验签与解密 |
| `BID_OPERATOR_IDS` | 可做判标和编写确认的员工 open_id 白名单 |
| `BID_CHAT_ID` / `BID_TEST_CHAT_IDS` | 唯一结果群，且必须包含于测试群白名单 |
| `BID_DELIVERY_MODE` | 默认 `disabled`；联调使用 `test`，正式门禁通过后才使用 `production` |
| `BID_PRODUCTION_CHAT_ID` / `BID_PRODUCTION_CHAT_IDS` | 正式目标“隆创投标决策群”及白名单，必须与测试群完全分离；预发布时可先填写 |
| `BID_PRODUCTION_CUTOVER` | 正式切流开关；只有 `production` 模式允许设为 `true` |
| `BID_FORBIDDEN_CHAT_IDS` | 永久禁止写入的历史群 ID；活动、测试或正式目标与其交叉时拒绝启动 |
| `MODEL_PROVIDER` | 易标模型 provider，OpenAI 兼容自定义接口可用 `custom` |
| `MODEL_PROVIDER_BASE_URL` / `MODEL_PROVIDER_API_KEY` / `MODEL_PROVIDER_MODEL` | 易标文本模型地址、凭证及模型名 |
| `BID_SUMMARY_HOUR` | 北京时间每日摘要小时，默认 18 |

`BID_DATA_ROOT` 可指定持久数据目录；`BID_ELECTRON_PATH` 可覆盖 Electron 可执行文件路径。密钥仅放本地配置或部署密钥管理，不要粘贴到群或提交 Git。

## 现有系统如何接入

标讯来源可用已授权用户的历史轮询，也可由既有网关将规范化事件转发到 `POST /radar`，认证使用 `BID_API_KEY`；两种入口按正文去重。专用机器人仅为本项目卡片建立独立长连接，保留旧应用消费者。HTTP 接收端先落库并返回 202，后台使用预读服务真实接口处理：

- `POST /openapi/preread/events/lark-message`，使用 relay authorization。
- `GET /api/preread/tasks/:taskId/handoff`，使用 handoff key。

事件字段：`eventType: "im.message.receive_v1"`、`eventId`、`messageId`、`chatId`、`senderId`、`messageType`、`content`；其他支持字段有 `chatType/createTime/senderType`。`content` 保留飞书原始消息 JSON 字符串。来源群和发送者均需命中白名单。鉴权后的重复消息不会重复排入本地收件箱。

已核对旧 standalone 部署中预读服务名为 `preread-api`，容器端口 3000；本目录提供 [本机访问覆盖文件](deployment/preread-host-access.compose.yml)，只绑定 `127.0.0.1:4382`。2026-09-10 已恢复既有 Docker 栈并应用覆盖文件，只重新创建预读 API，原 Compose 与其环境文件保持原样。旧 `STANDALONE_AUTHORIZATION` 对应本服务的 `PREREAD_RELAY_AUTHORIZATION`，旧 `FEISHU_*` 验签变量对应这里的 `LARK_*` 验签变量。应用覆盖文件时只使用旧部署的 `--env-file`；将本项目的来源群、来源机器人、投递群与测试群四个 `BID_*` 变量传入 Compose 调用进程，避免本项目空模型字段覆盖旧部署配置。

历史标讯轮询使用已授权用户的显式 CLI profile，每分钟读取来源群，持久保存分页窗口和游标。text/post 在预读接口边界展开；原始消息和接收结果保留在本地，补件 actionId 不会随进程重启丢失。机器人 profile 与来源读取的用户 profile 分开配置；open_id 必须使用对应应用下的值。

后台只跟踪真实回执中的 taskId，每分钟重读 handoff，以发现补件、预读完成或新版本。不假设上游存在任务列表 API。已有任务可用 `POST /watch` 注册 `{ "taskId": "..." }`。也可以 `POST /handoffs` 直接推入 `{ "handoff": {...}, "deadline": "2026-12-01T10:00:00+08:00", "reportUrl": "https://...", "sourceUrl": "https://..." }`。

待确认项目由测试群选择卡呈现，授权员工勾选后才请求预读。重点项目进入上游自动处理队列不代表预读已完成。来源消息变更时暂停旧批次、任务和卡片，保留人工核对状态。

## 正式群文件自动预读

启用 `BID_GROUP_FILE_SOURCE_ENABLED=true` 后，服务只轮询当前模式的唯一目标群。普通群成员发送 PDF、DOC 或 DOCX 时，服务先发送一张“已收到”的状态卡，再下载消息资源、校验文件头和大小、计算 SHA-256，并原位更新处理阶段。群成员不需要登录易标平台。

同一群消息只建立一个接入任务；同一公司主体下相同 SHA-256 的文件复用原预读任务或完成结果，不重复调用模型。文件名能唯一匹配现有待补任务时附加到原任务；存在多个候选时，原发送者或已配置操作人必须在状态卡选择所属项目；无候选时调用 `/openapi/preread/events/lark-group-file` 建立新预读任务。后续仍使用现有 handoff、判标卡和飞书文档归档链路。

状态卡只显示固定阶段和可执行建议。上传或附加操作的结果不明时进入人工核对，不盲目重复外部写入。卡片和日志不显示本地路径、`file_key`、签名 URL、完整哈希、私人标识或内部异常。资格、人员和业绩仍以当前公司证据库为准，资料不足保持“待核实”。

项目卡的“资质准备度”只衡量当前所选公司已有证据的核验进度，不是招标评分或中标概率：已核验满足条款数 ÷（资格条款总数 − 不适用条款数）× 100，四舍五入取整；待核验和明确缺口均不得分。公司、档案版本、招标文件版本或条款计数不一致时不评分。先判硬门槛，再看分数：已过截止时间或同公司规则审查明确不满足时不建议投；存在可补缺口时暂缓；文件或资格待核验时不得判定可投；全部适用资格已核验且无阻塞时，仅从资格角度建议继续跟进。商务收益、报价和最终投标决定仍由员工确认。上游资格条款的拆分与去重属于预读服务的数据质量范围，本服务只使用其当前同步的结构化计数，不自行把模糊文本认定为满足。

人员评分另列“招标上限／公司台账证书线索／已核验证实”三层，逐项给出技术或商务来源、原文条件、证明材料及 PDF 页码。证书线索不等于承诺得分；复合证书、分档计分、多人配置保守置零待人工核算。仅在任务、报告、文件、所选公司及档案版本全部一致时展示；资格或文件未核清，即使人员线索较高，也只建议暂缓核验。通用营业执照、财务、税社保材料只在前期跟进中假定具备，正式投标前必须核对原件与时效。

需要重放一条已经存在于群历史中的文件时，先核对它属于当前目标群，再执行：

```powershell
npm.cmd run replay:group-file -- --chat-id <当前目标群ID> --message-id <文件消息ID>
```

重放使用同一消息与哈希去重状态，不要求成员重新上传。命令只登记该消息，常驻 runner 继续下载和预读；输出不含文件正文或签名地址。

只有可信且带时区的截止时间才能开启编写。未传入时，服务仅尝试读取预读中无需确认的明确“投标截止/递交截止”字段；歧义日期仍为待核实。预读完整性、文件缺失、扫描页、资格条款和红线等阻塞事项不能被“确认跟进”绕过。

## 原文件与生成

原文件通常由既有预读服务获取、OCR 和解析。本服务还可为真实缺件任务恢复已验证的贵州官方 XML-ZYZF 正文，分阶段上传并附加到原任务；详见 [正文恢复和 Windows 部署](deployment/README.md)。其他来源保留人工补件。本服务消费 handoff，编写阶段另需同一文件的字节。接入程序可将完整文件上传到内部接口：

```text
POST /sources?projectId=<项目卡返回的id>&name=tender.pdf
Authorization: Bearer <BID_API_KEY>
Content-Type: application/octet-stream

<原文件字节>
```

限制 30 MB，支持 PDF、Word、TXT、Markdown；上传 SHA-256 必须等于当前 handoff.snapshot.checksum。附件保存到 writing/sources，Worker 再次核验哈希、路径和快照。上传改变项目输入后需重新确认跟进。缺原文时保留待补状态；不能仅凭公告摘要编写整本标书。

每个公司/项目/文件版本使用独立 userData、数据库和工作目录；后台单并发，调用真实易标的导入、AI 目录、全局事实、正文和导出服务。阶段：

1. 准备项目并导入文件。
2. 把建议章节写入“项目名称－标书生成确认单”；员工从群卡打开文档并确认采用范围。
3. 在同一文档更新完整目录；员工确认后生成正文。
4. 在同一文档更新待补事实；缺失事实保持待补占位，由员工明确确认保留后继续。
5. 正文小节失败时在同一文档更新重试清单；确认后只重试失败小节。
6. 生成“项目名称－技术标初稿－v版本.docx”并发到当前白名单目标群。

确认文档由系统专用维护，每个项目只创建一次，后续阶段覆盖更新同一文档。每次更新都嵌入内容校验值并回读，且再次验证目标群阅读权限；只有当前阶段内容和权限均通过验证后，卡片才显示有效的“查看确认文档”入口并开放继续。旧 TXT 附件的送达记录不能解锁确认。机器人固定 `globalFactsMode=placeholder`。初稿仍需公司人员复核，不自动报价、签章或投标提交。

写标模型运行在独立执行通道；正文生成期间，雷达轮询、正式群文件接收、预读同步、卡片回调和文件投递仍继续运行。执行通道保持单任务并发、租约校验和停止信号；租约丢失后的迟到结果不会写回，服务退出会先取消并等待当前写标进程。

## 其他标书入口和任务模型

项目判标卡包含“生成其他标书”，正式群可另发 `buildWritingPortalCard()` 生成的长期入口卡。两种入口使用 Card 2.0 `open_url`：Windows 飞书优先打开本机 `yibiao` 协议，手机、Web 或未安装桌面端时回退到 `https://yibiao.pro`。长期入口分别提供 `yibiao://new-bid?type=technical` 和 `yibiao://new-bid?type=business`，直接进入技术标或商务标；存量 `yibiao://new-bid` 链接打开“标书生成”选择页。按钮不发送 `card.action.trigger`，因此无需卡片回调才能打开。Electron 安装包声明 `yibiao` 协议；开发运行也会登记当前 Electron 入口。应用采用单实例，首次启动和运行中再次点击都会聚焦易标。为避免误删未完成标书，深链接不会静默重置已有工作区。

“选择标书”页显示所有配置完整的文本模型。指向本机回环 Codex 桥且模型名为 `gpt-*` 的配置显示为“Codex”并排第一；当前接入默认为 `gpt-6-astra`。DeepSeek 与其他已配置 provider 同时可选。所选 provider、模型名和显示标签保存在当前技术标工作区，普通 AI 请求和 Pi Agent 代理都使用该选择；生成期间即使全局活动模型改变，当前任务仍使用自己的模型名。连接地址与密钥仍从对应 provider 的本机配置读取，不写入工作区或飞书。

无预读报告时，员工在入口打开易标、上传完整招标文件、选择模型后，继续使用原有文件解析、标书分析、目录、全局事实、正文生成和 Word 导出流程。证据不足的公司资料继续保留“待核实”，入口不会自动报价、签章或提交投标。

## 台账和规则

原台账不含统一的公司归属/人工核实字段，不能把所有记录直接归给当前公司。映射示例见 [ownership-mappings.json](examples/ownership-mappings.json)，仅使用虚构数据。每一条需要 `recordId/companyId/verified/updatedAt/attachments`，每个附件需要 `id/sha256/verified`。记录发生变更、附件缺失、内容变化或证照到截止日失效后重新核实。

运行时刷新保留全部台账记录，但只读取归属映射唯一、公司与更新时间一致且已核实记录中的映射附件。跳过的附件显式标为未检查，记录保持待核实；可用候选附件仍每次核验真实 SHA-256。`readVaultSnapshot` 默认保留完整附件审计模式，后台 Worker 显式启用 `onlyMapped`，避免每分钟扫描全部历史附件导致超时。

规则文件示例见 [rules.json](examples/rules.json)。规则必须准确引用当前版本 handoff 的 requirementId；不把模型自由文本直接当作“已核实满足”。支持证照、业绩和明确人工核实三类。未覆盖的资格和红线自动进入待核实；找不到资料保持待核实，只有已核实不满足或已截止才建议不投。相同持证人不能用重复证照凑人数，相同合同不能用重复记录凑业绩项数。

## 运行、恢复与测试

### 使用当前 Codex 登录

设置 `BID_MODEL_BACKEND=codex`、`BID_CODEX_EXECUTABLE`（官方 Codex CLI 绝对路径）、`BID_CODEX_MODEL` 和至少 32 字符的独立 `BID_CODEX_TOKEN`。CLI 应已使用当前用户的 ChatGPT 登录，`codex login status` 成功。默认使用 `gpt-6-astra`、low 推理强度；模型在云端运行，使用账号可用额度，不是离线本地模型。

可通过 `BID_CODEX_MODELS=gpt-5.6-terra,gpt-5.6-luna,gpt-6-astra` 开启多个模型，并用 `BID_CODEX_RECOMMENDED_MODEL=gpt-5.6-terra` 设置客户端推荐项。`BID_CODEX_MODEL` 仍是既有飞书/预读配置的默认值，并自动包含在允许列表中。推荐模型必须在允许列表内，账号和 CLI 也须支持对应模型；修改后重启桥接服务。

易标技术标、商务标的任务模型列表通过本机桥接 `/v1/models` 动态读取；只访问已配置的本机 Codex 地址，桥接暂不可用时回退到保存的配置。模型选择随工作区保存，新工作区优先推荐项，已有选择保留。请求模型逐次传入 CLI `--model`，JSON/SSE 返回相同模型名，不同模型的缓存互相隔离；不会静默改用更贵的模型。升级客户端 Main 后需重启易标。

主进程在取得单实例租约后启动 `127.0.0.1:4383` 适配器，易标编写自动使用这个地址。预读容器使用 [Codex Compose overlay](deployment/codex-model.compose.yml)，通过 `host.docker.internal` 访问同一适配器；仅从私有环境传入 `CODEX_BRIDGE_PORT/TOKEN/MODEL`，保留原 standalone 的 env 文件及能力接口鉴权。此 token 只用于本机服务间鉴权，不是厂商 API Key，不能替代 Codex 登录。

适配器支持现有文本消息、JSON 对象和 SSE 完成事件；SSE 在模型完成后发出完整内容，不提供逐 token 实时显示。`max_tokens` 作为输出长度要求传入，`temperature` 保留在请求去重标识中，CLI 不提供与原 API 完全等价的采样参数。每次使用临时工作目录、只读沙箱、禁用工具/插件/浏览器，并验证结构化结果；不读取或复制登录令牌。

同一请求串行执行，最多四个等待；完成结果缓存 24 小时。运行中断或失败保留去重记录，不能用刷新页面自动再次调用模型。写作任务使用持久尝试标识；员工通过当前卡片明确重试后才生成新的标识，旧失败结果保留，事件重放不会新增尝试。预读的未知结果须先核查原任务和缓存，不自动清除记录。

Codex 写作使用专门的纯文本技术方案路径：一级目录选择、完整目录确认、事实候选确认、正文、一致性检查和 Word 导出。已存在的项目模型配置会明确改用当前 bridge；普通 API 模式保留既有路径。Codex 路径不启用插图或嵌套工具 Agent，完整投标文件仍需按采购文件补齐商务格式、报价、签章等人工材料。

修复预读消费端的格式兼容后，可临时使用 `/v1/cache-only/chat/completions` 重放已完成结果。它使用相同请求哈希，缓存缺失、过期或仍在执行时直接拒绝，绝不发起模型调用。运维重放结束后移除 [仅缓存 overlay](deployment/codex-cache-only.compose.yml)，恢复正常模型地址。

就绪检查包含缓存的 CLI 登录状态，登录探针在缓存到期前刷新；调用失败、额度限制或网络错误仍会如实返回失败。CLI 子进程仅接收所需的系统路径、登录目录和网络代理/证书环境，不继承飞书及本服务的业务密钥。切换回 `BID_MODEL_BACKEND=api` 时需配置原有 `MODEL_PROVIDER_*`，并同步恢复预读容器的上游。

SQLite WAL 持久保存项目、决策、回调去重、雷达收件箱、任务跟踪和投递队列。每日摘要按北京时间去重，服务需持续运行；电脑休眠/关机时不能接收或处理新消息。休眠导致实例租约失效时，服务会停止后续处理；重启服务后继续处理持久队列，运行中断的模型任务仍需人工核对并重试。生产应部署到常开主机，并与现有网关一起维护运行状态。

卡片尽量更新同一个消息。首次发送/文件发送使用稳定 UUID；响应不明且超过保守去重窗口的投递停止自动重发，避免群刷屏，由运维结合飞书消息记录核对。模型执行中断不会自动重复收费调用，卡片提供修复后重试入口。重试前应核查是否已有部分产物。

`npm test` 包含真实 SQLite、临时文件、签名回调、假预读和假飞书 HTTP 的全链路测试，以及已安装 Electron 时的真实隔离导入 smoke。假 HTTP/模型结果仅用于离线验证，不能算作真实群或真实 AI 验收。

正式启用前需完成已有预读服务恢复、雷达转发绑定、模型连通性、台账逐条归属核实、机器人入群及卡片回调配置，并在明确的测试群用一份真实完整招标文件验收。生产模式还要求独立正式群白名单、显式切流开关和 `deployment/production-check.cjs` 全部通过；代码通过测试不表示生产已切流。
