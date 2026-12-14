# 健身记录解析 eval

检查 AI 把一句话或一张截图读成训练记录时读得对不对。用的是网站上同一个 `parseWorkout`，所以改了提示、换了模型或换了 API 之后跑一次，就知道是变好了还是变差了。

## 怎么跑

```bash
npm install
npm run eval:workout
```

- 需要 `OPENAI_API_KEY`，没设的话会从 `.env.local` 读。每个样例调用一到两次 API，花的是这个 key 的额度。
- 第一次跑时 npx 会问要不要下载 `tsx`，选 y。
- `npm run eval:workout -- --only golf`：只跑 id 里带 golf 的样例。
- `npm run eval:workout -- --repeat 3`：每个样例跑 3 次，看结果稳不稳。
- 换模型：`WORKOUT_MODEL=别的模型 npm run eval:workout`。

结果会打印出来，也存一份 JSON 到 `results/`（不会提交）。

## 怎么看结果

- **全对的样例**：一条样例里所有字段都对、没有多出记录才算对。
- **字段正确率**：所有被检查的字段里对了多少，比全对率更细。
- 错的字段会写出“应该是 X，得到 Y”。

## 样例怎么写

`cases.json` 里每条是一个输入和标准答案：

- 数字写换算之后保存的值（默认磅、码、mph）。比如“60kg”写 132.3。数字差 0.15 以内算对。
- 只检查写出来的字段。写 `null` 表示 AI 也必须留空，用来查它有没有编数字。
- 列表（组、球、路线）要条数一样。
- 高尔夫练习场 `"club": null` 表示没说是哪支杆，网站会让你选。
- `"unknown": true` 表示这个动作不在动作列表里。

## 用你自己的截图

这个 repo 是公开的，别把自己的照片放进 `cases.json`。放进 `local/` 文件夹：

```
evals/workout-parse/local/cases.json
evals/workout-parse/local/topgolf-1.jpg
```

`local/cases.json` 格式一样，多一个 `images` 写文件名：

```json
{ "cases": [
  { "id": "golf-topgolf-photo", "input": "", "images": ["topgolf-1.jpg"],
    "expect": { "entries": [{ "sport": "golf", "mode": "range", "club": null,
      "shots": [{ "carry": 86.4, "ballSpeed": 74, "hangTime": 3.5, "height": 38.9, "curve": -8.5, "total": null }] }] } }
] }
```

`local/` 和 `results/` 都在 .gitignore 里，不会推上去。
