/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // 烬灯 is a plain HTML game served as-is from public/games/ashlight. Its scripts and
  // assets use relative paths, so it has to open at .../index.html, not at /apps/ashlight.
  async redirects() {
    return [
      { source: '/apps/ashlight', destination: '/games/ashlight/index.html', permanent: false },
      { source: '/games/ashlight', destination: '/games/ashlight/index.html', permanent: false },
    ]
  },
}

module.exports = nextConfig
