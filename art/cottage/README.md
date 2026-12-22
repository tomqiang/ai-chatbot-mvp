# 小屋的 Blender 模型

在 Blender 中编辑 `Together.blend`（日常）、`Winter.blend`（飘雪）和 `Interiors.blend`（家具）。网站读取 `public/cottage` 中的 GLB。保存 Blender 文件后需要重新导出。

以下命令在仓库根目录运行，使用 Blender 5.3 和安装过开发依赖的 Node 环境。只需运行改动过的场景对应的 Blender 命令，最后运行压缩脚本。

```sh
blender -b art/cottage/Together.blend --python-exit-code 1 -P art/cottage/export_friends.py
blender -b art/cottage/Winter.blend --python-exit-code 1 -P art/cottage/export_friends.py
blender -b art/cottage/Interiors.blend --python-exit-code 1 -P art/cottage/export_details.py
node art/cottage/compress.cjs
```

- 角色的 Root、Head、Eye、Paw 和 Hug 等节点供网页定位和控制动作。导出时会把两个角色分别移到原点。脚本沿下颌保留面部网格，向下延伸至躯干，生成连续的 Coat 网格。网页用两根骨骼控制身体和头部，肩部随转头动作平滑弯曲。修改头像时请保留下颌附近的水平边环。
- 家具的基础形状和互动由 `features/cottage/room.ts` 和 `themes.ts` 控制。导出脚本按家具原点合并细节，保留顶点颜色。包含「 · 」的基础网格、动态窗景、时钟指针和火焰由网页绘制。更改家具尺寸时请同步调整网页的基础形状和摆放范围。
- 共享部件取自 `01` 客厅，床和画桌分别取自 `02` 卧室、`03` 书房，圣诞树取自 `04` 冬日客厅。其他配色由网页控制。
- `compress.cjs` 使用 meshoptimizer 压缩未处理的 GLB。运行 `npx tsx --test tests/cottage-models.test.ts` 检查网页能否加载模型并找到互动节点。
