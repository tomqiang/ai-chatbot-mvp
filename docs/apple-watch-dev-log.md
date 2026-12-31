# 布布骑士运动 · 开发交接日志

**从 `main` 接手网站、iPhone 和 Apple Watch。** 在[产品评审与开发待办](apple-watch-review.md)核对任务优先级和状态，再按下方日志确认已验证的范围。保留手机和手表原有数据。

[接手先看这里](#next) · [代码入口](#code) · [测试与提交](#checks) · [安装指南](apple-watch-setup.md) · [真机测试表](apple-watch-testing.md)

## 2026 年 12 月 31 日凌晨 · 网站的健身记录多了「滑雪」一项，手表接口没变

- 健身记录可以直接记滑雪，旧的滑雪记录也归成单独一项。**数据库里那条仍是 `sport: gym`、`exercise: 滑雪`、`session: true`**，`apple/` 没动，`/api/watch/*` 收的和回的都和以前一样。`features/watch` 只改了 `history.ts` 的一个类型。
- 趟数、难度、落差仍只存在滑雪日记里，一天一份。读写规则见[滑雪写进健身记录](sports-coach.md#滑雪写进健身记录)。
- `listEntries` 现在把滑雪读成 `sport: ski`。`features/watch` 里要按原样比对的，继续直接读 Redis，或者用 `listStored`。
- 手记过再传手表，趟数仍会相加，见 [R16](apple-watch-review.md#r16)，没有改，还是等 Tom 说。
- 测试：`tests/workout-ski.test.ts`，三处来源的部分要隔离 Redis，已加进 `checks.yml`。

<a id="lost-ski-day"></a>
## 2026 年 12 月 30 日夜 · 第一次真滑，手表一场都没记下来

Tom 滑了一整场，手表没有记录。这一条只有排查和待办，**`main` 上的应用代码没有改，设备没有重装。** 读的是 `0d760b4` 的代码，没有在他的手表上确认过。

- **推断的原因**　「保存到苹果健康」和「定位测速」默认都关，放下手腕后 watchOS 停下应用，见 [R10](apple-watch-review.md#r10)。另一种可能是那场没有按到「保存记录」，见 [R15](apple-watch-review.md#r15)。
- **轨迹重放**　用同一天手机 GPS 的高度重放计趟规则（移植成 Python，不是 Swift 本身）。高度连续时数到 7 趟，和 Slopes 一样。假设应用每 5 分钟只醒 15 秒，一趟也数不到。漏记更像是应用被停下，不像阈值的问题。这仍是推断，明细和没验证的部分见 [R10](apple-watch-review.md#r10)。原文件和轨迹不进仓库。
- **把其他坑过了一遍**　R10 到 R22 都写进了[评审待办表](apple-watch-review.md)，每条有文件、改法和验收。逐条对过代码。「系统分段会把同一趟算两次」不成立，但短坡会多算，见 [R19](apple-watch-review.md#r19)。R17、R18、R20 是核对时新发现的。
- **没完成的代码**　分支 `claude/watch-health-default`，提交 `f5b63a0`，从 `0d760b4` 开始。**没编译，没测过，不能直接合。** 可以拿来改，也可以不用。
  - 写了：四项默认打开和旧设置改开一次，失败、被拒、中断、被占用几种情况的说法，继续时重开会话，睡过去的时间累计，提醒的新规则，测试用的假健康训练。主要在新文件 `apple/Shared/Background.swift`，还有 `Recorder`、`Health`、`Quiet`、`Reminder`、`Sensors`、`Workout`。
  - 没写：首屏的「会漏记」提示还没有接到任何界面，开始页的说明没改，`QuietTests` 里两项旧断言会不过，新测试一项都没有。R14 和 R19 没动。R15 的 5 分钟提醒已经写进这个分支，但 Tom 还没同意，要用这个分支得先问他或者去掉。

<a id="watch-files"></a>
### 先读手表上的文件，确认是哪种原因

只读，不删，不改，不卸载应用。手表解锁戴着，和 Mac 在同一个 Wi-Fi。文件里有个人记录，只放在本机临时文件夹，看完删掉，不要提交到仓库，也不要把内容贴进日志。命令没有在真表上跑过，参数对不上时先看 `xcrun devicectl device copy from --help`。

```sh
PEEK="$(mktemp -d)"
xcrun devicectl device copy from --device "${WATCH_UDID:?}" \
  --domain-type appDataContainer --domain-identifier com.bubuqishi.sports.watchkitapp \
  --source "Library/Application Support/Sports" --destination "$PEEK"
```

要看 12 月 30 日的 `.workout`、同名的 `.curve`，以及结尾是 `ski.prefs` 的设置文件。前两种用下面这段汇总，参数是放着这些文件的文件夹。它已用编造的文件跑通。

```python
import json,struct,sys,glob,os
from datetime import datetime
d=sys.argv[1]
t=lambda s: datetime.fromtimestamp(s).strftime('%m-%d %H:%M:%S') if s else None
for f in sorted(glob.glob(d+'/*.workout')):
    try: w=json.load(open(f))
    except Exception: print('读不出来',os.path.basename(f)); continue
    o=w['options']
    print(w['sport'],t(w['started']),w['phase'],'最后检查点',t(w['checkpoint']),'计时',round(w['active']/60),'分',
          '| 健康',o['health'],'定位',o['gps'],'识别',o['detect'],
          '| 健康写入',bool(w.get('healthID')),w.get('healthNote'),
          '| 趟',len(w['runs']),'尝试',len(w['attempts']),'挥杆',len(w['swings']))
    c=f[:-8]+'.curve'
    if os.path.exists(c):
        b=open(c,'rb').read(); start=struct.unpack_from('<d',b,4)[0]
        p=[struct.unpack_from('<5f',b,12+i*20) for i in range((len(b)-12)//20)]
        h=[x[0] for x in p if x[1]==0]
        gaps=[(a,b2-a) for a,b2 in zip(h,h[1:]) if b2-a>30]
        print('   高度点',len(h),'| 超过 30 秒的空档',len(gaps),'共',round(sum(g for _,g in gaps)/60),'分',
              [(t(start+a)[6:],round(g/60,1)) for a,g in gaps[:12]])
```

| 看到的 | 说明 |
|---|---|
| 没有那天的 `.workout` | 那场没有开始成功，或开始后又放弃了 |
| `recording`、`paused`、`interrupted` 或 `reviewing` | 没有走到「保存记录」，见 R15。原件还在，可以在手表上打开继续并保存 |
| `completed`，健康和定位都是 `False`，曲线有很多长空档 | R10 成立，放下手腕后停了 |
| `completed`，健康是 `True`，但没有健康写入 | 健康训练没开成或断了，看后面的说明文字，见 R11 |
| 曲线里没有高度点 | 「动作与健身」没有允许，见 R18 |
| 曲线连续，高度点很多，趟是 0 | 是识别的问题，保留这条曲线，用 `Curve.recount` 重算 |

读的时候也记下最后检查点的时间，能看出应用停在什么时候。那天有没有收到「45 分钟没滑了」的通知，也值得问 Tom 一句，见 R13。

<a id="build-5"></a>
## 2026 年 12 月 30 日 · 手表图标刷新排查

[源码 `b85fa03`](https://github.com/tomqiang/ai-chatbot-mvp/commit/b85fa03) 对应 **版本 0.1 · 构建 5**。构建 4 更新后，用户在手表 App 网格和表盘上都仍看到旧图。两处需要分开验收。

- **资源**　检查构建 3 和 4 手表签名包，资源数据不同，但都沿用 AppIcon 和 Peak.png。构建 5 将手表资源改名为 KnightIcon 和 BubuKnight.png，手机仍为 AppIcon 和 Peak.png。[导入脚本](../apple/Icon.swift)同步的两张小熊图逐字节一致。全新编译后检查手表 Info.plist、Assets.car 及 SportsFace 扩展，均指向新资源。
- **表盘**　保留现有 SportsFace 标识和静态时间线。[手表 App](../apple/Watch/WatchApp.swift) 每次更新后第一次进入前台请求刷新一次，避免每次抬腕发请求。42 和 46 毫米模拟器的刷新标记都读到 5，只表示调用已执行。两种手表和手机模拟器的版本测试均通过，未重跑运动全套。
- **真机**　两端从构建 4 覆盖到 5，原有运动文件名、大小和训练文件修改时间一致。手表验证新版进程正常，系统仅列出一份同名应用。手机安装成功，锁屏阻止自动启动。用户在构建 5 启动后反馈两处还是旧图标，原因未定。保留应用数据和备份，不能用卸载来排障。

<a id="build-4"></a>
## 2026 年 12 月 30 日 · 吐舌头的布布骑士图标

[源码 `9aef623`](https://github.com/tomqiang/ai-chatbot-mvp/commit/9aef623) 对应 **版本 0.1 · 构建 4**。在手机 App「设置」底部和手表运动列表底部核对。

- **图标**　iPhone 和手表的 `Peak.png` 采用同一张已选小熊图，两个 1024 × 1024 RGB 文件逐字节一致。[导入脚本](../apple/Icon.swift)在仓库根目录运行 `swift apple/Icon.swift` 默认以手机版为准，同步手表图标。传入新的不透明正方形 PNG 路径可更新两端。保留原文件名，避免破坏资源引用。
- **表盘**　[SportsFace](../apple/Widget/SportsWidget.swift) 复用手表图标，彩色模式显示圆形小熊，行内和单色模式去除蓝底与深色线条，保留五官。换图或改色后要复查单色遮罩。沿用构建 3 的组件标识和点按入口，不改个人表盘布局。
- **检查**　已校验两个 App 和两项扩展的签名。iPhone、42 和 46 毫米模拟器的 `testAppVersion` 各一项通过。用签名包中的资源预览了圆形裁切和单色图形。未在真实表盘上目视验证或点按，未重跑全部运动测试。
- **真机**　iPhone 17 与 Series 10 都从构建 3 原地覆盖至构建 4，系统返回两端均为 0.1 构建 4。覆盖前后 Sports 目录文件名和大小相同，训练文件修改时间未变。解锁后验证两端均从新安装路径启动且进程持续运行。启动后原有文件均在，两端 .workout 大小和修改时间仍一致。手机 .history 文件大小变化，与[前台刷新](../apple/Phone/PhoneApp.swift)行为相符，未核对历史内容或线上同步结果。未卸载，未读取运动内容，未改动同步和备份功能。

<a id="build-3"></a>
## 2026 年 12 月 29 日夜 · 表盘入口和两台真机更新

[应用源码 `2119ce4`](https://github.com/tomqiang/ai-chatbot-mvp/commit/2119ce4) 对应 **版本 0.1 · 构建 3**。在 iPhone「设置」页底部和手表运动列表底部核对。构建 2 留下的手表安装问题已解决。

- **表盘入口**　新增 watchOS WidgetKit 扩展 SportsFace，和 iPhone 实时活动共用[组件源码](../apple/Widget/SportsWidget.swift)及扩展配置，按平台分别编译。圆形、角落、行内和矩形位置都声明支持。使用静态时间线，点击由系统打开手表应用，不自动开始训练。没有改动数据、同步或备份。
- **真机**　重连后 Series 10 仍为构建 1，先覆盖安装构建 2 并启动。随后将 Series 10 和 iPhone 17 都从构建 2 覆盖安装至构建 3。已校验两个应用和两项扩展签名，保留手表 HealthKit。两台设备均回报 0.1 构建 3，启动路径和进程核对通过。更新前、更新后和启动后，两端本机 Sports 目录的文件名、大小及训练文件修改时间一致，未读取内容。
- **模拟器**　iPhone、42 和 46 毫米手表的 `testAppVersion` 各 1 项通过，两种手表的安装包都包含构建 3 的 SportsFace。构建 3 未重跑构建 2 的五组完整测试。
- **仍需实测**　[在支持复杂功能的表盘上](https://support.apple.com/zh-sg/guide/watch/apd8d0b9c582/watchos)长按 → 编辑 → 左滑至复杂功能 → 选位置 → 布布骑士运动 → 按表冠保存，检查图标和点按启动。iPhone 若主屏幕没图标，从 [App 资源库](https://support.apple.com/zh-cn/guide/iphone/iph87abad19a/ios)长按应用拖回。未操作个人主屏幕或表盘布局，未新建训练验证同步。

<a id="build-2"></a>
## 2026 年 12 月 29 日晚 · 在手机和手表上核对版本

[应用源码 `e09af79`](https://github.com/tomqiang/ai-chatbot-mvp/commit/e09af79) 对应 **版本 0.1 · 构建 2**。在 iPhone 的布布骑士「设置」底部、Apple Watch 的布布骑士运动列表底部查看。上一个构建 1 没有这一行。

- [共用视图](../apple/Bridge/Summary.swift)从各自应用包读取 `CFBundleShortVersionString` 和 `CFBundleVersion`。显示的是已安装版本，不依赖手机传值或网站同步。未改动运动数据、同步和备份逻辑。
- **以后发新版**　每次向设备交付不同的应用代码时，手动递增 [Xcode 工程](../apple/BubuSports.xcodeproj/project.pbxproj) 中 Debug、Release 的 `CURRENT_PROJECT_VERSION`，保持手机、手表和实时活动扩展一致。仅改文档、网站或给相同代码续签时可沿用原号。日志记录对应源码和两端实测版本。
- **测试**　两端新增 `testAppVersion`。最初 42 毫米全套测试发现增加页尾后，整页滑动会越过「健身」。运动入口统一用短拖动找到完整按钮，重新跑两种尺寸。最终 Swift 115 项、SportsTests 113 项、PhoneUITests 12 项、42 和 46 毫米 WatchUITests 各 13 项全过。模拟器截图中版本行完整可见。

**真机状态**

- iPhone 17 用原签名覆盖安装，系统报告由 0.1 构建 1 升为 0.1 构建 2。安装前后本机 Sports 文件名、大小和训练文件修改时间一致。锁屏阻止从 Mac 启动，真机界面待核对。
- Series 10 的手表应用已随手机包编译并通过签名检查，保留 HealthKit 权限。Mac 无线连接超时，未能直接更新或确认手表当前版本。上次实测为构建 1。重新连接后先查询手表实际版本，若已随手机更新到构建 2 则直接验证，否则保留原数据覆盖安装，再核对启动和文件。

<a id="r8-devices"></a>
## 2026 年 12 月 29 日晚 · iPhone 和 Apple Watch 真机更新

从 [`8fe1837`](https://github.com/tomqiang/ai-chatbot-mvp/commit/8fe1837) 编译，应用代码与 `5c12ddd` 相同。用 Xcode 27.3 沿用原签名团队和应用标识，保留手表 HealthKit 权限。当前开发描述文件预计 2027 年 1 月 5 日到期（UTC），续签时仍需覆盖安装，不要卸载。

- iPhone 17（iOS 27.3.1，有线）和 Series 10（watchOS 27.3.1，无线）均覆盖安装成功。启动后核对了两端的进程路径和应用标识，确认运行的是新安装包。
- 安装前、安装后和启动后比对两端本机 Sports 目录，原有文件名、大小均一致，训练文件修改时间也未变化。只核对文件信息，未读取内容，未改动备份功能。
- 这次未在真机界面逐条核对历史，也未新建训练测试传感器、健康写入或网站同步。下一步按[真机测试表](apple-watch-testing.md)验收。

<a id="r8-navigation"></a>
## 2026 年 12 月 29 日 · R8 单场页返回、练习场首屏和大字号

从 `ffced06` 接手，界面和测试见 [`e2cc30f`](https://github.com/tomqiang/ai-chatbot-mvp/commit/e2cc30f)，手表修正模式补丁见 [`5c12ddd`](https://github.com/tomqiang/ai-chatbot-mvp/commit/5c12ddd)。保留 Tom 已选的球数大字、单次保存和三个手机入口。

1. **手机返回**　[网页跳转](../apple/Phone/SportsBrowser.swift)原来由标签页根部持有，会替换已打开的单场页。现在根页面、[单场页](../apple/Phone/PhoneApp.swift)和[对比页](../apple/Phone/LatestCard.swift)各自持有网页目标，都挂在列表行外。保留登录复用、系统侧滑和网页关闭后的刷新。以后若在新详情页使用 `SportsLink`，在该页面也挂 `.sportsDestination()`。
2. **小表滚动**　[手表测试](../apple/UITests/WatchUITests.swift)在「再来练习场」出现后改用短距离拖动，抬手前停一下。每次都检查「高尔夫」是否完整可点。运动顺序没有变。
3. **练习场首屏**　[练习场](../apple/Watch/RangeView.swift)将「结束并保存」留在首屏，下滑后才出现「修正球数」。初版截图里仍有按钮边缘露在翻页圆点下，补足底部留白后，原来的大幅滑动又会跳过修正入口。测试也改用短拖动找它。展开或收起修正时回到顶部，检查加 10、减 1、保存 9 球及历史。
4. **手机大字号**　[三个入口](../apple/Phone/ReportView.swift)共用随字号缩放的图标高度，横排以最高项为准，辅助字号仍竖排。[手机测试](../apple/PhoneUITests/HomeUITests.swift)在 XXXL 检查高度和顶部相差不超过 0.5 点。逐杆录像、挥杆分析、球场日记分别打开后返回单场页。新增测试从「看差在哪」经「去网站修改」返回，再进单场打开「打开网站记录」，左边缘右滑回单场，继续逐层返回。

**截图复查**　第一轮全过后发现 46 毫米的「收起修正」仍贴着翻页圆点。`5c12ddd` 只在展开修正时复用紧凑字号，同时检查按钮底边与屏幕底部至少留 8 点，正常练习的字号不变。

| 最终复跑，源码 `5c12ddd` | 结果 |
|---|---|
| BubuSports，通用 iOS 模拟器 | 编译成功 |
| macOS `swift test` | 115 项全过 |
| iPhone SportsTests | 113 项全过 |
| iPhone PhoneUITests | 11 项全过，含新增的对比页及嵌套单场返回 |
| 42 毫米 WatchUITests | 12 项全过，含 testGolfRange、testRangeReadings |
| 46 毫米 WatchUITests | 12 项全过，含修正模式底边检查 |

**验证范围**　Xcode 27.3，iPhone 18 Pro 与 Apple Watch Series 12 模拟器，系统均为 27.3。手机界面用模拟账号和离线占位页检查原生导航，手表用模拟动作检查布局。没有重装真机，没有验证正式网页登录、传感器精度或生产回执。没有修改存储、同步协议、网站、备份或用户数据。

## 2026 年 12 月 29 日 · R7 手机部分和 R8 界面合进 `main`，带着 3 项没过的界面测试

Tom 决定先合，剩下的由 ChatGPT 接着修。合的是 `claude/r8-watch-phone` 的 `7e03af0`。**两台设备没有重装，还是旧版。**

**Mac 上测 `7e03af0` 的结果**　这一轮中途停了。

| 检查 | 结果 |
|---|---|
| 编译 BubuSports | 成功 |
| `swift test` | 115 项全过 |
| 手表界面测试，46 毫米 | 12 项全过 |
| 手表界面测试，42 毫米 | 12 项里 2 项没过 |
| 手机界面测试 | 10 项里 1 项没过 |
| SportsTests | 这一轮没有看到结果，不算通过。上一轮 `34f9006` 是 113 项全过 |

GitHub 上网站、隔离 Redis、Swift 核心和应用编译四样都过了。

**没过的 3 项**　第 3 项是真的功能问题，前两项原因没查明。

1. `testGolfRange`，42 毫米，`WatchUITests.swift:115`，「首页滚下去也找不到高尔夫」。测试已经先滚过了。
2. `testRangeReadings`，42 毫米，`WatchUITests.swift:35`，「找不到按钮 高尔夫」。推测和第 1 项是同一件事：顶上有「再来练习场」时，「高尔夫」不在屏幕里。要先用手在 42 毫米模拟器上确认它滚得出来、点得到，分清是测试还是界面的问题。
3. `testGolfSessionLeadsToFilmsAnalysisAndDiary`，`HomeUITests.swift:112`。从单场页打开「挥杆分析」再返回，5 秒内没看到「逐杆录像」，重跑 3 次都一样。**Mac 的录像已确认是功能问题，不是测试写法：** 从高尔夫单场页点「挥杆分析」，按返回直接回到首页，没有回单场页。原因是推测：网页的跳转挂在 [SportsStack](../apple/Phone/SportsBrowser.swift) 的最外层。「球场日记」用同一个跳转，很可能一样，还没测到。

另外，练习场首屏的「修正球数」贴着屏幕底边、被翻页圆点压住，还没有改。

## 2026 年 12 月 29 日 · 手表和手机按选定的样子改，历史只问变了的

分支 `claude/r8-watch-phone`，从 `38da2d6` 开始，后来合进 `main`，见上一条。样子由 Tom 从图里选定，五处都是 A。

- **手表首页**　练过一次后，顶上多「再来练习场」，按上次的球杆和设置直接开始，写明传到手机还是未绑定账号。
- **练习场首屏**　大字是球数，下面一行是最近一杆的手速，试挥写「试挥不计球」。换了球杆，标题立刻跟着换，上一杆用的是别的杆会写出来。
- **结束并保存**　先存好再出现「已存好」页，写着存到哪了。转表冠才算打分，不转就不记。打分是同一场的第 2 版，见[同步契约](apple-watch-sync.md)。中断后的练习也能直接保存，这一点 R1 时已修，这次加了界面测试。
- **手机单场页**　高尔夫的大数字下面是逐杆录像、挥杆分析、球场日记三个入口，原来的录像入口并进去。
- **R7 手机部分**　刷新网站记录时带上已有的编号和版本，没变就只有一次请求。未同步的手机修改和冲突照原规则处理。
- **R5 样本**　两端共用一份编造的高尔夫样本，说法必须一样。

**实测**　Linux 核心 115 项，仍只有 `testWebKitSessionCookie` 在 Linux 上不过。真实 `Recorder.swift` 和 `Link.swift` 加替身 43 项检查通过，新增 12 项覆盖先存后打分、传输途中改版本、关掉页面、换账号和再来一场。网站样本测试 8 项通过，全部网站测试 591 项没有失败。GitHub 上用 Xcode 27 不签名编译 iPhone 和手表应用通过。**跳过**　模拟器界面测试、真机。

**Mac 第一轮，`34f9006`**　编译、`swift test` 115 项、SportsTests 113 项、PhoneUITests 9 项、46 毫米 WatchUITests 11 项全过。42 毫米 10 过 1 失败：`testGolfRange` 在首页找「高尔夫」没有滚动，是测试写法，不是功能。截图里 46 毫米「已存好」页的「好」下沿略超出屏幕，练习场首屏的「修正球数」被翻页圆点压住。

**之后改的**　测试先滚再找「高尔夫」。「已存好」页的球数字号小一号，给按钮让位。「修正球数」没有动，等截图再定。新增 `testRangeReadings`，用假手速拍击球、试挥、换杆后的长文字和已登录的「传到手机」。手机新增大字号测试，另外两个入口也点开，网页不联网，停在「暂时无法打开」。手机大字号这项在 GitHub 的模拟器上过了一次，其余没有跑过。

**该看的截图**　`golf`、`range-real`、`range-practice`、`range-other`、`range-saved`、`range-saved-account`、`range-rated`、`home-repeat`、`home-repeat-account`，手机上 `golf-session` 开头的几张。

## 2026 年 12 月 29 日 · 每次推送自动检查，真机和恢复备份的步骤

- **R9**　新增 [Checks](../.github/workflows/checks.yml)，三项各自独立：网站类型、规范、测试和构建；两个一次性 Redis 上的手表同步 19 项与备份恢复 9 项；一台 Mac 上的 Swift 核心 111 项，加上 iPhone 和手表应用不签名编译，用 Xcode 27。GitHub 的 Mac 有时排不到，等 15 分钟会自动取消，那不算测试没过，重跑就行。只读权限，没有密钥，不部署。原来的定时日记和备份补跑没有动。GitHub 上先在分支跑通才合。
- **R5、R6**　把[真机验收](apple-watch-testing.md)和[拿真备份练恢复](backup.md)写成逐步清单。都没有做，要本人的设备、账号和私钥。
- **跳过**　没有改应用和网站代码。模拟器界面测试没有放进自动检查。

## 2026 年 12 月 29 日 · R4 读取失败提示、同杆手速走势、明细按页读

只改网站，手机和手表应用不用更新。Tom 的决定：P0 到 P2 都做，测过就直接合；五处界面都用 A。

- **R4**　[WatchReports](../features/watch/components/WatchReports.tsx) 分清读得慢、确实没有、没连上网、没回应、网站出错和登录失效。能当场重试，网络恢复会自己再读。30 秒内回到页面不重复读。
- **R8 的 5A**　球场日记的手表记录顶上是[同一支杆的走势](../features/watch/components/ClubSpeeds.tsx)。每场一个点，只算 1 到 15 米/秒的击球读数，满 10 球才画，试挥不算。
- **R7 网站部分**　明细按页返回，查旧场次先看每场的摘要。历史接口多一种只问变化的问法。先量后改，数字在[评审文档](apple-watch-review.md#r7)。
- **备份**　新增一个键 `watch:{owner}:brief:1`，能从明细重算，已加进备份的跳过清单，备份测试里有这一条。原有键和格式不变，旧场次第一次读到时补摘要，不改原件。

**实测**　全套 583 项：580 项通过，跳过的 3 项用隔离 Redis 单独跑过。备份 9 项、类型检查、lint 和生产构建通过。新增 [watch-reading](../tests/watch-reading.test.ts) 6 项和 [watch-pages](../tests/watch-pages.test.ts) 1 项（243 场混合运动，翻到底一场不漏）。本机开发站加隔离 Redis，在 390 宽的浏览器里逐项试过断网、500、401、15 秒无回应、恢复、换杆和翻页，没有脚本报错。**跳过**　真实账号、线上数据、iPhone 内嵌网页。

## 2026 年 12 月 29 日 · R1、R2、R3 合进 `main`

`claude/r2-home-latest` 的 `b5774e6` 在 Mac 上全部通过后合入。Tom 的决定是「先修，再测，通过就合」。

| 项目 | 结果 |
|---|---|
| Mac，Xcode 27.3 | BubuSports 编译成功。核心 111 项、SportsTests 111 项、PhoneUITests 8 项、42 和 46 毫米 WatchUITests 各 10 项，0 失败 |
| 截图 | 默认到 `extra-extra-extra-large` 都是一行。「12 场待处理」在最大一档按预期移到问候语下面。最大辅助字号下手表图标在圆底里 |
| 启动 | 12 次没有白屏 |
| 网站，合并前 | 576 项：574 项通过，2 项另用隔离 Redis 跑过。类型检查和生产构建通过 |

**跳过**　真机、旁白、小屏 iPhone、真实账号上传、隔离服务器端到端、最大字号下的冲突和失败卡片。**两台设备没有重装**，要另外问 Tom。

## 2026 年 12 月 29 日 · 首页右上角在较大字号下不再折行（已在 Mac 复测）

`b313760` 在 Mac 上复测：核心 111 项、SportsTests 111 项、PhoneUITests 7 项、42 和 46 毫米手表 UI 各 10 项全过，编译成功。最大辅助字号的截图没有截断。**白屏找到了**：对照旧包 `c1a8590` 启动 11 次全有，`b313760` 启动 22 次没有，来自旧的白色启动底色。只测试，没有安装，没有合进 `main`。复测发现的问题在本次提交改掉，**改动还没有用 Xcode 编译**。

- **折行**　字号为 `extra-extra-extra-large` 时，「2 场待处理」折成两行。现在问候语和按钮在一行里都放得下才并排，放不下就把按钮移到下面，不再只看是不是辅助字号。
- **圆圈位置**　上一版让首尾两个圆圈贴到了卡片内容的边缘，那条日志写的「默认字号布局不变」不准确。已恢复原来的宽度。
- **手表图标**　最大字号下不再比圆底高。手表页改由首页记住是否打开，按钮换位置时不会连带关掉它。
- **测试**　新增 `testHeaderStaysOnOneLine`，从默认到 `extra-extra-extra-large` 四档各启动一次，检查按钮和日期都只占一行、没有超出屏幕，再打开手表页并返回。

**实测**　首页和卡片用替身查过类型，手机和界面测试文件解析通过。分支已并入最新 `main`（`5ceed72`，只改滑雪营业时间），两边没有改到同一个文件。并入后网站测试 576 项：574 项通过，跳过的 2 项用隔离 Redis 单独跑过（手表 12 项、备份 9 项全过），类型检查、lint 和生产构建通过。Linux 核心测试 111 项，仍只有 `testWebKitSessionCookie` 在 Linux 上不过。**跳过**　Xcode 编译、新用例、真机。

**下一步**　Mac 复测全过后合进 `main`，这是 Tom 12 月 29 日的决定。安装到手机和手表另外问。

## 2026 年 12 月 29 日 · 首页大字号、启动底色和 iPhone 界面测试（分支，已在 Mac 复测）

`claude/r2-home-latest` 的 `c1a8590` 先在 Mac 上测过，环境同下一条：核心 111 项、iPhone 18 Pro 模拟器 111 项、42 和 46 毫米手表 UI 各 10 项全过，BubuSports 编译成功。默认字号下各状态没有截断或重叠。登录后的截图用的是加了假账号的临时副本，不能证明真实上传。**没有安装到真机，没有合进 `main`。** 之后按发现的问题继续改，以下改动还没有用 Xcode 编译。

- **大字号**　卡片里的圆圈随字号放大，辅助字号下三步改为竖排，两个按钮上下放，右上角的入口移到问候语下面。默认字号布局不变。
- **白屏**　重拍截图时出现过一次全白。启动代码里没找到会停住的地方，页面自己的底色都是深色，只有系统启动画面因 `UILaunchScreen` 为空、在浅色模式下是白的。推测是电脑负载高、首帧还没画出来时拍到了它，**没有复现，不算证实**。启动画面已改为首页同色，新测试每次启动都要求首页在 20 秒内出现。
- **页面不再被自己关掉**　读代码时发现，在卡片打开的核对页里确认上传后，卡片按钮会换掉，可能连带关掉正在看的页面。现在由首页自己记住打开的是哪一场，中途来了新训练也不会换掉。
- **iPhone 界面测试**　新目标 `PhoneUITests`，7 项：只留本机并重开后仍有效、待处理列表、看差在哪、取消上传、断网、同步关闭、未登录、上传失败重试、已收到、已删除、最大字号截图。编造的记录和账号由 [Rehearsal](../apple/Phone/Rehearsal.swift) 提供，只在模拟器调试包且测试要求时生效，请求一律不出本机，不读钥匙串。

**实测**　Linux 核心测试 111 项，仍只有 `testWebKitSessionCookie` 在 Linux 上不过。首页和卡片用替身查过类型，编造数据的代码实际跑过，工程文件逐个编号核对过。**跳过**　新界面测试还没有运行过，Xcode 编译、真机未做。网站没有改动。

**下一步**　Mac 上编译，跑核心、SportsTests、PhoneUITests 和两种尺寸的 WatchUITests，看 `largest-*` 截图有没有折行或超出。

## 2026 年 12 月 29 日 · R1 和 R3 在 Mac 上编译和测试通过

被测提交 `a21d026`（`claude/r1-account-recovery`）。环境为 Xcode 27.3、Swift 6.4.4、iOS 和 watchOS 27.3 模拟器。**只测试，没有安装到真机，没有合进 `main`。** 下方两条日志里「待 Mac 验证」的编译和模拟器部分到此完成。

| 项目 | 结果 |
|---|---|
| macOS `swift test` | 107 项全过，含 `testWebKitSessionCookie`。它只在 Linux 上不过 |
| WatchUITests | 42 和 46 毫米各 10 项全过，含新增的两项换账号用例。换账号的提示在截图里显示完整 |
| SportsTests，iPhone 18 Pro 模拟器 | 107 项全过 |
| BubuSports 通用模拟器构建 | 成功，手表应用和实时活动扩展都已嵌入 |
| 网站 | 网站代码与已测的 `2f21ca2` 相同，结果见 R3 网站回执那条，没有重跑 |

手表和 iPhone 测试先编译、再在三台模拟器上同时运行，用例没有减少。

**跳过**　真机、HealthKit、传感器、真实账号切换、手机重启后首次解锁前的情况。网站删明细后手机显示已删除，还没有用隔离服务器走通全程。首页改版 `claude/r2-home-latest` 另测。

## 2026 年 12 月 29 日 · R1 中断的训练只还给原账号（分支，待 Mac 验证）

分支 `claude/r1-account-recovery`，从 [`b4608c9`](https://github.com/tomqiang/ai-chatbot-mvp/commit/b4608c9) 开始。**只在 Linux 上测过，没有用 Xcode 编译，没有合进 `main`，两台设备没有重装。** 已有记录、同步契约、网站和备份都没有改。

- **恢复按账号** `Store.recover(for:)` 只返回当前账号或访客的未完成训练，别人的原件一个字节都不动。旧的无账号版本已删，避免再被误用。首页历史和恢复共用 `Workout.belongs(to:)`。
- **运行中换账号或登出** 手机推来新账号时，`Recorder.follow()` 立刻隐藏原训练，停采样、落盘、结束实时活动，再找新账号自己的未完成训练。正在开始或保存时先等它做完。落盘失败则留在内存里每秒重试，界面仍不显示。
- **健康训练** 手表同时只能有一场。换账号时原训练的健康部分先存好并记下编号，新账号可以正常开始。冷启动时系统留下的会话按开始时间认主。以前会接到最近一条记录上，跨账号时会接错。放弃一条已有健康部分的记录时，只删本应用为它写入的那一场。
- **顺手修好** 练习场闪退恢复后，「结束并保存」点了没反应，因为 `saveRange()` 不接受中断状态。现在可以保存。打分流程和大数字没有改。

| 环境 | 结果 |
|---|---|
| Swift 6.4.2，Linux | 核心 103 项，新增 5 项 R1 用例通过。唯一未过的 `testWebKitSessionCookie` 在改动前的 `b4608c9` 上同样不过，因为 Linux 的 Foundation 不认 HttpOnly 标记，需以 Mac 结果为准。CryptoKit 用等价实现代替 |
| 真实 `Recorder.swift` 与 `Link.swift` 加假的健康、传感器和系统接口，Linux | 31 项检查通过。覆盖运行中切换、登出、A 和 B 都中断、冷启动、闪退、访客后登录、开始和保存途中切换、落盘失败重试、回顾页切换。替身只能证明流程，不能证明 HealthKit 的实际行为 |
| 语法 | 手表、桥接、UI 测试文件解析通过，**没有做 Apple 框架的类型检查** |

**跳过**　Xcode 编译、模拟器、真表、真实账号切换。网站没有改动，没有跑网站测试。

**下一步**　在 Mac 上切到该分支：`swift test --package-path apple`，42 和 46 毫米跑全部 WatchUITests（新增 `testInterruptedTrainingStaysWithItsAccount`、`testAccountChangesDuringTraining`，用编造的账号 A、B，仅模拟器调试包可用），再编译 `BubuSports`。全过后合进 `main`。真表上另看：手机重启后首次解锁前钥匙串读不到，应用可能把账号当成登出推给手表，那时正在进行的训练会暂停，记录不会丢。

## 2026 年 12 月 29 日 · R2 首页显示最近一场的去向（分支，待 Mac 验证）

分支 `claude/r2-home-latest`，从 `claude/r1-account-recovery` 的 `a21d026` 开始，单独开是为了不改动正在 Mac 上测的版本。Tom 从三种图里选了 A「大卡片」。**没有用 Xcode 编译，没有合进 `main`，手机没有重装。**

- 首页顶部显示最近一场手表训练：手表、手机、网站走到哪一步，为什么，以及一个能做的动作。未登录时录的可以「核对这一场」或「只留本机」，核对页沿用原有的账号和数据范围确认，不自动认领。
- 右上角的「同步已开启」拿掉了，它只说明开关。现在有待处理的显示场数并列出它们，没有就是「设置」。
- 冲突时「看差在哪」把手机和网站两份上下列出，只看不改。上传失败给出原因和重试，断网时写「等联网后上传」。
- 首页、列表、详情共用 [Place](../apple/Shared/Place.swift) 的判断和文字，不再各写各的。最近一场不在下面的列表里重复。

**实测**　Linux 核心测试 111 项，新增 4 项通过，仍只有 `testWebKitSessionCookie` 在 Linux 上不过。首页和新卡片用自写的 SwiftUI 替身查过类型，其他手机文件只做语法检查。**跳过**　Xcode 编译、模拟器截图、真机。网站没有改动。

**下一步**　Mac 上编译并跑测试后，用隔离测试服务器逐个看状态：访客、只留本机、同步关闭、断网、失败、冲突、网站已收到、明细已删。再看大字号和旁白，并取消一次认领、切一次账号。

## 2026 年 12 月 29 日 · R3 手机认得已删除的明细（分支，待 Mac 验证）

在 `claude/r1-account-recovery` 上合入 `claude/r3-receipt-site` 后继续。**没有用 Xcode 编译，没有合进 `main`，设备没有重装。**

- 上传回执和刷新历史都能认出已删除的明细。记录详情、列表、首页待同步数、手表历史改用同一处文字和判断，见 [Workout](../apple/Shared/Workout.swift) 的 `syncDescription`、`awaitsSite`、`deliveryText`。
- 手机和网站谁先更新都可以。旧网站的回执没有 `result`，按原来处理，也不认识 `check`，手机会忽略这次失败。
- 界面只改了错误的状态文字，布局没动。R2 的首页改版已画好三种（最近一场大卡片、一行提示、待处理清单），等 Tom 选，没有写代码。手机不知道手表上还没传来的场次，「已存手表，等待传到手机」只能由手表显示。

**实测**　Linux 核心测试 107 项，新增 4 项通过，仍只有前文说明的 `testWebKitSessionCookie` 在 Linux 上不过。替身流程 31 项复跑通过。`Account.swift` 等手机文件只做了语法检查。**跳过**　Xcode 编译、iPhone 模拟器、真实账号。

**下一步**　Mac 上跑测试手册的 Swift、iPhone 模拟器和手表 UI 测试。再用隔离测试服务器验证：上传，网站删明细，手机重试和下拉刷新都显示已删除，修改后也不再上传。

## 2026 年 12 月 29 日 · R3 网站回执说清明细已删除（分支）

分支 `claude/r3-receipt-site`，从 [`b4608c9`](https://github.com/tomqiang/ai-chatbot-mvp/commit/b4608c9) 开始，只含网站改动，**没有合进 `main`，没有上线**。

- [save](../features/watch/save.ts) 的成功回执多带 `result`，区分新存、重复和明细已删除。删除后再传新修订仍返回 409，另带 `detail-deleted`。不复活已删明细，日记和删除权限没有动。
- [history](../features/watch/history.ts) 接受 `check`，回答哪些场次的明细已被删除。先查现有的时间索引，只读可能已删的回执。没有新的 Redis 键，备份不受影响。
- 旧版 iPhone 应用只解码编号和版本，状态码也没变。

**实测**　隔离 Redis 的同步测试 12 项全过，扩展了原有的删除重传用例，另测未登录、别人的场次、没传过的场次和超量请求。网站全套 575 项，573 项通过，跳过的 2 项（同步、备份恢复）已用独立 Redis 单独跑过，备份套件 9 项全过。类型检查、lint、生产构建通过。没有用真实账号写入，没有触发线上备份。

**下一步**　手机读取 `result` 并展示，在 Mac 上验证后再决定上线。网站部分可以先单独上线，手机后更新。

## 2026 年 12 月 29 日 · 三端评审与复现记录

被测基线 [`ebb243f`](https://github.com/tomqiang/ai-chatbot-mvp/commit/ebb243f)。该版本已确认 Vercel 成功，正式站匿名读取手表明细和 bootstrap 均为 401，球场日记 307，登录页 200。本次只提交文档，应用版本和安装状态沿用上一条。没有更改正式源码或向生产账号写入数据。

- [R1](apple-watch-review.md#r1) 在临时 Swift 工程中复现当前资料为 B、恢复训练为 A。仓库原有 98 项加 2 项观察行为的临时测试均通过。另在干净副本运行文档中的预期行为用例，1 项如预期在 `XCTAssertNil` 失败，说明隔离问题仍存在。没有将失败用例加入正式测试目标，未在真表复现。
- [R3](apple-watch-review.md#r3) 隔离网站删除测试场次明细后重发同一版本，返回 200 和匹配的编号、版本，明细仍为 0 场。需区分已删除与已保存的回执，保留不复活的行为。
- [R5](apple-watch-review.md#r5) 将 Swift 编码的虚构高尔夫数据换成隔离账号标识，向本地生产构建提交两次。5 个事件过滤掉 1 个忽略项，收到 4 次动作、1 场明细、1 条历史、3 球。Swift 最近有效手速 25.2 公里/时。撤销票据后账号接口返回 401。未验证正式账号的真实接力、传感器精度或生产 B2 恢复。

下一步优先处理 R1，随后核对首页状态和删除回执。每次更新[待办表](apple-watch-review.md)的对应行，在日志顶部追加任务编号、实际结果、跳过项和下一步。

## 2026 年 12 月 29 日 · 修复运动网页反复跳登录，核对高尔夫手速

网站修复 [`d4979bc`](https://github.com/tomqiang/ai-chatbot-mvp/commit/d4979bc)，沿用 iPhone `ffc2aab` 和手表 `4a148ce`。本次无需重新签名安装。[授权范围](apple-watch-sync.md#sports-web) · [回归测试](../tests/middleware.test.ts)

### 复现和修复

本机用同一张有效的运动网页票据打开球场日记，主页面成功，但读取手表明细返回 401。[accountFetch](../shared/lib/accountClient.ts) 会跳到登录页。仅检查标题和 WebView 容器会漏掉这个问题。现在[中间件白名单](../features/watch/web.ts)允许本人运动网页会话读取精确路径 `/api/watch/details`，限定 GET 和 HEAD。App 内隐藏删除明细按钮，服务端仍拒绝该票据删除。保留完整网页登录的原有操作。

### 本轮实测

| 范围 | 结果 |
|---|---|
| 真机 | 用 Xcode 工具启动 iPhone 17 上的新版并查看首页。真机自动化运行器未能连接，已移除测试运行器。没有上传个人记录。手表启动仍待确认。 |
| iPhone 18 Pro 模拟器，iOS 27.3 | 编译、安装并启动原项目 App，检查首页。另用独立测试包和虚构数据通过 XCTest 验证今天、记录、筛选、详情、展开逐杆手速、取消单条上传后仍为仅本机、设置和录像回放入口。 |
| 内嵌网页 | 通过本机只读代理携带测试账号的运动网页票据。修复后连续打开八个入口，逐页检查界面、从左边缘右滑回首页。球场日记读取明细返回 200，界面能找到手速并点开图表。 |
| 跨端数据 | 本地生产构建和隔离 Redis。向上传接口重复提交同一测试场次两次，只有一份明细和一条历史。5 个事件中计 3 球，另有 1 次试挥和 1 次忽略。原生与网页两套样本最近有效手速均约 25.2 公里/时。账号不符、仅持原生令牌读取网页明细均返回 401。 |
| 回归 | 网站构建、类型检查、lint 均通过。带隔离 Redis 的网站套件 574 项通过，跳过的备份恢复另用独立实例补跑，备份套件 9 项全过。另复跑 13 项 Swift 同步相关测试通过。未改动备份任务，未验证生产 B2 写入。 |

[模拟器原生逐杆手速](apple-watch-images/phone-sim-swings.png) · [模拟器球场日记](apple-watch-images/phone-sim-golf-synced.png)。两张图使用独立虚构样本，原生展示未绑定的本机记录，网页展示向测试服务器提交的记录。测试代理和临时包只在本机使用。

### 接手后优先验证

1. 在真机同一账号下关闭旧页面，依次打开球场日记、健身记录、滑雪和磕线，再右滑返回。确认页面加载完成后仍停留在运动内容。模拟器代理未覆盖正式 Google 登录、正式域名 Cookie 传输和过期换票。
2. 「同步已开启」只描述设置。未绑定账号的旧记录须本人确认单条同步。核对新记录时先确认手表已收到账号，再对照手表、手机、网站的场数和手速。真实传感器、健康写入和相机拍摄仍须真机验收。

## 2026 年 12 月 29 日 · 真机覆盖安装、共享登录和 iPhone 原生返回

本轮源码 [`ffc2aab`](https://github.com/tomqiang/ai-chatbot-mvp/commit/ffc2aab)。[导航截图](apple-watch-images/phone-native-navigation.png)来自独立模拟器包。[验收方法](apple-watch-setup.md#phone-hybrid) · [授权契约](apple-watch-sync.md#sports-web)

### 设备与版本

- 初版混合界面 `4a148ce` 随 `d203ebf` 上线，Vercel 成功。正式站未登录访问登录页返回 200，球场日记、教练和连接页跳转登录，账号和 bootstrap 返回 401。
- iPhone 17 接线，Series 10 走局域网。两端均以同一团队覆盖安装上述签名包，设备确认对应应用已替换，未卸载。iPhone 首次启动成功并复查到进程。手表首次启动被拒，当时手表要求解锁，后续无线连接超时。未确认表端启动。
- 用户反馈首个网页成功后切换入口又要授权，且不能右滑退出。手机随后覆盖安装 `ffc2aab` 签名版，安装成功。写日志时手机锁屏，尚未确认这次启动。手表业务功能本轮未改，没有单独重装第二次。两次构建版本号均显示 0.1 (1)，仅凭版本号不能区分。未读取个人运动数据，未代为授权。

### 交互和验证

1. 取消每个图标各自的登录弹层。统一由 [Account](../apple/Phone/Account.swift) 处理系统授权、保存凭证和授权后跳转。八个入口共用同账号的 WebKit 存储，已有会话直接打开。网页拒绝会话先尝试静默恢复，限制重复刷新。没有复现用户真实会话被拒的具体原因，仍需同账号连续打开正式站验证。
2. [导航和网页容器](../apple/Phone/SportsBrowser.swift)使用各标签页的原生 NavigationStack，系统左缘右滑回原页面。右上角可打开录像、网页历史和设置。网站只对受限运动会话且带新版客户端标记的请求隐藏网页顶栏。普通网站和老客户端保持原有顶栏。
3. Mac 的 98 项 Swift 测试通过。正式 iPhone 模拟器应用和真机签名构建通过，校验手机、手表、实时活动签名及描述文件。网站类型检查、lint、生产构建通过，573 项网站测试通过，独立备份恢复用例按配置跳过，上一轮独立实测已通过。
4. 独立模拟器包通过 XCTest 连续打开球场日记、健身记录、滑雪、磕线、训练计划、进步趋势、运动教练和挥杆分析。逐个检查系统标题、WebKit、无重新授权按钮、从左边缘右滑返回并找回首页按钮。第一轮断言使用了不完整的辅助功能名称，查看界面树后改为完整名称，八次均通过。使用虚构账号、隔离 Redis 和本机只读代理，模拟器另行核对安全 Cookie 写入。没有代替真实 Google 登录、生产 Cookie 传输或真机连续切换验证。

**下一步**　解锁两台设备，确认手表能启动。用手机已有账号依次打开球场日记和健身记录，右滑返回，再结束应用重开。若仍要求登录，记录页面、触发时机和脱敏状态码，勿记录凭据。继续验收下方健康、锁屏和录像。网站同步与访客上传仍按本人选择。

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
## 接手先看这里

更新于 2026 年 12 月 30 日夜。每项的状态、分支和提交只写在[评审待办表](apple-watch-review.md)，这里写顺序、已经定下的事和测试的坑。

**现在由 ChatGPT 写代码，Claude 停手，不再改 `apple/`。** Claude 留下一个没编译、没测过的分支 `claude/watch-health-default`（`f5b63a0`），做到哪里见[最上面一条日志](#lost-ski-day)。

### 还没做的，按顺序

**写代码的人能做**

1. **[R10](apple-watch-review.md#r10) 滑雪没记下来。** 先[读手表上的文件](#watch-files)确认原因，再改。同一批一起改 [R11](apple-watch-review.md#r11) 和 [R12](apple-watch-review.md#r12)，它们会造成同样的漏记。
2. 接着 R13、R14、R17、R18、R20，然后 R19 的短坡下限。R15、R16、R21、R22 先不改，等 Tom 说。
3. 用本机网站和临时 Redis 联调 R3、R7，验证手机删明细后重传的回执与历史增量刷新。两侧各自有测试，尚未一起跑过。
4. 有了真实样本以后，再改识别阈值。没有样本不要改。
5. 之后再评估把手表逐场明细加进[个人导出](data-export.md)、未上传记录的提示、球洞距离、自动力量计次、表盘训练状态显示。球场中心坐标不能用来算到果岭的距离。

**要 Tom 本人做，写代码的人不能代劳**

1. 先在两端[核对构建号和小熊图标](#build-5)并查看已有记录，再试手机单场页返回和手表练习场首屏。
2. [装好新版后的真机验收](apple-watch-testing.md)，约半小时。会往他的真实账号写几场，开始前先得到他同意。
3. [拿真备份练一次恢复](backup.md)，要用他自己保管的私钥。
4. R10 装上以后，先在家开一场滑雪，把弹出的权限点完，放下手腕 10 分钟再看曲线，然后才去雪场。
5. 去雪场、岩馆和练习场实测。先滑 5 趟、爬 10 次、打一筐，记下漏掉和多算的。目标和表格在[测试手册](apple-watch-testing.md)。

### Tom 已经定下的，不要改回去

| 哪里 | 他选的 |
|---|---|
| 滑雪 | 大字是趟数。自动数趟，他只改错的，拿不准的才问 |
| 抱石 | 手表认出一次尝试，下来后马上问结果 |
| 练习场 | 大字是球数，手速在下面的小字里。挥杆自动记，不逐杆确认 |
| 练习场结束 | 先存好，再顺手打 1 到 10 分。没转表冠就不记分 |
| 下场记分 | 先不动 |
| 手表首页 | 练过一次后，顶上放「再来练习场」，下面还是四项运动，顺序不变 |
| 手机首页 | 最近一场的大卡片，写明存到哪了、下一步点什么 |
| 手机单场页 | 高尔夫的大数字下面放逐杆录像、挥杆分析、球场日记 |
| 网站球场日记 | 按球杆看手速走势 |

### 做事的规则

- 改界面先画两三种样子给 Tom 挑，挑了再写。他选过的不另改。
- 有测试、全过了，就直接合进 `main`。改了 Swift 的要先在 Mac 上编译和跑过界面测试。有没过的先告诉他，由他决定合不合。这次带着 3 项没过的合进来，就是他定的。
- 保留已有数据和备份功能。不要删掉应用重装，访客记录只存在设备上。测试数据不要写进他的真实账号。
- Redis 里新加一种键，先想它要不要进备份，见 `features/backup/dump.ts` 的 `SKIP`。
- 开工先拉最新的 `main`，做完就推，本地和 GitHub 不留差异。合进 `main` 后，Mac 上的工程文件夹也要更新到最新。
- 同一个分支同时只由一边改。
- 每次改动都在同一次推送里更新[任务状态表](apple-watch-review.md)和本日志，写明做了什么、测了什么、什么没验证。交接只用这两份，不另开新文件。网站上看得见的改动还要加更新记录。
- 自动检查在 [checks.yml](../.github/workflows/checks.yml)。`adventure.yml` 里的日记和备份补跑不要动。

### 测试的坑

- 界面测试只在模拟器的测试目录里跑，靠环境变量造假数据，正式包里没有这段代码。变量列在[测试手册](apple-watch-testing.md#hooks)。
- 模拟器没有动作传感器。练习场的手速、试挥只能用 `BUBU_TEST_SWING` 造。
- 手表列表只加载屏幕附近的行。42 毫米上，「再来练习场」会把「高尔夫」挤到屏幕外。用 `reveal(_:line:)` 短拖动，整屏滑动可能直接跳过「高尔夫」或「修正球数」。
- 改了高尔夫的球数、手速、标题说法，要同时改 [Swift](../apple/Shared/Report.swift) 和[网站](../features/watch/report.ts)两份，再用 `BUBU_WRITE_FIXTURE=1 swift test --package-path apple --filter GolfFixture` 重写共用样本，看差别对不对。
- 恰好落在一半的小数，Swift 和网页的进位不同，可能差 0.1。样本里避开了，不是要修的错。
- `testWebKitSessionCookie` 在 Linux 上不过，在 macOS 上过。
- 要真 Redis 的测试平时会跳过，只认固定的本机端口，见[测试手册](apple-watch-testing.md)。
- 类型检查和构建不要同时跑，两个都写 `.next/types`。
- GitHub 的 Mac 有时排不到，任务会被取消，那不算没过。

### 没有验证过的

- 真手表、真手机上的新界面、旧记录在界面中的显示和表冠手感。
- 苹果健康的写入和异常中断、后台计时、耗电。12 月 30 日那次没记下来的原因也还是推断。
- 正式登录、真实账号的上传和回执、内嵌网页里的失败提示。
- 真备份能不能恢复。定时备份是否成功看网站「应用总览 → 我的数据」。
- 滑雪、抱石、挥杆识别准不准。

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
