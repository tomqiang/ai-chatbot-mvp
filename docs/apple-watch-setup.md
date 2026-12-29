# 在自己的 Apple Watch 上安装布布骑士运动

## 先在 Mac 上试一次

1. 在 Finder 进入仓库的 apple 文件夹，双击 BubuSports.xcodeproj。若 Xcode 提示安装平台组件，选择 iOS 和 watchOS。测试环境为 Xcode 27.3，项目最低系统为 iOS 17 和 watchOS 10。
2. 在 Xcode 顶部选 BubuSportsWatch，再选一个 Apple Watch 模拟器，按 ⌘R。初次启动可能需要等系统完成开机。当前 Mac 已装的是 Series 12 的 42 和 46 毫米模拟器。
3. 点「滑雪」→「开始运动」→「＋ 记一趟」。向左轻扫到最后一页，试一次暂停、继续。再到最后一页点「结束并回顾」→「保存记录」。主列表向上滚动，进入「本机记录」核对。模拟器没有真实气压、心率或完整的手表通信行为，显示横线是正常的。
4. 选 BubuSports 和 iPhone 模拟器，再按 ⌘R。手机有今天、记录、手表、设置四页。代码未上线前，网站登录不能完成，不影响手表的本地试用。

## 免费签名和真机安装

1. 在 Xcode → Settings → Accounts 中自己登录 Apple 账号。密码和验证码只输入苹果界面。先选 Personal Team，无需先买会员。
2. iPhone 在「Watch」应用中配对 Series 10，确认双方解锁、蓝牙和无线网络已打开。用数据线把 iPhone 接到 Mac，按提示信任。在 Xcode → Window → Devices and Simulators 查看配对状态，等手表调试支持文件准备完毕。
3. 在两台设备「设置」→「隐私与安全性」中开启「开发者模式」，按提示重启并确认。看不到开关时，先让 Xcode 尝试连接设备。参阅 [Apple 开发者模式说明](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)。
4. 选左侧蓝色工程图标，依次打开 BubuSports 和 BubuSportsWatch 两个目标的 Signing & Capabilities。保留自动管理签名，Team 选同一账号。工程没有预填团队或证书。
5. 如果提示标识符已被占用，把手机的 com.bubuqishi.sports 改成你独有的反向域名。手表用同一前缀加 .watchkitapp。也要把 Resources/BubuSportsWatch.plist 的 WKCompanionAppBundleIdentifier 改成手机的新标识符。不要修改登录回调协议 bubuqishi-sports。
6. 手表目标保留 HealthKit 和 Workout processing。先选 BubuSports 与你的 iPhone，按 ⌘R，再切换到 BubuSportsWatch 和配对的 Apple Watch，按 ⌘R。请确认目的地是自己的设备。首次安装如提示不受信任，按系统提示在「通用」→「VPN 与设备管理」核对自己的开发证书。
7. 苹果的 [watchOS 能力表](https://developer.apple.com/help/account/reference/supported-capabilities-watchos/) 在免费 Apple Developer 一栏给普通 HealthKit 和 Background modes 均打勾。项目用普通 HealthKit entitlement 和 workout-processing 后台模式，没有申请健康数据重校准、临床记录等特殊能力。能否装上仍取决于本人的签名描述文件、设备系统和账号状态。若 Xcode 报错，核对 Team、标识符与能力后重试，请勿绕过签名。
8. [免费个人签名](https://developer.apple.com/help/account/basics/about-your-developer-account) 的描述文件有效期为 7 天，到期请用原团队和原标识符重新编译安装。避免删除 App，先备份或传出记录。TestFlight 和应用商店分发需要加入付费计划。发布前还需校验归档、隐私声明、图标、实际使用说明和审核要求。本工程未注册、付费、上传或送审。

## 第一次真机记录

- 先结束其他运动应用的训练。手表选择运动，向下滚动。在需要心率和后台记录时打开「保存到苹果健康」，再点开始。授权读取心率和活动能量、写入体能训练。拒绝后仍可手动计数，后台连续采集没有保证。读取权限不足显示横线。
- 户外需要测速时打开「定位测速」并允许使用期间定位。只有额外打开「保存路线到健康」且获准才尝试写路线。正常运动不上传坐标。保持正常、安全的运动方式。
- 建议先做 3 分钟轻量健身测试，手记两组、中间暂停 20 秒。保存后在手表本机记录和健康 App 中分别核对。再把手机暂时放远，重复一次。确认没有丢失或重复，再安排长时间运动。
- 未登录的记录归本机，结束后自动传到配对的 iPhone，登录前后都能在「记录」里看到。未绑定的记录不会上传，也不会改归之后登录的人。已有网站账号要等后端部署后从手机「设置」登录，等配置送到手表再开始新的可同步运动。网站摘要同步还需单独打开。
- Debug 版从手表首页向下滚动，进入「传感器实验室」。选类型 →「配置并录制」→「开始实验」。在安全停稳时选标签并点「标记」。停止、回顾、保存后，回到实验室点「传到手机」。在手机「手表」页打开文件，校验并回放，然后选择 CSV 或 JSONL 并点「导出文件」。只将自己愿意分享的文件存到本地。实验不会写成健康训练或网站运动。
- 如果状态长期停在等待连接，先打开两端应用、解锁设备并检查配对，随后从记录详情重传。手机在「手表」页刷新配置并重试。网站有冲突时先检查原日记。不要通过新建另一场来重试。
- 应用意外退出后请重新打开，选择继续或结束并回顾。应用会尝试找回 HealthKit 会话，并保留上次落盘前的有效时长。无法恢复系统会话时只继续本地记录。切换到别的训练应用可能中断采集。
