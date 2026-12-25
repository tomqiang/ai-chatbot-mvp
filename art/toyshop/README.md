# 「打烊以后」的画面

全部由脚本在 Blender（`pip install bpy numpy pillow`）里建模、渲染，没有用外面的素材。

- `lib.py`、`kit.py`：材质、玩具、镜头
- `rooms.py`：两间房；`close.py`：走近看的画面和所有小物件
- `pack.py`：转成 `public/toyshop/*.webp`，同时把每样东西在画面上的位置写进 `features/toyshop/lib/shell/art.ts`

```
mkdir -p art && SPP=48 python rooms.py shop && SPP=48 python rooms.py work
SPP=48 python close.py iso front floor house robot music register cabinet shelf pack door end cork wood
python pack.py
```
