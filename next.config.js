/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The swing model and its runtime are ~20 MB and sit in versioned folders.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          // 日语跟读要用麦克风（self）；摄像头、定位、支付、USB 全站都不用。
          { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self), payment=(), usb=()' },
        ],
      },
      { source: '/swing/vendor/:path*', headers: [{ key: 'Cache-Control', value: 'private, max-age=31536000, immutable' }] },
      // 两个 Godot 游戏共用的引擎，文件夹名带版本号，换引擎就换文件夹
      { source: '/games/godot-4.7.1/:path*', headers: [{ key: 'Cache-Control', value: 'private, max-age=31536000, immutable' }] },
      // 日语音频和小屋素材很少变：浏览器缓存一周，过期先用旧的再后台刷新。
      // private 保证只进浏览器缓存，不进共享 CDN（全站要登录）。
      { source: '/audio/:path*', headers: [{ key: 'Cache-Control', value: 'private, max-age=604800, stale-while-revalidate=86400' }] },
      { source: '/toyshop/:path*', headers: [{ key: 'Cache-Control', value: 'private, max-age=604800, stale-while-revalidate=86400' }] },
      { source: '/cottage/:path*', headers: [{ key: 'Cache-Control', value: 'private, max-age=604800, stale-while-revalidate=86400' }] },
    ]
  },
  // 烬灯 is a plain HTML game served as-is from public/games/ashlight. Its scripts and
  // assets use relative paths, so it has to open at .../index.html, not at /apps/ashlight.
  async redirects() {
    return [
      { source: '/apps/ashlight', destination: '/games/ashlight/index.html', permanent: false },
      { source: '/games/ashlight', destination: '/games/ashlight/index.html', permanent: false },
      // 动物爆爆派对 is Tom's Godot 4.7 project (github.com/tomqiang/animal-bomb-party) exported
      // for the web without threads, so it needs no special COOP/COEP headers.
      { source: '/apps/animal-bomb-party', destination: '/games/animal-bomb-party/index.html', permanent: false },
      { source: '/games/animal-bomb-party', destination: '/games/animal-bomb-party/index.html', permanent: false },
      // 一二布布：黄金矿洞 is Tom's Godot 4.7 project (github.com/tomqiang/animal-gold-miners),
      // also a single-threaded web export.
      { source: '/apps/animal-gold-miners', destination: '/games/animal-gold-miners/index.html', permanent: false },
      { source: '/games/animal-gold-miners', destination: '/games/animal-gold-miners/index.html', permanent: false },
      // 两个游戏是同一版 Godot 导出的，index.wasm（39.5 MB）一模一样，只放一份：
      // 部署小一半，玩过一个再开另一个也不用重新下载。
      // 重新导出时：引擎没换就删掉新的 index.wasm；换了就放进新的 godot-x.y.z 文件夹，改这里。
      ...['animal-bomb-party', 'animal-gold-miners'].map((game) => ({
        source: `/games/${game}/index.wasm`,
        destination: '/games/godot-4.7.1/index.wasm',
        permanent: false,
      })),
    ]
  },
}

module.exports = nextConfig
