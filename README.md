# 应用中心（bubuqishi.com）

布布和一二的私人应用中心：一个 Next.js 站点里装了 24 个小应用，
用受邀的 Google 账号登录一次就能全部打开。数据按账号隔离存在 Redis，
AI 功能走 OpenAI，并有全站每日调用上限。

## Apple Watch 与 iPhone · BUBUQISHI Sports

**开发接手**　网站、iPhone 和手表共用 `main`。先同步 `origin/main`，再看[产品评审与优先待办](docs/apple-watch-review.md)，按任务编号核对[开发交接日志](docs/apple-watch-dev-log.md)。每次推送时更新对应任务和日志，分别记录源码、网站发布、设备安装与数据回执。安装见[真手表安装步骤](docs/apple-watch-setup.md#watch-install)。

手表离线记录滑雪、抱石、高尔夫和健身。手机用 SwiftUI 呈现[运动首页](docs/apple-watch-setup.md#phone-hybrid)，从首页直接进入网站的八个运动页面。手机还提供本机与网站历史、可选的 Apple 健康摘要、实时活动和挥杆视频回放。见[四项功能上手与验收](docs/apple-watch-setup.md#phone-four)。第一次运行可直接用模拟器，真实传感器精度和续航仍待 Series 10 验证。

- [原生工程说明](apple/README.md) · [安装与签名](docs/apple-watch-setup.md) · [验证命令](docs/apple-watch-testing.md)
- [里程碑、测试结果与截图](docs/apple-watch-roadmap.md) · [账号与同步契约](docs/apple-watch-sync.md)

## 应用一览

注册表在 `shared/apps.ts`（名字、链接、颜色、分组的唯一出处），首页按组排图标：

| 分组 | 应用 |
| --- | --- |
| 日常 | 健身记录（含运动教练）、磕线、动漫日语、滑雪 · Summit at Snoqualmie、球场日记、挥杆分析、Blender 素材库 |
| 故事 | 故事书、布布和一二的日记、布布和一二的小屋 |
| 游戏 | 烬灯 ASHLIGHT、动物爆爆派对、一二布布：黄金矿洞、打烊以后、双人迷宫、暗网潜行：Zero-Day Duo、双人审讯室、弹橡皮、课桌乱斗、连连看 |
| 更多 | 应用总览、一二布布决策转盘、Website Lab · 网站实验室、一二宝宝的游乐场 |

- **应用总览**（`/apps/overview`）：每个应用最后使用时间、打开次数、
  AI 调用/token/估算成本、最近更新。记录从 2026-12-22 开始，只看自己账号。
  最上面的「全站资源」是整个网站的总数和免费上限（上限写在
  `features/overview/resources.ts`）。
- 烬灯、动物爆爆派对、黄金矿洞是静态游戏（`public/games/`），
  `/apps/<id>` 由 `next.config.js` 重定向到游戏的 `index.html`。
  两个 Godot 游戏共用 `public/games/godot-4.7.1/` 里的引擎；重新导出时引擎没换，
  就别把新的 `index.wasm` 提交进来。
- 挥杆分析的视频只在设备上分析，不上传；保存的只是数字。

## 技术栈

Next.js 14（App Router）+ React 18 + TypeScript，Redis（`redis` 客户端），
NextAuth v4（Google 登录 + 邀请名单），OpenAI API，Three.js（小屋），
Vercel Blob（照片和素材）。部署在 Vercel，域名 bubuqishi.com。

## 本地开发

```bash
npm install
cp .env.example .env.local   # 按注释填；不填 Google 登录时本地预览免登录
npm run dev                  # http://localhost:3000
```

没有 Redis 时，依赖数据的页面会报错或降级提示；纯前端应用照常能开。

## 检查

```bash
npm test          # node:test 全部测试（tsx 跑 tests/*.test.ts 和 *.test.cjs）
npm run typecheck # tsc --noEmit
npm run lint
npm run build
npm run eval:workout  # 健身记录 AI 解析的 eval（要真实 OpenAI key）
```

当前分支没有配置上述检查的 GitHub Actions 工作流。提交前请按改动范围在本地运行检查。原生应用另见[测试手册](docs/apple-watch-testing.md)。

## 环境变量

见 `.env.example`，每项都有注释。生产必填：`OPENAI_API_KEY`、`REDIS_URL`、
Google 登录五项（`GOOGLE_CLIENT_ID/SECRET`、`NEXTAUTH_SECRET/URL`、
`WEBSITE_LAB_ALLOWED_EMAILS`）。可选：各模型名、AI 每日上限、
`CRON_SECRET`（日记夜间任务，GitHub Actions 和 Vercel 两边同值）、
`LOG_LLM`/`ADMIN_KEY`（LLM 日志）、`ADMIN_CLEAR_SECRET`、`DEBUG_TOOLS`。

## 更多

- 架构与约定：`ARCHITECTURE.md`
- 全站检查和打分：`docs/product-audit.md`
- 更新日志：站内 `/changelog`，数据源 `app/changelog/entries.ts`
  （每条要写 `apps` 归属，应用总览靠它找最近更新）
- 每晚自动备份和怎么恢复：`docs/backup.md`
- 日记夜间任务：`docs/adventure.md`；登录配置：`docs/website-lab-login.md`
