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
        ],
      },
      { source: '/swing/vendor/:path*', headers: [{ key: 'Cache-Control', value: 'private, max-age=31536000, immutable' }] },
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
    ]
  },
}

module.exports = nextConfig
