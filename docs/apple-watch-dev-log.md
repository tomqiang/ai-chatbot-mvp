# 布布骑士运动 · 开发交接日志

**从 `main` 接手网站、iPhone 和 Apple Watch。** 先看最新记录。最新代码已完成签名构建，真机最后确认的是 `b8afbea`。接下来先覆盖安装，保留手机与手表记录，再进行真机验收。

[待办与验收](#next) · [代码入口](#code) · [测试与提交](#checks) · [安装指南](apple-watch-setup.md) · [真机测试表](apple-watch-testing.md)

## 2026 年 12 月 29 日 · iPhone 运动首页和网站共用运动页面

本轮源码 [`4a148ce`](https://github.com/tomqiang/ai-chatbot-mvp/commit/4a148ce)，从 `bce9444` 快进后开发，保留 Claude 的每晚备份和滑雪充电导航。与本日志一起推送到 main。发布以 [GitHub 上 main 的 Vercel 状态](https://github.com/tomqiang/ai-chatbot-mvp/commits/main/)为准。**未覆盖安装真机，不要把发布网站当成更新了手机。**

[首页截图](apple-watch-images/phone-hybrid.png) · [球场日记测试图](apple-watch-images/phone-golf-web-demo.png) · [上手与验收](apple-watch-setup.md#phone-hybrid) · [网页授权](apple-watch-sync.md#sports-web)

### 这次做了什么

- [SwiftUI 首页](../apple/Phone/Dashboard.swift) 对齐网站默认的深色背景、问候时段和四列图标。五枚图标来自网站 [AppGlyph](../shared/ui/AppGlyph.tsx)，改动后运行 `python3 scripts/phone-glyphs.py`。网站的个人主题、首页排序和非运动应用没有移到手机。网页内容随网站发布，原生入口和图标仍需重新编译。
- [页面路由](../apple/Shared/SportsPage.swift)和 [WebKit 容器](../apple/Phone/SportsBrowser.swift)打开健身记录、磕线、球场日记、挥杆分析、滑雪、教练、计划、趋势。复用网站内容和顶栏。左上角返回手机，地图外链交给系统。球场和挥杆页面的「更多」可以调出原生录像与回放。网页选视频和本机录像库仍是两个入口。
- 手表通信、HealthKit 摘要、合并记录与离线修改、相机和 Vision、锁屏与灵动岛保留原生实现。网页关闭后刷新资料。网页登录与手机自动同步分开，访客记录仍需显式确认。未接入新的球速传感器。
- [系统授权页](../app/watch/connect/page.tsx) 增加运动网页说明。旧账号第一次打开需同账号重新授权。网页权限随原生授权轮换和撤销，按账号分开 WebKit 存储。不要把原生令牌交给脚本。网站其他部分仍使用原登录机制。
- **Claude 备份兼容性**　核对远端 `nightly-backup` 的 `5870b83` 已在主线。本轮只在[排除规则](../features/backup/dump.ts)增加 `watch:web:*`，并增强[备份测试](../tests/backup.test.ts)。定时任务、加密、Backblaze 上传、业务数据和恢复格式不变。未触发线上备份或恢复。

### 实测结果

| 环境 | 本轮结果 |
|---|---|
| macOS 与 iPhone 18 Pro 模拟器 | 两边各 97 项 Swift 测试通过，新增路由边界和会话 Cookie 测试。iPhone 实际应用另行编译、启动、检查首页。 |
| Series 12 模拟器 | 42 毫米和 46 毫米各 8 项 WatchUITests 通过。 |
| 网站 | 带隔离 Redis 的全套测试 574 项中 573 项通过，跳过的备份恢复用另一实例补跑。备份套件 9 项全部通过，包括模拟凭据排除和业务数据恢复。类型检查、lint、生产构建通过。 |
| 本机生产构建和虚构账号 | 首轮发现授权页因客户端 Provider 的用法报 500，修复后重建。使用模拟网站会话测试授权确认、一次性换码、账号标记、八页 HTML、球场和挥杆脚本、运动数据接口。无关数据与再次授权被拒绝，退出后账号接口返回 401。未使用真实 Google 账号。 |
| WebKit 界面 | 临时独立安装包检查 WebKit 存入测试用安全 Cookie，以本机只读代理提供虚构账号会话，截图确认球场日记地图和顶栏。临时包已移除，正式源码没有代理或测试登录。此检查未覆盖生产域名的登录全链路。 |
| 真机签名 | 通用 iOS 构建通过。手机、手表和 SportsLive 均通过严格签名校验，描述文件包含对应设备，两个 App 保留 HealthKit。现有手表签名最早约于太平洋时间 2027 年 1 月 4 日晚到期。 |

### 下一位接手

1. 本轮 Mac 短暂通过局域网连接 Series 10，之后断开。多次探测 iPhone 17 均为已配对但不可用，没能无线安装。手机解锁接线后先用同一团队覆盖安装，别删旧应用。核对两端版本和本机原件。
2. 真实账号登录、WebKit 收到正式会话、地图外跳、菜单唤起录像、退出及账号隔离仍需在设备验收。检查「设置」同步开关保持原选择。先不写真实网站数据。
3. 按下方四项功能清单验证 Apple 健康、手表消息、锁屏、相机与逐杆时间匹配。经本人同意后用一条短记录对照手机回执和网站显示。保留旧访客记录。后续补自动化用例覆盖重新授权中断及账号切换。

## 2026 年 12 月 28 日 · iPhone 四项功能开发版

基于 `6248b22`，本轮源码 [`df24deb`](https://github.com/tomqiang/ai-chatbot-mvp/commit/df24deb)。网站改动与下方交接资料一起从 main 发布。按 [main 最新提交的 Vercel 状态](https://github.com/tomqiang/ai-chatbot-mvp/commits/main/)核对部署。上轮两台真机已启动的程序只含 `b8afbea` 的原生功能。**本轮反复连接 iPhone 17 和 Series 10 均不可达，尚未安装四项功能版。**

| 功能 | 已实现 | 必须单独核对 |
|---|---|---|
| 网站历史 | 首页和记录页按日期合并用户的健身历史与本地训练，手表来源按 UUID 去重。独立网站行可离线修改备注、时长、健身组重量和次数、练习球数。分页、版本、账号隔离及回执见[同步说明](apple-watch-sync.md)。 | 没有对真实账号做读写验收。跨端删除、球场日记全文、照片及逐秒传感器历史不在回填范围内。 |
| Apple 健康 | 手机主动授权，只读摘要。心率基线复用原逻辑，睡眠区间重叠去重。与原手表上传白名单分开。 | 尚未申请本人健康权限或检查真实样本。 |
| 训练中 | WatchConnectivity 发送当前训练状态。iPhone 前台点击开启实时活动，显示组数、下一组重量、次数、休息或运动计时。结束与过期有单独处理。 | 模拟器确认了应用内展示和灵动岛，尚未实测真表消息延迟、锁屏、断连、续航。 |
| 录像 | iPhone 相机拍摄最长 3 分钟的无声本机视频。手表保存后按时间映射逐杆片段，支持慢放、手动校准和 Vision 关键帧骨架。 | 单测覆盖片段时间和归属，不代表实机相机或姿态识别通过。需真机检查画面方向、落点偏移、弱光和多人画面。 |

**验证记录**

- macOS Swift 和 iPhone 18 Pro 模拟器分别跑完相同的 94 项测试，全部通过。新增 [8 项核心用例](../apple/Tests/PhoneIntegrationTests.swift)。42、46 毫米手表各通过 8 项 UI 测试。本轮曾在未配对模拟器误报资料传输失败，已按配对和安装状态处理并复看[首页](apple-watch-images/phone-four.png)。
- 临时独立模拟器包注入虚构的训练与站点历史，核对了[休息倒计时](apple-watch-images/phone-live-demo.png)及[切后台后的灵动岛](apple-watch-images/phone-island-demo.png)。测试包已从模拟器移除，正式工程不带这些模拟数据。
- 网站使用隔离 Redis，560 项通过，无跳过。类型检查、lint、Next 生产构建通过。网站测试包括授权、分页与索引变化、重复提交、修改冲突、删除后拒绝恢复和请求字段限制。
- 真机指定目的地不可用，改为 generic iOS 自动签名。手机、内嵌 SportsLive 扩展、手表严格签名校验通过，逐个确认描述文件含目标设备。两端应用均保留 HealthKit，扩展无需健康权限。免费签名以手表最早到期，约 2027 年 1 月 4 日晚（太平洋时间），安装前复查有效期。
- **下一步**　按[四项功能验收](apple-watch-setup.md#phone-four)使用同一团队覆盖安装两端并核对原件。先试健身计时，再做一段手表和录像时间重合的高尔夫练习。新训练开场确认已连接账号。旧访客记录保持本人显式确认，网站回执和网页显示需独立检查。模块路径见[架构](apple-watch-architecture.md)。

## 2026 年 12 月 28 日晚 · 双端启动复验和网站发布

- [`d2cd01b`](https://github.com/tomqiang/ai-chatbot-mvp/commit/d2cd01b) 已推到 `main`，GitHub 的 Vercel 状态返回 `success`。该版本包含下方的 `b8afbea` 界面改动。未登录请求高尔夫模块会跳转登录页，正式账号里的场次显示仍待本人上传后确认。
- iPhone 17 和 Series 10 均确认已安装。第一次因锁屏无法启动，解锁后分别使用 `devicectl` 重试成功，各自启动 6 秒后都查到了对应应用进程。没有重装或重新签名。无需重复排查安装与锁屏。
- 下一步在真表上挥杆检查新界面，并由本人决定是否绑定旧访客练习。仅手机明确显示「已同步到网站」后，才核对同一账号的球场日记。此次复验未代用户提交记录。

## 2026 年 12 月 28 日晚 · 练习场首屏与球场日记

本轮从已合并的 `720a9b3` 继续。GitHub 的 Vercel 状态已确认该合并部署成功。本轮应用和网页源码为 [`b8afbea`](https://github.com/tomqiang/ai-chatbot-mvp/commit/b8afbea)。交接文档与源码一起推送。发布结果见上方复验记录。后续开发只从 `main` 开始。

| 端 | 改动与实测 | 待验收 |
|---|---|---|
| Series 10 | 练习场首屏放大当前杆手速，保留球数、击球或试挥状态和「结束并保存」。当前杆缺测时明确提示，不拿旧值顶替。签名包含 HealthKit。短暂断连后恢复，覆盖安装成功，原记录文件仍在。 | 实挥确认读数、试挥纠正、降腕和结束保存。 |
| iPhone 17 | 同一套签名构建覆盖安装成功，原记录文件仍在。手机沿用原来的三页和单条确认，手速格式与手表共用。 | 检查「今天」和访客记录归属。 |
| [球场日记](https://bubuqishi.com/apps/golf) | 首页只展示最近一场，可展开更早场次。图表按时间显示最近 24 次识别的挥杆，颜色区分击球、试挥、缺测。明细保留全部识别记录。无数据时隐藏。未改传输协议、数据库和记分逻辑。 | 尚未用真实账号核对本轮网页数据。 |

**实测范围**

- macOS 核心 86 项通过。Series 12 模拟器 42 和 46 毫米各通过完整 8 项界面测试。另用隔离的模拟样本查看两种尺寸的击球有读数、试挥缺测截图，均能看到主按钮。模拟数据未打入真机包。
- 网站 560 项通过，隔离 Redis，无跳过。TypeScript、lint 和生产构建通过。使用真实界面组件与本机模拟响应检查，390 × 844 下标题从距顶部约 1056 像素移到约 507 像素，1280 × 800 下位于右栏顶部。320 像素宽展开逐杆列表无横向溢出。检查了旧场次、无记录时隐藏和下场选场入口。
- 真机检测与网页模拟预览分开。旧访客练习已到手机，检查时仍未绑定，没有代用户上传。本人可在 iPhone 打开该场 →「仅同步这条记录到网站」→ 核对账号和范围 →「确认绑定并上传」。等到「已同步到网站」后，再核对同账号网页只有一场。球速仍需外部设备。

**维护提示**　`apple/Watch/RangeView.swift` 使用 `apple/Shared/Report.swift` 的有效手速和单位。`features/golf/components/GolfApp.tsx` 创建固定容器，由 `public/golf/app.mjs` 每次重绘首页时重新放到日记面板开头。`features/watch/report.ts` 保留原始速度用于绘图，`WatchReports.tsx` 只在球场日记默认折叠旧场次。修改地图或记分入口时也检查首页返回和无记录状态。

## 2026 年 12 月 28 日晚 · 三端统一到 main

网站、iPhone、Apple Watch 和本文档共用 [main](https://github.com/tomqiang/ai-chatbot-mvp/tree/main)。本次从 `01bcbb3` 合入原开发分支截至 `291a007` 的全部历史，含小屏修复 `2a9c422`、原生更新 `8a6b6c7` 和网页报告 `5a71fb2`。原手表分支不再单独维护。下次先拉取 `main` 并看最近的日志，避免重复签名、重装或重复上传。

- **合并验证** macOS 和 iPhone 模拟器分别通过同一套 86 项核心测试。42 和 46 毫米手表模拟器各通过 8 项界面测试。网站使用隔离 Redis，559 项全部通过，无跳过。类型、lint、生产构建均通过。
- **网站** 通过 GitHub 的 [main 提交状态](https://github.com/tomqiang/ai-chatbot-mvp/commits/main/)核对 Vercel 部署。打开球场日记，此版本在底部展开一场查看「逐杆手速」。无记录时该区域不显示。
- **两台真机** 仍是下表已安装的 `8a6b6c7` 原生源码。合并时只补充文档与网站更新日志，未再次改动原生代码。
- **待验证** 本人确认一条旧记录后，核对手机显示「已同步到网站」、网页确有一条记录，以及重试没有产生重复。实际授权、传感器精度和续航需分别记录。

## 2026 年 12 月 28 日晚 · 练习场、访客记录与三端进度

本轮从 `54828b4` 继续，依据 GitHub 历史、先前的实测交接记录、本轮设备检查与测试。没有直接读取 Claude 云端私聊。每次推送时把新的实测记录加在最上方，分别写清源码提交、安装或部署证据和未验收项。单独验证应用内记录是否收到网站回执。

| 端 | 本轮源码 | 已验证 | 尚待核对 |
|---|---|---|---|
| Apple Watch Series 10 | [`8a6b6c7`](https://github.com/tomqiang/ai-chatbot-mvp/commit/8a6b6c7) | watchOS 27.3.1，签名覆盖真表、HealthKit 保留，覆盖安装后原记录仍在，启动和进程检查通过 | 新版真实挥杆后首屏手速、降腕与结束手感 |
| iPhone 17 | `8a6b6c7` | iOS 27.3.1，已有安装覆盖更新，原记录仍在，启动和进程检查通过 | 本人确认单条绑定后，核对手机与手表状态、断网重试 |
| 网站 | [`5a71fb2`](https://github.com/tomqiang/ai-chatbot-mvp/commit/5a71fb2) | 本地报告、网站构建与隔离 Redis 测试通过。接收接口沿用 `01bcbb3`，本轮无 API 或数据库变更 | 网页已纳入本轮主线合并，实际部署结果以 GitHub 的 Vercel 状态为准。未代替用户写入生产账号 |

**同步问题的原因**　真表和手机上找到了同一场已完成练习。运动开始时没有账号归属，后来手机登录并开启网站同步，旧记录仍是访客记录。手表到手机的传输已成功。访客记录不能自动认领。用该记录的临时副本、虚拟账号在本机执行 Swift `Upload` 编码和网站 `Session` 校验，两端格式兼容。没有将真实样本或识别结果存入仓库。

**新版路径**

- 练习场每批检测到挥杆后立即落盘。首屏「结束并保存」走既有停止采样、回顾、健康保存、本机落盘和传输流程。仍可从运动控制进入旧回顾流程。调整球数、目标和详细数据移到次级操作。正式下场继续单独确认成绩。
- 手表显示当前杆的估算手速，缺测会提示。手机和新版网页显示最近有效估算与逐杆明细，区分试挥、击球与缺测。手动补球不产生手速，同杆平均仍需 10 个有效击球读数。未测量球速。网页重新获得焦点时刷新手表记录。
- 手机保留「今天、记录、设置」。手表配置、资料更新和实验文件位于「设置 → 手表连接与资料更新」。访客场次进入记录详情，点击「仅同步这条记录到网站」，核对账号并确认。保留原 UUID，递增修订号。手机收到匹配回执后才显示「已同步到网站」，此版本的球场日记底部有「手表记录」。故障处理见[同步契约](apple-watch-sync.md)。

**回归证据**　macOS Swift 核心 86 项通过。42、46 毫米模拟器各通过 `testGolfRange` 与 `testScorecard`，共 4 次。先前小屏纠错控件滚出首屏，已改到原位置展开，历史定位使用按钮避免同名列表行。网站 `watch.test.ts` 与 `watch-report.test.ts` 共 11 项通过，使用隔离 Redis，无跳过。TypeScript、Next lint、生产构建通过。未重跑其他运动的完整 UI 和网站全套测试。模拟器用手动补球验证保存，实际识别率仍待标注。

## 2026 年 12 月 28 日晚 · Series 10 真机安装与启动成功

本次基于 `43d3194` 构建，应用源码与 `2a9c422` 相同。没有改应用代码，也没有重装手机端。下面记录本轮真机检查，前一轮的配对阻塞已解决。

1. 在 Xcode 27.3 的 Device Hub 打开 Pair Nearby Device。本人在表上开启开发者模式后，Mac 过了一段时间才发现 Series 10。`devicectl` 确认 watchOS 27.3.1、实体设备、局域网连接、已配对和开发者模式已开启。iPhone 17 通过 USB 连接，手机端已安装。
2. 核对发现原手表描述文件不包含这块表。用手机已有的 Personal Team、真实 watchOS 目的地和自动签名重新构建 `BubuSportsWatch` Debug。构建成功，严格签名校验通过，新描述文件包含目标手表和 HealthKit 权限。手表描述文件有效期到 **2027 年 1 月 4 日约 21:52（太平洋时间）**。到期前用同一团队和标识符覆盖安装，不要先删 App。
3. `devicectl device install app` 成功，按 Bundle ID 查询确认已安装。第一次启动命令将 `--device` 放在应用标识符之后，命令行解析失败。调整参数顺序后启动成功，启动后两次进程查询都找到了 `BubuSportsWatch`，第二次距启动已超过 20 秒。复现见[安装指南](apple-watch-setup.md#watch-install)。
4. 尚未目视核对首页、独立重开或开始训练。HealthKit 授权与读写、降腕后台、传感器、续航、手表到手机的记录传输、真实账号同步均待实测。没有在本轮重跑模拟器或网站测试。

## 2026 年 12 月 28 日晚 · Mac 编译、测试和第一次装到 iPhone

下表来自 Claude 的实测交接记录。被测版本为 [`2a9c422`](https://github.com/tomqiang/ai-chatbot-mvp/commit/2a9c422)，环境为 macOS 27.3.1、Xcode 27.3、watchOS 27.3 模拟器，真机为 iPhone 17（iOS 27.3.1）。该轮没有改源码。本次整理文档时另外核对了 Git 历史、测试定义和设备列表，没有重跑表内测试。

| 项目 | 结果与证据边界 |
|---|---|
| macOS 上的 `swift test` | 84 项全过 |
| Series 12 模拟器的手表界面测试 | 42 和 46 毫米各 8 项全过 |
| iPhone 与手表的设备构建 | 免费 Personal Team 自动签名通过，手表仍待实际安装 |
| iPhone 17 安装与启动 | 安装成功，启动后观察了 21 秒，仍在运行，未查到崩溃日志。尚未逐页操作 |
| iPhone 模拟器核心测试 | `23cddc8` 上 84 项通过。`2a9c422` 的核心测试只在 macOS 上执行 |
| 网站 | 未登录请求 `/api/watch/bootstrap` 返回 401。登录、上传和页面显示仍待验证 |

**已修好的问题**　`6e0a7ff` 和 `23cddc8` 在 42 毫米上跑 `testMissedClimbAndWrongGuess` 时找不到「补一次」。`2a9c422` 调整了大数字、按钮布局和抱石提问位置。保留[这条回归用例](../apple/UITests/WatchUITests.swift)，改布局时继续测两种尺寸。

### 签名和安装经验

- 这次手表签名和描述文件都有 `com.apple.developer.healthkit`。保留 HealthKit、后台模式和现有两个 Bundle ID。团队只在本机指定，不写回工程。
- 用 `generic/platform=iOS` 构建时，新接入的手机没有进入描述文件。改用真实目的地并允许注册后成功。以下命令仅在需要重新登记或签名时运行，从仓库根目录执行，变量由本人在本机设置。它只构建，不执行安装。
- 按这次记录，免费团队登记设备有数量限制，描述文件有效期 7 天，预计在 **2027 年 1 月 4 日晚**到期。以实际描述文件为准。到期后用原团队和标识符覆盖安装，避免删除本机记录。首次启动若受阻，在 iPhone「设置 → 通用 → VPN 与设备管理」核对并信任自己的证书。详见[安装步骤](apple-watch-setup.md)。

```sh
xcodebuild -project apple/BubuSports.xcodeproj -scheme BubuSports \
  -destination "id=${DEVICE_UDID:?}" -allowProvisioningUpdates \
  -allowProvisioningDeviceRegistration \
  DEVELOPMENT_TEAM="${DEVELOPMENT_TEAM:?}" CODE_SIGN_STYLE=Automatic build
```

### 初次配对受阻（当晚已解决）

手表更新后，「设置 → 隐私与安全性」里没有开发者模式。Claude 在 Xcode 和 `xcrun devicectl list devices` 中没有发现真手表，原因待查。本次复查显示 iPhone 17 已连接且开发者模式开启，列表中的两块表对应 Series 12 的 42 和 46 毫米模拟器，没有 Series 10。`BubuSportsWatch` 的运行目标中也只有通用 watchOS 占位项和模拟器。Device Hub 的 Pair Nearby Device 窗口已能进入 Waiting to pair。本机已有的 iPhone 构建内嵌了手表 App。两端签名校验通过，团队和配套标识匹配，手机描述文件覆盖了 iPhone 17。手表描述文件有一个设备条目，但 Series 10 未被发现，无法核对是否匹配。以真表作为运行目标再核对自动签名。没有真表上的 HealthKit 读写、采样、降腕后台或续航结果。

## 2026 年 12 月 28 日 · 已有实现与分支关系

| 提交 | 接手时已经有的功能 |
|---|---|
| `4e7f0d4` 至 `954f717` | 原生双目标、离线训练、健康会话、传感器实验室、四项运动、手机修订、网站授权和去重。[首版报告与旧截图](apple-watch-roadmap.md)保留当时的验证结果 |
| `fbaf7b7` 至 `51b0851` | 缓坡、停顿和缺样处理，坏文件隔离，恢复时保留累计量，传感器时间修正，抱石抬手与连点处理，后台定位与提醒，网页改数后允许新滑雪场次 |
| `d9a84ca` 至 `530f8af` | 抱石自动发现尝试，滑雪自动计趟，练习场计球，健康摘要，高度曲线，山顶等候、锁屏和结束提醒 |
| `6e0a7ff` 至 `4c3de1b` | 移除睡眠读取，加入可选的心率和运动摘要同步、手机报告、网站四页的手表记录 |
| `01bcbb3` 与 `2a9c422` | `main` 的合并提交 `01bcbb3` 已包含 `4c3de1b` 及以前的代码。开发分支从 `4c3de1b` 继续到小屏修复 `2a9c422`。接手时别从旧首版重新开发，也无需重做网站合并 |

<a id="next"></a>
## 下一步和验收条件

1. **核对一场真实同步。** 先在手机查看归属，只有本人确认后才上传访客场次。检查网站回执、球场日记首页地图下方或右栏的手表记录、重复传输后的场数。不要把个人挥杆、心率、设备号或账号写进日志。
2. **先做一条不上传的短记录。** 网站同步保持关闭。允许保存到苹果健康后，做 3 分钟轻量健身，手记两组，暂停 20 秒再继续。核对手表本机记录、健康 App 和 iPhone 各只有一场，有效时长扣除暂停。再试手机离线后重连，重传同一条不应多一场。顺便检查手机今天、记录和设置三页。
3. **单独验证账号链路。** 在手机登录，等账号配置到表，再开始一场新的短训练。访客记录不会自动归给后来登录的人。只有本人同意写入真实账号后才打开网站同步。检查手机收到正确版本的回执、对应网站页面只增加一次、重试不重复。先查旧记录，遇到冲突保留本机副本。其余项目在各自有真实记录后逐项核对。
4. **优先实测滑雪和抱石。** 先滑 5 趟、自然攀爬 10 次，记录误报和漏报。扩大到至少 20 趟和 30 次再评估。滑雪目标为分段正确率 ≥90%、总垂降误差 ≤10%。抱石同时报可测比例与有效样本的高度绝对误差中位数，目标 ≤0.5 米。不要刻意摔落。调参和验收使用不同日期或不同人的样本。高尔夫与健身优先处理丢数据问题。精度和续航表见[测试手册](apple-watch-testing.md)。

**不依赖真表的开发任务**（建议，尚未验证）

- 先写账号切换与中断恢复的测试。`Store.recover()` 当前选最近未完成的记录，`LinkManager.visible` 对已完成历史按账号过滤。模拟 A 录制中断、手机切到 B、手表重启、A 再登录，检查能否看见其他人的内容。要求不泄露、不改归属、不丢原件，访客也不能自动绑定。先复现再决定要改哪一层。
- 给 `Upload` 和站点解析器增加共用的匿名样例，覆盖旧版缺字段、未确认挥杆、空心率、迟到回执、断网重试与删除后重传。已有用例先检索再补缺口。保持 Swift 和 TypeScript 的报告数值一致。
- 等实测有依据再改识别阈值。视频联动需实机验收。球洞距离、自动力量计次、复杂地图和表盘组件留待后续评估。球场中心坐标无法用来推算到果岭的距离。

<a id="code"></a>
## 代码入口和必须保留的行为

一款中文手表应用服务四项运动。运动时尽量少点按，让用户离开手机也能记录。手机负责授权、核对和修订。网站沿用原有日记和运动教练数据源。

| 要改的部分 | 先看这里 | 容易出错的地方 |
|---|---|---|
| 手表界面和训练 | [WatchApp](../apple/Watch/WatchApp.swift)、[Live](../apple/Watch/Live.swift)、[Recorder](../apple/Watch/Recorder.swift)、[Health](../apple/Watch/Health.swift) | 先落盘，手动操作和约 5 秒一次的检查点都要保存。回顾时停止采样。手机重传不能再次写入健康训练 |
| 记录和恢复 | [Workout](../apple/Shared/Workout.swift)、[Store](../apple/Shared/Store.swift) | `phase` 与 `delivery` 分开。开始时固定 UUID、日期和时区，滑雪沿用西雅图日历。保留损坏原件，缺测留空。改 Codable 枚举的中文原始值前先做旧记录兼容测试 |
| 识别与回放 | [Sensors](../apple/Watch/Sensors.swift)、[Detection](../apple/Shared/Detection.swift)、[Curve](../apple/Shared/Curve.swift)、[Lab](../apple/Shared/Lab.swift)、[Range](../apple/Shared/Range.swift) | 区分日常高度曲线和 Debug 原始实验文件。实验需手动传输。重算方法见[传感器说明](apple-watch-sensors.md)与[算法说明](apple-watch-algorithms.md) |
| 两端接力 | [Link](../apple/Bridge/Link.swift)、[PhoneApp](../apple/Phone/PhoneApp.swift) | 配置用 `updateApplicationContext`，记录用 `transferFile`，落盘后用 `transferUserInfo` 回执。手机修订增加版本，手表保留原明细，旧回执不能覆盖新状态 |
| 登录与上传 | [Account](../apple/Phone/Account.swift)、[Upload](../apple/Shared/Upload.swift)、[授权页](../app/watch/connect/page.tsx)、[auth](../features/watch/auth.ts) | 手机指向正式域名。令牌只在手机钥匙串，服务端从凭证确定用户。只发已完成且归属匹配的摘要，禁止直接序列化整个 Workout |
| 落库与页面 | [接口](../app/api/watch)、[model](../features/watch/model.ts)、[save](../features/watch/save.ts)、[details](../features/watch/details.ts)、[WatchReports](../features/watch/components/WatchReports.tsx) | Redis 事务把回执和原日记一起更新。相同用户、UUID、版本和内容重试只返回原回执。旧版本或同版不同内容要提示冲突。网页详情使用网页登录身份 |
| 两套报告 | [手机详情](../apple/Phone/ReportView.swift)、[Swift 报告](../apple/Shared/Report.swift)、[站点报告](../features/watch/report.ts) | 同改两边，并用[Swift 用例](../apple/Tests/ReportTests.swift)与[网站用例](../tests/watch-report.test.ts)核对同一组数字 |

**四个回归场景**

- [滑雪](../apple/Watch/Ski.swift)同日两场 8 趟和 4 趟，首场改为 7 趟后合计应为 11。网页手改后，旧场修订需核对，新场仍可累加。保留网页笔记和照片。
- [抱石](../apple/Watch/Climbing.swift)需要本人选结果。没选的不上传，失败缺岩点或原因时先留在健身记录，补齐后不能重复写入磕线。
- [高尔夫](../apple/Watch/Golf.swift)练习场只有「已击球」计球。下场成绩按单独确认的记分卡计算，9 或 18 洞未填全时不生成正式总分。
- [健身](../apple/Watch/Strength.swift)按动作与重量单位分组，整场时长只计一次。核对表冠操作和降腕后的休息提醒。

**数据边界**　网站同步默认关闭。开启后可传心率汇总、区间、静息心率、心率变异和主观强度。逐秒心率、轨迹、原始实验文件和高度曲线留在设备。睡眠已移除。心率明细不进入运动教练。字段、冲突和删除语义见[同步契约](apple-watch-sync.md)。

<a id="checks"></a>
## 接手、验证和提交

先检查本地修改。工作区干净后再切分支和快进。若远端又有新提交，先读增量，保留他人的工作。

```sh
git status --short --branch
git fetch origin
git switch main
git pull --ff-only origin main
git log -6 --oneline
git status --short --branch
```

按改动范围运行[测试手册](apple-watch-testing.md)对应命令。共享逻辑从 `swift test --package-path apple` 开始。界面改动跑两种尺寸的 WatchUITests。改上传或网站时先看[同步测试](../tests/watch.test.ts)，按手册启用隔离 Redis，再跑网站测试、类型检查、lint 和构建。核对跳过项。模拟器通过不能证明真实精度或后台表现。

提交前用 `git diff --cached --check` 和 `git diff --cached --stat` 检查范围。网站和两端应用以 `main` 为准。独立改动可以用从最新主线创建的短期分支，测试后合回。每次推送都更新本日志，核对远端提交、Vercel 状态和真机所装版本。GitHub 推送不会自动重装两端应用。生产账号写入需本人同意。

**以后在最上方追加日志**　每次写明日期、被测提交、改动与原因、环境、实际运行结果、跳过项、阻塞点和下一步验收标准。不要写邮箱、团队 ID、设备号、密钥或个人运动数据。
