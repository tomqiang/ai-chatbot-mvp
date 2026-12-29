# 导出自己的数据

入口：应用总览最下面的「我的数据」，或者它的「更多 > 下载我的数据」。接口：`GET /api/overview/export?part=all|json|photos`，要登录，只读自己账号的，同一种 20 秒内只能导一次。

| part | 得到什么 |
| --- | --- |
| `all` | zip：`全部数据.json`、`表格/*.csv`、`日记.md`、`故事书/*.md`、`说明.txt` |
| `json` | 只有 `全部数据.json` 那一份 |
| `photos` | zip：日记的照片，一天一张 |

## JSON 的样子

```json
{
  "schema": "bubuqishi-export",
  "version": 1,
  "exportedAt": "2026-12-27T00:00:00.000Z",
  "apps": { "workout": {}, "coach": {}, "golf": {}, "climb": {}, "ski": {}, "swing": {}, "japanese": {}, "diary": [], "story": [], "cottage": {}, "blender": {}, "games": {} },
  "problems": []
}
```

`apps` 下面每一项就是那个 app 自己存的样子，字段的意思看各自的 `schema.ts`。某个 app 读不出来时它不在 `apps` 里，名字写进 `problems`，别的照常导出。

改了字段的意思或去掉字段，就把 `VERSION`（`features/overview/export/collect.ts`）加一，在这里记一行。只是多了字段不用加。

- 第 1 版（2026-12-27）：最初的样子。

只有照片、还没有文字或故事章节的日子也会列在 JSON 和日记 Markdown 里。照片文件名与单独下载的日记照片包对应。

## 不在里面的

- Blob 里的照片和 Blender 文件的原件，以及它们的存放地址。
- 只在本机的东西：草稿、没同步的记录、声音开关、部分游戏的局数。
- AI 写过的总结和用量统计。
- 手表那一场的明细（每趟、每次、每球、心率）。每晚的自动备份里有，见 `docs/backup.md`。
- 小屋里另一个人的账号信息和邀请码。

## 为什么没有「导入」

导回去要决定和现有记录怎么合并，弄错会盖掉新的。真要做的话：先显示会加几条、改几条，默认只补没有的，绝不整份覆盖。
