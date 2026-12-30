# 布布骑士运动 · 原生架构

基线为 GitHub main 4e7f0d4。此前没有 Apple 工程或 AGENTS.md。网站继续用 Next.js 14、NextAuth v4 的受邀 Google 账号和 Redis。网站从原有日记和健身条目生成运动教练时间线。手表和手机都不调用 AI。原生代码位于 apple，独立于 npm 构建。

## 手机扩展

- [历史交换](../apple/Phone/Account.swift)使用[网站原生接口](../app/api/watch/history/route.ts)和[按用户隔离的历史服务](../features/watch/history.ts)。[时间线](../apple/Shared/SiteHistory.swift)把同一场的手表和网站资料放在一起。可编辑字段见[同步约定](apple-watch-sync.md)。
- [健康摘要](../apple/Phone/HealthToday.swift)单独申请只读权限，用时间区间并集去重睡眠样本，复用已有的静息心率和 HRV 基线。没有可读数据时不填零。
- [手表状态](../apple/Shared/TrainingSignal.swift)在记录保存检查点时发送，内容未变时最多每 30 秒一次。即时消息与最新应用上下文共用时间戳。手机拒绝乱序、账号不一致、已完成和过期的信号。[实时活动](../apple/Phone/LiveTraining.swift)由本人在前台开启，[扩展](../apple/Widget/SportsWidget.swift)与手机共用 Activity 目录。断开时长超过 90 秒，卡片不继续声称数据实时有效。
- [相机](../apple/Phone/GolfCamera.swift)记录开始时间和实际时长。[逐杆匹配](../apple/Shared/SwingFilm.swift)基于手表挥杆的 Unix 时间，取前 2.5 秒和后 1.5 秒，裁到原片范围。手动补球和忽略项不生成片段。[本地回放](../apple/Phone/SwingReplay.swift)使用 AVPlayer 和 Vision，在上杆顶点、手腕速度峰值、随挥时刻展示单人高置信关键点。没有把手腕速度当成球速或实际击球时刻。

## 练习场的保存和历史刷新

- **先存后打分**　[Recorder](../apple/Watch/Recorder.swift) 的 `saveRange()` 走平常的回顾和保存，存好才出现「已存好」页。打分由 `rated()` 写成同一场的下一个版本，旧文件还在传时等它传完再补发，见[同步约定](apple-watch-sync.md)。应用在这一页被关掉，记录已经在了，只是没有分数。
- **再来练习场**　读上一次的练习场设置，按账号分开存。没练过就不显示。
- **历史**　手机把已有的编号和版本发给网站，网站只回变了的和删掉的。手表明细在网站上按运动分页，每场另存一份摘要，摘要不进备份，缺了从明细重算。

## 实施顺序

1. 建立 iOS 17 和 watchOS 10 以上的 SwiftUI 双目标。共享 Foundation 模型和纯算法，在 macOS 用 Swift Package 单测。开发环境为 Xcode 27.3、Swift 6.4.4、iOS/watchOS SDK 27.3。
2. 手表持有运动状态，优先写本地文件。用 HealthKit 管理真实训练，用独立检查点恢复。先用调试版传感器实验室验证时间轴和回放，再接入各运动算法。
3. 先做滑雪，再接抱石、高尔夫和力量训练。信号不足保留空值。滑雪和练习场支持自动计数与手动纠错，存疑趟次需确认。抱石结果和正式球场成绩由本人确认。
4. 手机通过系统浏览器登录并缓存项目、计划。手表用 WatchConnectivity 发送完整会话文件，手机只向网站发用户授权的摘要。以账号、UUID 和版本号去重，收到服务器回执前保留本地记录。
5. 验证 Swift、网站、两种尺寸的模拟器和离线恢复。真实精度、权限和续航分开验证。本机视频按时间联动，球洞距离和自动力量计次留待后续评估。

## 存储边界

原生模型以米、秒和 Unix 时间戳保存。会话开始时固定日期和时区，滑雪沿用西雅图日历。结束回顾和同步独立。传感器文件单独存储，只有用户明确选择才发往手机。网站仅接收白名单内字段，不能以客户端传来的账号选择 Redis 用户。滑雪按日更新，落差在边界转换为英尺。磕线需要岩点和原因同时存在，信息缺失不推断完攀。球场保留空成绩。多动作力量训练只计一次时长。
