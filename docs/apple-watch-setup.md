# 在自己的 Apple Watch 上安装布布骑士运动

<a id="watch-install"></a>
## 已经装好 iPhone，怎样把 App 装到 Series 10

**先在 Mac 发起配对，再找手表上的开发者模式。** 下面按 Xcode 27.3 的实际菜单写。手机和手表之间的日常配对、手表与 Mac 的开发配对是两件事。保留 iPhone 上现有 App 和配对关系。

1. **准备设备。** 在 iPhone 的 Watch 应用里确认当前连接的是这块 Series 10。手表戴在腕上并解锁，手机解锁并用数据线接到 Mac。打开蓝牙，让 Mac 和手表接入同一 Wi-Fi。iPhone 17 的开发者模式本次已确认开启。
2. **打开配对窗口。** 在 Mac 选 Xcode → Open Developer Tool → Device Hub，也可以在运行目标菜单选 Manage Devices…。点左上角 **＋ → Pair Nearby Device…**，选 iPhone 与 Apple Watch 图标。看到 **Waiting to pair** 时保持窗口打开。＋ 菜单上方的 **Apple Watch…** 是添加模拟器的入口。
3. **在手表上确认。** 打开手表自己的「设置 → 隐私与安全性」，滑到「安全性」下的「开发者模式」。开启后按提示重启，解锁后再点「开启」。若出现信任提示，核对是自己的 Mac 后点「信任」，仅在设备上输入密码。开发者模式会降低部分安全保护，仅在使用本机开发版时开启。开发配对可能在更新系统后需要重新完成。
4. **确认 Xcode 看到了真表。** 在 Device Hub 侧栏筛选 Physical Devices。选中 Series 10，按右侧提示完成 Pair 或等待准备结束。只看到 Series 12 Simulator 或 Any watchOS Device 时还不能安装。若仍缺开关，先核对手表「设置 → 通用 → 关于本机」的 watchOS 版本。watchOS 26 或更早时按窗口中的[旧版开发者模式说明](https://developer.apple.com/videos/play/wwdc2022/110344/)操作，保持已配对手机接线。若错过信任提示，尝试重启手表、手机并重新接线，再打开 Device Hub。无需先抹掉手表或解除与 iPhone 的配对。
5. **安装并启动。** 打开 [BubuSports.xcodeproj](../apple/BubuSports.xcodeproj)，两个目标用同一 Personal Team 自动签名。选 **BubuSportsWatch**，运行目标选真实 **Series 10**，按 **⌘R**。若 Xcode 提示 Register Device，核对设备后登记并让它更新描述文件。手表上若有信任提示，按提示完成。原有 iPhone 安装可保留，无需为此删除 App 或关闭 HealthKit。
6. **验收。** 在手表上看到四项运动首页，再停止 Xcode 调试，从手表应用列表重新打开一次。成功后按下方「第一次真机记录」做短测。首次测试不需要登录网站。

可在仓库根目录执行下面两条只读检查。看第一条是否有真手表，第二条是否有具体的 watchOS 真机目标。原始输出可能包含设备号，分享时只摘录型号和错误文字。

```sh
xcrun devicectl list devices
xcodebuild -project apple/BubuSports.xcodeproj -scheme BubuSportsWatch -showdestinations
```

Apple 官方说明见 [Device Hub 配对](https://developer.apple.com/documentation/xcode/managing-your-simulated-and-physical-devices-in-device-hub/) 和 [开启开发者模式](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)。本次签名、测试结果和未验证项目见[交接日志](apple-watch-dev-log.md)。

### 使用命令行重新签名和安装

2026 年 12 月 28 日在 Series 10、watchOS 27.3.1 上用以下流程完成安装。已经能从手表打开时可以跳过。用本机终端设置 `WATCH_UDID` 和 `DEVELOPMENT_TEAM`，只使用自己的真表和现有团队。以下操作会允许 Xcode 注册指定设备和更新开发描述文件。按顺序执行，上一步成功再继续。保留现有 App 和本机记录。

```sh
BUILD_DIR="$(mktemp -d)"
xcodebuild -project apple/BubuSports.xcodeproj -scheme BubuSportsWatch \
  -configuration Debug -destination "platform=watchOS,id=${WATCH_UDID:?}" \
  -derivedDataPath "${BUILD_DIR:?}" -allowProvisioningUpdates \
  -allowProvisioningDeviceRegistration DEVELOPMENT_TEAM="${DEVELOPMENT_TEAM:?}" \
  CODE_SIGN_STYLE=Automatic build
WATCH_APP="$BUILD_DIR/Build/Products/Debug-watchos/BubuSportsWatch.app"
codesign --verify --strict "$WATCH_APP"
xcrun devicectl device install app --device "$WATCH_UDID" "$WATCH_APP"
xcrun devicectl device info apps --device "$WATCH_UDID" \
  --filter "bundleIdentifier == 'com.bubuqishi.sports.watchkitapp'"
xcrun devicectl device process launch --device "$WATCH_UDID" com.bubuqishi.sports.watchkitapp
```

启动命令的 `--device` 必须放在应用标识符前。若已查到 App，修正启动命令即可，不用重复安装。签名校验通过后仍须确认目标设备在描述文件覆盖范围内。本次最初的手表包通过了签名检查，但没有包含这块表，指定真实目的地重新构建后才匹配。

## 先在 Mac 上试一次

1. 在 Finder 进入仓库的 apple 文件夹，双击 BubuSports.xcodeproj。若 Xcode 提示安装平台组件，选择 iOS 和 watchOS。测试环境为 Xcode 27.3，项目最低系统为 iOS 17 和 watchOS 10。
2. 在 Xcode 顶部选 BubuSportsWatch，再选一个 Apple Watch 模拟器，按 ⌘R。初次启动可能需要等系统完成开机。当前 Mac 已装的是 Series 12 的 42 和 46 毫米模拟器。
3. 点「滑雪」→「开始运动」→「＋ 记一趟」。向左轻扫到最后一页，试一次暂停、继续。再到最后一页点「结束并回顾」→「保存记录」。主列表向上滚动，进入「本机记录」核对。模拟器没有真实气压、心率或完整的手表通信行为，显示横线是正常的。
4. 选 BubuSports 和 iPhone 模拟器，再按 ⌘R。手机有今天、记录、设置三页。手表管理入口在「设置 → 手表连接与资料更新」。网站接口已上线，可以在设置里登录。不登录也能在手表本地试用。

## 免费签名和真机安装

1. 在 Xcode → Settings → Accounts 中自己登录 Apple 账号。密码和验证码只输入苹果界面。先选 Personal Team，无需先买会员。
2. iPhone 在「Watch」应用中配对 Series 10，确认双方解锁、蓝牙和无线网络已打开。用数据线把 iPhone 接到 Mac，按提示信任。在 Xcode → Open Developer Tool → Device Hub 查看配对状态，等手表调试支持文件准备完毕。
3. 在两台设备「设置」→「隐私与安全性」中开启「开发者模式」，按提示重启并确认。看不到开关时，先让 Xcode 尝试连接设备。参阅 [Apple 开发者模式说明](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)。
4. 选左侧蓝色工程图标，依次打开 BubuSports 和 BubuSportsWatch 两个目标的 Signing & Capabilities。保留自动管理签名，Team 选同一账号。工程没有预填团队或证书。
5. 如果提示标识符已被占用，把手机的 com.bubuqishi.sports 改成你独有的反向域名。手表用同一前缀加 .watchkitapp。也要把 Resources/BubuSportsWatch.plist 的 WKCompanionAppBundleIdentifier 改成手机的新标识符。不要修改登录回调协议 bubuqishi-sports。
6. 手表目标保留 HealthKit 和 Workout processing。先选 BubuSports 与你的 iPhone，按 ⌘R，再切换到 BubuSportsWatch 和配对的 Apple Watch，按 ⌘R。请确认目的地是自己的设备。首次安装如提示不受信任，按系统提示在「通用」→「VPN 与设备管理」核对自己的开发证书。
7. 苹果的 [watchOS 能力表](https://developer.apple.com/help/account/reference/supported-capabilities-watchos/) 在免费 Apple Developer 一栏给普通 HealthKit 和 Background modes 均打勾。项目用普通 HealthKit entitlement 和 workout-processing 后台模式，没有申请健康数据重校准、临床记录等特殊能力。能否装上仍取决于本人的签名描述文件、设备系统和账号状态。若 Xcode 报错，核对 Team、标识符与能力后重试，请勿绕过签名。
8. [免费个人签名](https://developer.apple.com/help/account/basics/about-your-developer-account) 的描述文件有效期为 7 天，到期请用原团队和原标识符重新编译安装。避免删除 App，先备份或传出记录。TestFlight 和应用商店分发需要加入付费计划。发布前还需校验归档、隐私声明、图标、实际使用说明和审核要求。本工程未注册、付费、上传或送审。

<a id="phone-hybrid"></a>
## iPhone 新首页和运动页面

1. 用原团队和原 Bundle ID 覆盖安装，保留旧记录。先看[模拟器首页](apple-watch-images/phone-hybrid.png)。未登录时也能查看手机记录、打开手表连接、选择健康读取权限和拍摄挥杆。
2. 从「今天」进入健身记录、磕线、球场日记、挥杆分析、滑雪、运动教练、训练计划或进步趋势。首次使用或旧版本升级时，在系统登录窗口选择同一个受邀账号，阅读说明后授权。无需先退出。登录页关闭后应打开刚才选的页面。同账号再点其他运动应直接进入，不应逐个索取授权。
3. [原生导航示例](apple-watch-images/phone-native-navigation.png)。点左上角系统返回按钮或从屏幕最左侧向右滑回进入前的手机页面。页面中间的滑动留给地图或页面内容。要回到上一个网页，在右上角「更多」选「返回上个网页」。球场日记和挥杆分析右上角有独立录像按钮。录像界面点「完成」回到原网页。录像存在手机里，网页上的「选一段视频」仍单独选文件。
4. 网页上的保存和删除直接操作网站。手机「设置 → 同步网站运动记录」控制原生记录同步，两者分开。手机退出网页后刷新资料，开启同步时也刷新记录。需要真实账号写入时，先确认允许和归属。
5. 断网时用原生记录页和录像。网页加载失败可返回或重试。检查退出、重新登录和切换账号后不会出现别人的草稿。继续按下方清单验证健康、实时活动与视频。

<a id="phone-four"></a>
## iPhone 四项功能与验收

**安装这一版**　用原团队分别覆盖安装 BubuSports 和 BubuSportsWatch。iPhone 包会带上 SportsLive 实时活动扩展，三个目标都需要签名。扩展使用独立标识符，首次构建需要自动更新描述文件。iPhone 与手表保留 HealthKit 权限。不要先卸载，以免丢失本机记录或视频。

1. **历史与同步**　在「设置」登录并开启「同步网站运动记录」。回到「记录」下拉刷新。选一条已有的独立网站记录，核对日期、备注和时长。可改健身组的重量与次数、练习场球数。确认允许写入对应账号后再保存。断网修改后重新打开仍能看见草稿，联网后核对网站。两端同时改时核对新旧值。手表生成的记录在原详情「核对与修改」中处理。
2. **Apple 健康**　在「今天 → 连接 Apple 健康」逐项选择读取权限。查看锻炼时间、活动能量、静息心率、心率变异性及睡眠。拒绝授权或缺样应显示缺测。展开后可停止显示，撤销权限在系统「健康」中操作。此处的手机读取结果不随记录上传。手表原有的健康保存和网站运动摘要另行控制。
3. **正在训练**　在手表开始健身，打开 iPhone「今天」查看动作。点「在锁屏和灵动岛显示」，完成一组、调节休息、暂停、继续、结束。核对组数、重量、次数和倒计时。锁屏内容可能被旁人看到，点「停止锁屏显示」可以收起，手表继续记录。传输由系统调度，超过 90 秒没有更新会提示过期或收起。
4. **高尔夫**　手表开启自动识别并开始练习。iPhone 进入「今天 → 挥杆录像 → 拍摄挥杆」，允许相机，竖放手机并让全身入镜。点「开始录像」，每段最长 3 分钟，保持前台，点「停止并保存」。手表结束并保存后，在手机「挥杆录像」或该场「逐杆视频回放」中核对匹配，试一杆试挥和一杆击球。检查 0.25 倍慢放、关键帧骨架、手速和节奏。偏差可在「校准与管理」按 0.1 秒调整。画面过暗、多人或遮挡时可能无法识别骨架。

录像是本机无声原片，逐杆片段由时间范围生成。删除原片会删除所有相关回放，保留手表训练数据。录像不会进入相册或上传，不支持直接导入第三方录像。来宾录像和来宾运动均仅供本机使用。切换网站账号会隐藏其他账号的录像。

[手机首页](apple-watch-images/phone-four.png) · [模拟训练](apple-watch-images/phone-live-demo.png) · [模拟器灵动岛](apple-watch-images/phone-island-demo.png)。后两张使用虚构数据，未连接个人账号。

## 练习场快速上手

第一次在手表选「高尔夫 → 开始运动 · 练习场」。练过以后，首页顶上的「再来练习场」按上次的球杆和设置直接开始。需要上传的新训练请先确认开场页显示「已连接账号」。开启自动识别后，挥杆会自动保存，不必逐杆点按。练完在首屏点「结束并保存」，出现「已存好」就是存下了。想记多累就转表冠再点「好」，不转不记分。漏记或多记可用「修正球数」。正式下场继续逐洞确认记分。

手机在「今天」或「记录」打开这场练习。下杆手速显示最近一次有效估算，「逐杆手速」可查看试挥和击球。没有读数时不填零。只有「已同步到网站」代表收到网站回执。访客记录的处理见下方。

收到回执后，用同一账号打开[球场日记](https://bubuqishi.com/apps/golf)。手机上看地图下方，电脑上看右栏顶部。点开「手表记录」中的一场，绿色代表击球，黄色代表试挥，灰色短线表示缺测。图从左到右最多显示最近 24 次挥杆，展开「逐杆手速」可以从新到旧看全部。估算的是下杆手速。球速需要外部测速设备。

## 第一次真机记录

- 先结束其他运动应用的训练。手表选择运动，向下滚动。在需要心率和后台记录时打开「保存到苹果健康」，再点开始。授权读取心率和活动能量、写入体能训练。拒绝后仍可手动计数，后台连续采集没有保证。读取权限不足显示横线。
- 户外需要测速时打开「定位测速」并允许使用期间定位。只有额外打开「保存路线到健康」且获准才尝试写路线。正常运动不上传坐标。保持正常、安全的运动方式。
- 建议先做 3 分钟轻量健身测试，手记两组、中间暂停 20 秒。保存后在手表本机记录和健康 App 中分别核对。再把手机暂时放远，重复一次。确认没有丢失或重复，再安排长时间运动。
- 未登录的记录归本机，结束后自动传到配对的 iPhone，登录前后都能在「记录」里看到。未绑定的记录不会自动上传。若确属本人，在手机登录自己的账号并开启同步，进入那条记录，点「仅同步这条记录到网站」，核对账号和上传内容后再确认。已有网站账号可以从手机「设置」登录，等配置送到手表再开始新的可同步运动。网站摘要同步还需单独打开。
- Debug 版从手表首页向下滚动，进入「传感器实验室」。选类型 →「配置并录制」→「开始实验」。在安全停稳时选标签并点「标记」。停止、回顾、保存后，回到实验室点「传到手机」。在手机「设置 → 手表连接与资料更新」打开文件，校验并回放，然后选择 CSV 或 JSONL 并点「导出文件」。只将自己愿意分享的文件存到本地。实验不会写成健康训练或网站运动。
- 如果状态长期停在等待连接，先打开两端应用、解锁设备并检查配对，随后从记录详情重传。在手机「设置 → 手表连接与资料更新」点「更新手表资料并重试上传」。网站有冲突时先检查原日记。不要通过新建另一场来重试。
- 应用意外退出后请重新打开，选择继续或结束并回顾。应用会尝试找回 HealthKit 会话，并保留上次落盘前的有效时长。无法恢复系统会话时只继续本地记录。切换到别的训练应用可能中断采集。
