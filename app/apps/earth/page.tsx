import { EarthSlider } from '@/features/earth/EarthSlider'
import { Civilization } from '@/features/earth/Civilization'
import styles from '@/features/earth/earth.module.css'
import Link from 'next/link'

export default function EarthPage({ searchParams }: { searchParams: { mode?: string } }) {
  const history = searchParams.mode === 'history'
  return <div className={styles.sky}>
    <nav className={styles.modes} aria-label="选择时间轴">
      <Link href="/apps/earth" aria-current={!history ? 'page' : undefined}>大陆漂移</Link>
      <Link href="/apps/earth?mode=history" aria-current={history ? 'page' : undefined}>人类文明</Link>
    </nav>
    {history ? <Civilization /> : <EarthSlider />}
  </div>
}
