# 验证手册

## 自动测试

从仓库根目录执行。Xcode 的 scheme 由工程内的目标生成。若模拟器名称不同，先用 xcrun simctl list devices available 查看本机型号。UI 测试使用模拟器独立测试目录。

```sh
swift test --package-path apple
xcodebuild -project apple/BubuSports.xcodeproj -scheme SportsTests -destination 'platform=iOS Simulator,name=iPhone 18 Pro,OS=27.3' test
xcodebuild -project apple/BubuSports.xcodeproj -scheme WatchUITests -destination 'platform=watchOS Simulator,name=Apple Watch Series 12 (42mm)' -destination 'platform=watchOS Simulator,name=Apple Watch Series 12 (46mm)' test
xcodebuild -project apple/BubuSports.xcodeproj -scheme BubuSports -destination 'generic/platform=iOS Simulator' build
npm ci
npm test
npm run typecheck
npm run lint
npm run build
```

本机 Redis 专项集成测试只接受下面的测试 URL，使用随机测试账号，不要传入真实凭证。先在单独终端启动临时实例，退出时在该终端按 Ctrl+C。

```sh
redis-server --bind 127.0.0.1 --port 16481 --save "" --appendonly no
# 另一终端
WATCH_TEST_REDIS=local REDIS_URL=redis://127.0.0.1:16481/15 node_modules/.bin/tsx --test tests/watch.test.ts
```

## 真机第一轮

请先看[安装指南](apple-watch-setup.md)。使用自己和同意参与者的设备，分账号测试。不要刻意摔落。模拟器里的文件、识别次数、计时和心率不能作为传感器精度证据。

1. 用 Debug 实验室录静止、步行和正常挥杆各一小段。记录开始日期、型号、手腕、表冠方向、系统版本、高频开关、健康授权、实测频率、缺样数。试一次关闭定位，再试一次允许。尽量在安全停稳后标记。
2. 手机不在身边时连续完成两场。记录中抬腕、放下、锁屏、暂停 20 秒、接电话。另做一次短测，在保存前关闭应用再打开。比较检查点、健康 App 的训练数、开始日、活动时长和手记事件数。
3. 网站接口部署后，先关闭网站同步，验证「已传到手机」。手机断网，开启同步，重连后检查状态和网站日记。重试同一记录两次，另在网页改笔记、改计数和删除关联记录，确认不重复且冲突被提示。再测试切换两账号、退出仍有排队记录、跨午夜、时区变化和延迟几小时后重连。重装测试请用不含唯一记录的设备。
4. 从手机「手表」页选实验，先校验并回放。需要分析时手动导出 JSONL 或 CSV，删去不愿分享的 gps、heart 行。仅分享本人允许的最小片段和下表，切勿附带登录凭证、私人视频或他人记录。也可以只提供统计结果和错误截图。

| 日期与运动 | 标签时段 | 人工真值 | 设备结果 | 误判、漏记和环境 |
|---|---|---|---|---|
| 待填 | 开始和结束时间 | 趟数、岩点、球杆或组次 | 确认数、高度或节奏 | 佩戴方向、异常和缺样 |

## 精度目标，尚未验收

- 滑雪至少 20 趟，覆盖多次缆车、不同难度、短停和长停。对照人工分段和已知地形，目标分段正确率至少 90%，总垂降相对误差不高于 10%。
- 抱石至少 30 次，含正常完攀、自然失败、主动下来、横移和静止抬手。记录可用高度比例和相对已知岩点高度的绝对误差中位数。目标在可靠测量中不高于 0.5 米。单独评估尝试提示，不自动判定成败。
- 高尔夫至少 50 次已确认全挥杆，另收试挥、半挥、走动、捡球和取杆。按杆型、左右手和佩戴方向分层。目标全挥杆查准率和召回率均至少 90%。自愿使用本地视频时人工对齐时间，单独统计节奏误差和真实触球分类。
- 力量训练逐动作核对人工组次、重量和休息结束时间。现阶段不宣传自动计次。

把不同日期或不同人划分为调参集和保留验证集。只在前者调整阈值。按运动记录真阳性 TP、误报 FP、漏报 FN。查准率为 TP/(TP+FP)，召回率为 TP/(TP+FN)，分母为零记为不可用。记录高度误差、缺失比例和频率分布。没有足够样本则保持实验状态。

## 续航，尚未实测

用常规模式、省电模式分别记录。仅短时实验和练习场另测高频。长时间活动避免全程运行原始实验录制。每小时耗电百分点约为起止电量百分点之差除以总小时数。无数值表示未测。

| 场景 | 目标时长 | 起止电量 | 每小时耗电 | 定位与采样设置 | 缺样、发热、中断 |
|---|---|---|---|---|---|
| 抱石 | 30 分钟 | — | — | — | — |
| 力量 | 60 分钟 | — | — | — | — |
| 练习场 | 60 分钟 | — | — | — | — |
| 下场 | 4–5 小时 | — | — | — | — |
| 滑雪 | 4–6 小时 | — | — | — | — |
