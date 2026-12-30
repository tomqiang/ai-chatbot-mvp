# BUBUQISHI Sports · 布布骑士运动

**继续开发先同步 `main`**。从[评审与待办](../docs/apple-watch-review.md)选择任务，在[交接日志](../docs/apple-watch-dev-log.md#next)看接手顺序、已定的界面和测试的坑。网站和两端 App 共用这一条主线。任务状态集中在评审表，实际运行结果按时间写入日志。

在 Xcode 打开 [BubuSports.xcodeproj](BubuSports.xcodeproj)，手机选 BubuSports，手表选 BubuSportsWatch。用 Debug 在模拟器先试，无需账号或证书。手机目标还内嵌 SportsLive 实时活动扩展。手表可以独立启动。苹果健康、定位和向网站上传默认关闭。

- [新版首页、网页授权与真机验收](../docs/apple-watch-setup.md#phone-hybrid)
- [手机四项功能与验收](../docs/apple-watch-setup.md#phone-four)
- [第一次安装](../docs/apple-watch-setup.md)
- [工程与数据边界](../docs/apple-watch-architecture.md)
- [传感器与文件](../docs/apple-watch-sensors.md)
- [识别算法](../docs/apple-watch-algorithms.md)
- [授权、同步与冲突](../docs/apple-watch-sync.md)
- [测试与采集方法](../docs/apple-watch-testing.md)
- [首版记录与限制](../docs/apple-watch-roadmap.md)

Shared 是手机和手表共用的 Foundation 源码，同时构成独立的 SportsCore Swift 包。Bridge 包含两端的 WatchConnectivity 和详情显示。Watch 与 Phone 各有一个 SwiftUI 入口。原生工程无外部包依赖。球场离线副本取自网站表，修改网站球场表后在仓库根目录执行 `node apple/export-courses.mjs`。保留原数据的 OpenGolfAPI 来源标注和 [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) 许可，不把球场中心当成果岭坐标。

移动端调用正式域名。网站接口已上线。请先按[真表安装步骤](../docs/apple-watch-setup.md#watch-install)完成配对和签名。首次试机请先用未登录模式。不要把正式账号或密钥写进工程。

## 首页和运动网页

首页在 [Dashboard.swift](Phone/Dashboard.swift)，问候与网站默认主题沿用同样的时段、图标布局和渐变。网站更新五枚运动图标后，在仓库根目录执行 `python3 scripts/phone-glyphs.py` 重新导出并检查 Xcode 资源。名称、颜色和新增路由需要同步检查。SwiftUI 首页和手机原生功能更新需要重新安装。

[SportsPage.swift](Shared/SportsPage.swift) 定义入口、站点和导航边界。[SportsBrowser.swift](Phone/SportsBrowser.swift) 用 WebKit 打开网站运动页面。新版使用 SwiftUI NavigationStack 承担系统返回、侧滑、标题和工具栏。网站仅在运动会话和新版客户端标记同时存在时隐藏网页顶栏，旧版继续使用 [SportsShell](../shared/ui/SportsShell.tsx) 的返回和更多菜单。客户端标记只控制显示。账号与自动同步见[授权范围](../docs/apple-watch-sync.md#sports-web)。开发时保留系统登录窗口，禁止将原生令牌注入网页。真实账号不用于自动测试。
