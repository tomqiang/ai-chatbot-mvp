import { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    lang: 'zh-CN',
    name: '应用中心',
    short_name: '应用中心',
    description: '运动、日记、故事书、小屋、日语和两个人一起玩的游戏，都在这里',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#07080c',
    theme_color: '#07080c',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    // 长按主屏幕图标（安卓、电脑）直接进去
    shortcuts: [
      { name: '记一次训练', url: '/apps/workout' },
      { name: '记一场球', url: '/apps/golf#new' },
      { name: '写今天的随记', url: '/apps/adventure' },
      { name: '背单词', url: '/apps/japanese' },
    ],
  }
}
