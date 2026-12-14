'use client'

import Image from 'next/image'

/**
 * 一二宝宝的游乐场 - 主组件
 *
 * 所有 UI、状态、逻辑都在这里
 * 可以创建子组件在 features/playground/components/
 * 可以创建工具函数在 features/playground/lib/
 */
const glass = {
  background: 'linear-gradient(180deg, rgba(255,255,255,0.075), rgba(255,255,255,0.025))',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: '22px',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
} as const

export default function PlaygroundApp() {
  return (
    <div style={{ padding: '48px 20px 64px', maxWidth: '1000px', margin: '0 auto' }}>
      <header style={{ marginBottom: '40px', textAlign: 'center' }}>
        <h1
          style={{
            fontSize: 'clamp(32px, 6vw, 48px)',
            fontWeight: 700,
            margin: 0,
            letterSpacing: '-0.01em',
            background: 'linear-gradient(180deg, #fff 30%, rgba(255,255,255,0.6))',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
          }}
        >
          一二宝宝的游乐场
        </h1>
        <p style={{ fontSize: '17px', color: 'rgba(255,255,255,0.6)', marginTop: '12px' }}>
          欢迎来到游乐场！在这里可以尽情玩耍
        </p>
      </header>

      <main style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {/* 一二的自我介绍 */}
        <section style={{ ...glass, padding: '28px' }}>
          <h2 style={{ fontSize: '20px', fontWeight: 600, color: '#fff', margin: '0 0 20px' }}>
            一二的自我介绍
          </h2>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <div
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: '600px',
                borderRadius: '14px',
                overflow: 'hidden',
                boxShadow: '0 24px 60px -20px rgba(0, 0, 0, 0.7)',
              }}
            >
              <Image
                src="/yier-resume.jpeg"
                alt="一二的简历"
                width={600}
                height={800}
                style={{ width: '100%', height: 'auto', display: 'block' }}
                priority
              />
            </div>
          </div>
        </section>

        {/* 游乐场内容区域 */}
        <section
          style={{
            ...glass,
            padding: '28px',
            background:
              'radial-gradient(420px 200px at 0% 0%, rgba(251,191,36,0.22), transparent 70%), linear-gradient(180deg, rgba(255,255,255,0.075), rgba(255,255,255,0.025))',
            border: '1px solid rgba(251,191,36,0.3)',
          }}
        >
          <p style={{ color: 'rgba(255,255,255,0.75)', lineHeight: 1.8, fontSize: '16px', margin: 0 }}>
            <strong style={{ color: '#fcd34d' }}>游乐场已经准备好啦！</strong>
            <br />
            在这里可以开始实现你的功能。
            <br />
            所有状态、逻辑、UI 都应该在这个组件或其子组件中。
          </p>
        </section>
      </main>
    </div>
  )
}
