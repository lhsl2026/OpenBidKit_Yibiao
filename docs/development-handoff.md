# 联智标二次开发

[下载 main 源码 ZIP](https://github.com/lhsl2026/OpenBidKit_Yibiao/archive/refs/heads/main.zip) · [客户端开发说明](../client/开发说明.md) · [商务标](business-bid-v1.md) · [合卷](full-bid-merge.md)

需要长期维护时建议用 Git。ZIP 解压后直接进入 client，从 npm ci 开始。安装包和源码版本分别管理，客户端显示的 0.1.0 无法区分后续源码提交。

## 桌面端

准备 Git、Node.js 22 LTS（至少 22.13）和 npm。首次安装需要能下载 npm 包和 Electron 二进制。以下命令使用 PowerShell。

~~~powershell
git clone https://github.com/lhsl2026/OpenBidKit_Yibiao.git
cd OpenBidKit_Yibiao
git log -1 --oneline
git switch -c feature/my-change
cd client
npm ci
npm run dev
~~~

开发服务器固定使用 127.0.0.1 的 5173 端口。确认 Electron 主窗口和标书生成菜单可用，使用独立测试账号或测试环境，避免操作已有项目。模型和解析服务按本机设置另配。关闭开发窗口后在 client 下验证：

~~~powershell
node --test electron/services/bidAnalysisTask.test.cjs electron/services/aiService.modelSelection.test.cjs electron/services/industryGuideService.test.cjs electron/services/businessBidDomain.test.cjs electron/services/fullBidMergeService.test.cjs
npm run build
npm run smoke:electron-native
~~~

原生模块版本不匹配时执行 npm run postinstall 后再测。界面在 src/features，后台逻辑在 electron/services，接口同步修改 electron/preload.cjs、electron/ipc 和 src/shared/types/ipc.ts。技术方案与扩写共用流程，改动后两个入口都要测。用脱敏样标验证生成、重试、合卷和重启恢复。

## 可选的飞书集成

先完成客户端依赖安装，准备 PowerShell 7 并确保 pwsh 在 PATH 中。从仓库根目录进入 integrations/feishu，运行 npm test。测试环境和生产服务分开，开发客户端无需启动群机器人。部署前另读[飞书验收说明](feishu-acceptance.md)。

遇到群内无回执时，先检查启动脚本和守护进程日志，再核对服务健康状态、文件接入记录、解析中反馈及最终卡片。区分主动停机和异常退出，排除重复实例后再恢复。避免重复投递原文件。

## 交付修改

先运行 git status 和 git diff，只提交相关源码与测试。不要提交凭据、本机配置、工作区、客户附件或实际群聊记录。使用开发分支提合并请求，附提交号、测试结果和未验证项。打包与发布单独执行。
