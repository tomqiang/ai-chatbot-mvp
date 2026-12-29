# 架构

bubuqishi.com 应用中心：`/` 是启动器，每个应用在 `/apps/<appId>`，
注册表 `shared/apps.ts` 是名字/链接/颜色/分组的唯一出处（首页图标、
各应用顶栏、应用总览都读它）。

## 目录

```
app/
  page.tsx              启动器（图标桌面 + 最近用过）
  apps/<appId>/         每个应用的路由壳（layout 套 AppFrame，page 引 features 组件）
  api/<...>/route.ts    API 路由（URL 稳定，不要改）
  changelog/            更新日志页 + entries.ts 数据（每条带 apps 归属）
  home/                 启动器组件
features/<appId>/       每个应用自己的组件/逻辑/存储；应用之间不互相 import
                        （例外：健身/日记复用故事书的 OpenAI client；
                        磕线把每天的尝试写进健身记录，用健身的存储和照片；
                        球场日记也写进健身记录和布布一二的日记，读挥杆和雪票规则；
                        运动教练 features/sports 读健身、球场、滑雪、挥杆四家的记录，
                        反过来谁都不 import 它，要放它的地方由 app/ 里的页面拼）
shared/
  apps.ts               应用注册表与分组
  lib/aiLimit.ts        全站 AI 每日上限（按账号，游戏另有小上限）
  lib/aiUsage.ts        应用总览账本：打开次数、最后使用、AI token 与估算成本
  lib/recentApps.ts     首页「最近用过」cookie（只记顺序，无时间）
  online/               两台设备联机（房间、收发、进房界面），所有双人游戏共用，见 docs/online.md
  ui/                   AppFrame、AppGlyph 图标、RecentAppsTracker 等
public/golf/            球场日记的页面（原生 JS）和球场表 courses.mjs
public/games/           静态游戏：ashlight（原生 JS）、animal-bomb-party /
                        animal-gold-miners（Godot 网页导出），next.config.js 重定向进入
tests/                  node:test，npm test 跑全部
```

## 约定

1. **新应用**：`shared/apps.ts` 注册 + 分组、`shared/ui/AppGlyph.tsx` 加图标、
   `app/apps/<id>/` 路由壳、`features/<id>/` 放实现、更新日志加一条（写 `apps`）。
2. **登录**：middleware 默认拦所有页面/API（例外见
   `features/website-lab/auth/access.ts` 的 exceptions）；受邀 Google 账号
   （`WEBSITE_LAB_ALLOWED_EMAILS`）才放行。本地开发没配 Google 时免登录预览，
   其他环境没配好就是锁死（fail-closed）。
3. **账号隔离**：服务端用 `getWorkoutUser()` 拿当前账号，Redis key 里只放
   `ownerKey` 哈希，不放邮箱原文。每个 API 路由自己再验一次用户，
   不只靠 middleware。
4. **AI 调用**：真正调 OpenAI 前先 `takeAiCall(user, use)`
   （`shared/lib/aiLimit.ts`，全站每天 300 次、两个游戏合计 150 次，可用环境变量改）。
   它同时记下调用者，之后每次真实调用用 `recordAiUsage(model, usage)` 记账到
   应用总览（失败不影响功能）。新 AI 功能要选一个 `AiUse` 并在
   `AI_USE_APP` 里映射到所属应用。
5. **打开记录**：`RecentAppsTracker` 在进入应用时记 cookie 顺序，
   并 POST `/api/overview/open` 记服务端打开次数/最后使用（同一次浏览每应用一次；
   三个静态游戏在 HTML 加载时由 /games/open.js 上报，入口点击只更新最近使用）。
6. **Redis key** 按功能加前缀（如 `wk:` 健身、`ai:calls:` 上限、
   `overview:` 总览账本），带日期的 key 用洛杉矶日期。
7. **文件存储**：Vercel Blob 私有库由健身照片和 Blender 素材库共用。免费额度任一项用超，
   整个库会锁 30 天，所以素材库的上传和下载都先过 `features/blender/lib/library.ts`
   里的 `LIMITS`。别的功能要存文件，也放进这个库时同样会占这份额度。
8. **数据库次数**：`shared/lib/dbMeter.ts` 在 Redis 客户端的发送队列上抽样计数，
   只在正式构建里生效，给应用总览的「全站资源」用。新客户端用
   `redisSocketOptions` 就自动算进去；升级 `redis` 大版本要重看它引用的内部文件。
9. **存档格式**只做向后兼容的加字段，不改已有字段含义；改之前先看对应 tests。

## 部署

Vercel（push main 自动部署）。日记夜间任务由 GitHub Actions 每小时
带 `CRON_SECRET` 调 `/api/cron/adventure`。数据库每晚由 Vercel 的定时任务
（`vercel.json`）调 `/api/cron/backup`，加密备份到 Backblaze，见 `docs/backup.md`。环境变量见 `.env.example`。
10. **运动教练**（`features/sports/`，页面在 `/apps/workout/coach`）见 `docs/sports-coach.md`。
