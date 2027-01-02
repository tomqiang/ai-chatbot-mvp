import { EarthSlider } from '@/features/earth/EarthSlider'
import { Civilization } from '@/features/earth/Civilization'
import { Campaign } from '@/features/earth/Campaign'
import { chapters, topics, type Period } from '@/features/earth/campaigns'
import styles from '@/features/earth/earth.module.css'
import Link from 'next/link'

export default function EarthPage({ searchParams }: { searchParams: { mode?: string; chapter?:string; year?:string } }) {
  const history = searchParams.mode === 'history'
  const chapter = searchParams.chapter==='states' || searchParams.chapter==='three' ? searchParams.chapter : null
  const year = Number(searchParams.year)
  return <div className={styles.sky}>
    <nav className={styles.modes} aria-label="选择时间轴">
      <Link href="/apps/earth" aria-current={!history ? 'page' : undefined}>大陆漂移</Link>
      <Link href="/apps/earth?mode=history" aria-current={history ? 'page' : undefined}>人类文明</Link>
    </nav>
    {history && <nav className={styles.chapters} aria-label="文明专题">
      <Link href="/apps/earth?mode=history" aria-current={!chapter ? 'page':undefined}>历代总览</Link>
      {(Object.keys(chapters) as Period[]).map(p=><Link key={p} href={'/apps/earth?mode=history&chapter='+p}
        aria-current={chapter===p?'page':undefined}>{topics[p]}</Link>)}
    </nav>}
    {history ? chapter ? <Campaign key={chapter+year} period={chapter} year={Number.isFinite(year)?year:undefined}/> : <Civilization /> : <EarthSlider />}
  </div>
}
