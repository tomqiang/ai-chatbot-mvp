import type { Shape } from './level'

export const KINDS = {
  easy: { w: 13, h: 9, loops: 3, gap: 11, swaps: 0, coins: 3, rock: 2 },
  normal: { w: 17, h: 11, loops: 3, gap: 13, swaps: 2, coins: 4, rock: 2.6 },
  hard: { w: 21, h: 13, loops: 3, gap: 15, swaps: 4, coins: 5, rock: 3.2 },
} satisfies Record<string, Shape>

export const KIND_NAMES: [string, string][] = [
  ['easy', '轻松'],
  ['normal', '普通'],
  ['hard', '烧脑'],
]

export const LEVELS: (Shape & { seed: number; name: string; tip?: string })[] = [
  { name: '一起拐弯', seed: 8, w: 9, h: 7, loops: 0, gap: 40, swaps: 0, coins: 2, rock: 0, tip: '一个管左右，一个管上下。小鸟自己会往前跑，早一点按住就能拐弯。' },
  { name: '石头来了', seed: 1217, w: 13, h: 7, loops: 1, gap: 11, swaps: 0, coins: 3, rock: 1.7, tip: '石头会一直追。跑到旗子就安全了，被撞到也从旗子重来。' },
  { name: '绕远拿钱', seed: 2311, w: 13, h: 9, loops: 1, gap: 12, swaps: 0, coins: 4, rock: 1.9, tip: '金币常常在死路里，进去之前先说好谁来掉头。' },
  { name: '换手', seed: 3308, w: 13, h: 9, loops: 2, gap: 12, swaps: 1, coins: 3, rock: 1.7, tip: '踩到紫色格子，两个人管的方向会对调。' },
  { name: '小碎步', seed: 4263, w: 15, h: 9, loops: 1, gap: 13, swaps: 1, coins: 4, rock: 2.2 },
  { name: '换来换去', seed: 5376, w: 15, h: 11, loops: 2, gap: 13, swaps: 3, coins: 4, rock: 2.2 },
  { name: '岔路口', seed: 6403, w: 17, h: 11, loops: 5, gap: 14, swaps: 1, coins: 5, rock: 2.5 },
  { name: '别喊错', seed: 7135, w: 17, h: 11, loops: 3, gap: 14, swaps: 4, coins: 4, rock: 2.6 },
  { name: '跑起来', seed: 8043, w: 19, h: 11, loops: 3, gap: 16, swaps: 2, coins: 5, rock: 3 },
  { name: '一条心', seed: 9207, w: 21, h: 13, loops: 3, gap: 16, swaps: 5, coins: 6, rock: 3.2 },
]
