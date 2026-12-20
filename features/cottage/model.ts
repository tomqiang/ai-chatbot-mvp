import { defaults, fits, type Zone, type Positions } from './placement'
export const sections = {
  sofa: '沙发',
  rug: '地毯',
  wall: '墙纸',
  tea: '茶几',
  left: '摆件一',
  right: '摆件二',
}
export type Slot = keyof typeof sections
export const settings = Object.keys(sections) as Slot[]
export const accents = ['fern', 'lamp', 'pine', 'flowers', 'books', 'none'] as const
export const choices = {
  sofa: ['sage', 'peach', 'blue', 'lilac', 'butter'],
  rug: ['honey', 'berry', 'wave', 'cloud', 'melon'],
  wall: ['cream', 'mint', 'rose', 'blush', 'aqua'],
  tea: ['oak', 'cake', 'radio'],
  left: accents,
  right: accents,
} as const
export type Item = (typeof choices)[Slot][number]
export type Layout = Record<Slot, Item>
// name, price, swatch
export const goods: Record<Item, [string, number, string]> = {
  lilac: ['香芋牛奶', 0, '#b99adc'],
  butter: ['黄油曲奇', 0, '#f6be6a'],
  cloud: ['樱花糖霜', 0, '#f4a7be'],
  melon: ['薄荷苏打', 0, '#7fc8b2'],
  blush: ['草莓牛奶', 0, '#ffced5'],
  aqua: ['晴空蓝', 0, '#bce3ec'],
  sage: ['鼠尾草双人座', 0, '#84aa8b'],
  peach: ['蜜桃贝壳椅', 60, '#ed9280'],
  blue: ['海盐条纹沙发', 80, '#72a2bd'],
  honey: ['蜂蜜小雏菊', 0, '#e9ad57'],
  berry: ['莓果编织毯', 40, '#ca6771'],
  wave: ['湖畔涟漪', 50, '#65a6aa'],
  cream: ['燕麦奶油', 0, '#f9dfb1'],
  mint: ['青柠细条纹', 30, '#abd4b8'],
  rose: ['蔷薇花墙', 50, '#e8aea5'],
  oak: ['橡木热可可', 0, '#ba7953'],
  cake: ['草莓下午茶', 60, '#f38f9d'],
  radio: ['胡桃木收音机', 80, '#945845'],
  fern: ['陶盆龟背竹', 0, '#529378'],
  lamp: ['奶油落地灯', 0, '#f1bc69'],
  pine: ['星光圣诞树', 80, '#287661'],
  flowers: ['向日葵花篮', 30, '#ffc338'],
  books: ['床头故事架', 50, '#c68862'],
  none: ['留空', 0, '#eee2d5'],
}
export const initial: Layout = { sofa: 'sage', rug: 'honey', wall: 'cream', tea: 'oak', left: 'fern', right: 'lamp' }
export const welcome = 100
export const perDay = 20
export type Extension = {
  annex?: Partial<Record<'bedroom' | 'study', Layout>>
  positions?: Partial<Record<Zone, Positions>>
}
export function decor(home: Extension & { layout: Layout }, zone: Zone): Layout {
  if (zone === 'living') return home.layout
  return (
    home.annex?.[zone] ??
    (zone === 'bedroom'
      ? { ...initial, sofa: 'lilac', rug: 'cloud', wall: 'blush', left: 'lamp', right: 'fern' }
      : { ...initial, sofa: 'butter', rug: 'melon', wall: 'aqua' })
  )
}
export type Room = Extension & {
  layout: Layout
  owned: Item[]
  places: string[]
  revision: number
  guest?: string
  code?: string
}
export type Wallet = { spent: number; visiting?: string }
export type Snapshot = Extension &
  Pick<Room, 'layout' | 'owned' | 'places' | 'revision'> & {
    paired: boolean
    visiting: boolean
    days: number
    balance: number
    owner: string
    code?: string
  }
export function newRoom(): Room {
  return {
    layout: { ...initial },
    owned: (Object.keys(goods) as Item[]).filter((k) => !goods[k][1]),
    places: [],
    revision: 0,
  }
}
export class ActionError extends Error {}
export function furnish(room: Room, wallet: Wallet, days: number, slot: Slot, item: Item, zone: Zone = 'living') {
  const changed = { ...decor(room, zone), [slot]: item }
  if (!(choices[slot] as readonly string[]).includes(item)) throw new ActionError('这件家具不适合这里。')
  if (!fits(zone, changed, room.positions?.[zone] ?? defaults(zone)))
    throw new ActionError('摆件的位置被占了，请先移开其他家具。')
  if (!room.owned.includes(item)) {
    const price = goods[item][1]
    if (wallet.spent + price > welcome + days * perDay) throw new ActionError('金币不够，去记录一次训练吧。')
    wallet.spent += price
    room.owned.push(item)
  }
  if (zone === 'living') room.layout = changed
  else room.annex = { ...room.annex, [zone]: changed }
}
