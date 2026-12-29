# 传感器实验室、权限和文件

实验入口仅在手表 Debug 版显示。开始前选择运动。可开启定位和健康训练，只有实验或高尔夫使用高频选项。请先录 20 秒静止、20 秒正常动作，再静止 20 秒。选择事件名并按标记。不要为了采样故意跌落。

## 采集方法

- 运动时用 HKWorkoutSession 和 HKLiveWorkoutBuilder。单板、双板、抱石、高尔夫、力量分别使用对应运动类型。训练开始后计算当前、平均、最高心率和活动能量。实验结束丢弃训练构建器。系统可能仍处理训练中的传感器数据。
- [Apple 的高频传感器说明](https://developer.apple.com/videos/play/wwdc2023/10179/) 指出批次约每秒送达，需要运行中的健康训练。800 Hz 加速度和 200 Hz 设备动作是上限。代码逐项检查 isAccelerometerSupported、isDeviceMotionSupported 和训练状态；不支持时或批次出错时改用 CMMotionManager。真实速率按每个流的样本数和首尾时间计算。疑缺样本按相邻间隔与平滑间隔估计，不代表系统确切丢包数。
- 标准模式在抱石请求 25 Hz 设备动作，在高尔夫和实验请求 100 Hz。省电或起始电量低于 15% 时改为 20 Hz、降低定位精度并禁用批量高频。普通滑雪用气压和可选定位。手动力量训练不开运动传感器。暂停、回顾、结束时停采。串行处理与界面分开，界面约每秒刷新，系统可进一步降频。
- 普通训练保存摘要。滑雪和抱石另存一份高度曲线 UUID.curve，删记录时一起删。实验文件单独保存在应用支持目录并排除系统备份。设备首次解锁后允许后台访问。文件 SHA-256 用于发现损坏，不提供额外加密。传输只由用户触发。请在手机系统分享面板中仔细选择接收方。删除手机原件不会删除先前分享出去的副本。

## 高度曲线 BQH1

数错时用它查原因，也能用新算法重算（Curve.recount）。开头是 ASCII BQH1 和 8 字节小端 Double 起点（Unix 秒）。随后每 20 字节一点，五个小端 Float：距起点秒数、种类、三个数值。种类 0 高度（相对高度米、气压千帕、定位速度米每秒，没有则为 NaN），1 手腕在动，2 开始尝试，3 手动结束一趟或一次，4 开始或继续。没有坐标和心率。五小时约 360 KB，约每 30 秒写一次，应用被关掉最多少最后半分钟。真机上可用 Xcode 下载应用容器，在 Sports 目录找到它。

## BQS1 版本

开头四字节为 ASCII BQS1。随后每块为 4 字节小端无符号长度、32 字节 SHA-256、相应长度的二进制 plist。每块最多 256 条，标记、低频刷新和关闭时刷出。文件截断或校验失败将报错并保留原件。可用 Lab.scan 顺序读出损坏前的完整块。实验暂停后继续追加新段。CSV 每行有 unix_s、kind、label、values，values 是空格分隔的数值。JSONL 每行含 t、kind、values 和可选 label。时间为 Unix 秒。Core Motion 的开机时间戳通过每段的系统运行时间偏移换算。不同流可能交错到达，请按各流的 t 分析。

| kind | values 顺序 |
|---|---|
| info | 开机时间偏移，标签记录运动及系统版本 |
| acceleration | 原始三轴加速度，g |
| gyro | 原始三轴角速度，弧度每秒 |
| motion | 用户加速度 xyz、旋转速率 xyz、重力 xyz、姿态四元数 xyzw |
| altitude | 相对高度米、气压千帕 |
| absolute | 绝对海拔和精度，米 |
| gps | 纬度、经度、水平精度、垂直精度、速度米每秒、海拔米。负精度或负速度表示不可用 |
| heart | 回调时最近一次心率，每分钟次数，并非心电或逐搏时间 |
| marker | 空数组，label 保存用户选择的事件 |

仅允许本人处理和导出。没有把任何实验、视频、完整位置、高度曲线、心率流或健康能量传给网站与 AI。打开同步后，心率汇总会存到本人的网站账号，不给 AI。正式发布前还需核对 [Apple 审核指南 5.1.3](https://developer.apple.com/app-store/review/guidelines/#health-and-health-research)，发布隐私政策并按实际服务填写数据披露。

放下手腕后的行为按 Apple 的说明设置，还没在真手表上确认。体能训练让应用继续运行。[后台定位](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background)需要单独的 location 后台模式，并在取得许可后打开，只有体能训练不够。[体能训练中的震动](https://developer.apple.com/documentation/healthkit/running-workout-sessions)要求 audio 后台模式。
