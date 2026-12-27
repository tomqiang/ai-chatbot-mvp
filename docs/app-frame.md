# 统一外框

除了整屏的游戏，每个 app 都用同一个外框 `shared/ui/AppFrame.tsx`：左边返回应用中心，中间图标和名字，右边「更多」。页面顶部和主按钮的颜色跟着这个 app 的图标走。

## 新 app 怎么接

1. 在 `shared/apps.ts` 登记。`gradient` 是图标的渐变，`tint` 是按钮用的亮色，要和图标同一个色系，上面放深色字看得清（`tests/app-frame.test.ts` 会查对比度）。
2. `app/apps/{id}/layout.tsx`：

```tsx
export default function Layout({ children }: { children: ReactNode }) {
  return <AppFrame appId="{id}">{children}</AppFrame>
}
```

「更多」里想加这个 app 自己的入口（比如设置），传 `menu={[{ href, label }]}`。能单独装到主屏幕的 app 传 `hideBarWhenInstalled`。

## 样式里能直接用的

| 变量 | 用在哪 |
| --- | --- |
| `var(--app)` | 主按钮、选中、进度条、焦点框 |
| `var(--on-app)` | 放在 `--app` 上面的字 |
| `var(--app-bar)` | 顶栏高度，含刘海。整屏页面写 `calc(100dvh - var(--app-bar))` |

卡片：圆角 20px，边框 `rgba(255, 255, 255, 0.13)`，半透明白底。按钮：全圆角，至少 44px 高。

有自己含义的颜色不用跟着改，比如磕线的薄荷绿是「过了」，健身三种运动各有颜色。

## 共用的零件

- 删除、放弃、重来之前：`if (!(await ask('删掉这个目标？', { yes: '删掉', danger: true }))) return`（`shared/ui/ask.ts`）。不要用 `window.confirm`。
- 整页在读：`<Loading>正在读取…</Loading>`；没读出来：`<Trouble onRetry={load}>…</Trouble>`（`shared/ui/States.tsx`）。

## 不用外框的

- 烬灯：返回在标题菜单里。动物爆爆派对、黄金矿洞：左边的返回按钮来自 `public/games/home.js`。
- 小屋：整屏 3D 场景，有自己的木色顶栏，返回按钮在同一个位置。
