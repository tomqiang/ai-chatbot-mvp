# BUBUQISHI Sports · 布布骑士运动

**继续开发从[交接日志](../docs/apple-watch-dev-log.md)开始**。先同步 `main`，再按日志选择下一项任务。网站和两端 App 共用这一条主线。日志记录了源码分工、需要保留的行为、已知风险和验收方法。

在 Xcode 打开 [BubuSports.xcodeproj](BubuSports.xcodeproj)，手机选 BubuSports，手表选 BubuSportsWatch。用 Debug 在模拟器先试，无需账号或证书。手机目标还内嵌 SportsLive 实时活动扩展。手表可以独立启动。苹果健康、定位和向网站上传默认关闭。

- [手机四项功能与验收](../docs/apple-watch-setup.md#phone-four)
- [第一次安装](../docs/apple-watch-setup.md)
- [工程与数据边界](../docs/apple-watch-architecture.md)
- [传感器与文件](../docs/apple-watch-sensors.md)
- [识别算法](../docs/apple-watch-algorithms.md)
- [授权、同步与冲突](../docs/apple-watch-sync.md)
- [测试与采集方法](../docs/apple-watch-testing.md)
- [当前进度与限制](../docs/apple-watch-roadmap.md)

Shared 是手机和手表共用的 Foundation 源码，同时构成独立的 SportsCore Swift 包。Bridge 包含两端的 WatchConnectivity 和详情显示。Watch 与 Phone 各有一个 SwiftUI 入口。原生工程无外部包依赖。球场离线副本取自网站表，修改网站球场表后在仓库根目录执行 `node apple/export-courses.mjs`。保留原数据的 OpenGolfAPI 来源标注和 [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) 许可，不把球场中心当成果岭坐标。

移动端调用正式域名。网站接口已上线。请先按[真表安装步骤](../docs/apple-watch-setup.md#watch-install)完成配对和签名。首次试机请先用未登录模式。不要把正式账号或密钥写进工程。
