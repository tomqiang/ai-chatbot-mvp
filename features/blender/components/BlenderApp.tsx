'use client'

import { Loading, Trouble } from '@/shared/ui/States'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { coverUrl, download, loadLibrary, type Reply } from '../lib/client'
import { LIMITS, TYPES, TYPE_LABEL, WINDOW_DAYS, alreadyHere, formatSize, pick, subtitle, topTags, type Asset, type Filter, type Sort, type Usage } from '../lib/library'
import dynamic from 'next/dynamic'
import { CubeIcon, DownIcon, SearchIcon, StarIcon, UpIcon } from './Icons'

// 两个对话框（含封面生成和 Blob 上传客户端）点开时才加载，首屏不背。
const DetailDialog = dynamic(() => import('./DetailDialog').then((m) => m.DetailDialog))
const UploadDialog = dynamic(() => import('./UploadDialog').then((m) => m.UploadDialog))
import styles from './Blender.module.css'

const SORTS: { id: Sort; label: string }[] = [
  { id: 'new', label: '最近添加' },
  { id: 'name', label: '按名字' },
  { id: 'size', label: '按大小' },
]

export function BlenderApp() {
  const [assets, setAssets] = useState<Asset[] | null>(null)
  const [usage, setUsage] = useState<Usage | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('')
  const [sort, setSort] = useState<Sort>('new')
  const [openId, setOpenId] = useState('')
  const [incoming, setIncoming] = useState<{ files: File[]; target?: Asset } | null>(null)
  const [dragging, setDragging] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const blocked = useRef(false)

  const load = useCallback(async () => {
    setError('')
    try {
      const library = await loadLibrary()
      setAssets(library.assets)
      setUsage(library.usage)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : '素材读不出来，请稍后再试。')
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const apply = useCallback((reply: Reply) => {
    const { asset } = reply
    if (reply.usage) setUsage(reply.usage)
    if (asset) setAssets((list) => (list?.some((a) => a.id === asset.id) ? list.map((a) => (a.id === asset.id ? asset : a)) : [asset, ...(list ?? [])]))
  }, [])

  // Files can be dropped anywhere on the page, unless a dialog is already open.
  blocked.current = !usage || Boolean(openId || incoming)
  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files')
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setDragging(!blocked.current)
    }
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setDragging(false)
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setDragging(false)
      const files = Array.from(event.dataTransfer?.items ?? [])
        .filter((item) => item.kind === 'file' && !item.webkitGetAsEntry?.()?.isDirectory)
        .flatMap((item) => item.getAsFile() ?? [])
      if (blocked.current) return
      if (files.length) setIncoming({ files })
      else setError('文件夹不能直接拖进来，请打开它，选里面的文件。')
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  const shown = useMemo(() => pick(assets ?? [], filter, query, sort, tag), [assets, filter, query, sort, tag])
  const tags = useMemo(() => topTags(assets ?? []), [assets])
  const filters = useMemo(() => {
    const list = assets ?? []
    return [
      { id: 'all' as Filter, label: '全部', count: list.length },
      ...TYPES.map((type) => ({ id: type as Filter, label: TYPE_LABEL[type], count: list.filter((a) => a.type === type).length })),
      { id: 'fav' as Filter, label: '收藏', count: list.filter((a) => a.fav).length },
    ]
  }, [assets])
  const open = assets?.find((asset) => asset.id === openId)
  const used = usage ? usage.mine + (usage.others ?? 0) : 0

  async function get(asset: Asset) {
    if (asset.files.length !== 1) return setOpenId(asset.id)
    setError('')
    try {
      await download(asset, asset.files[0])
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : '下载没有成功，请再试一次。')
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.top}>
        <div className={styles.heading}>
          <h1>素材库</h1>
          {assets && usage && (
            <details className={styles.usage}>
              <summary>
                {assets.length} 件 · {usage.others === null ? '用量读不到' : `${used ? formatSize(used) : '0 MB'} / ${formatSize(LIMITS.bytes)}`}
              </summary>
              <UsagePanel usage={usage} used={used} />
            </details>
          )}
        </div>
        <label className={styles.search}>
          <SearchIcon />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜名字或标签，比如 木头" aria-label="搜素材" />
        </label>
        <button type="button" className={styles.primary} disabled={!usage} onClick={() => picker.current?.click()}>
          <UpIcon /> 上传素材
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            const files = Array.from(event.target.files ?? [])
            event.target.value = ''
            if (files.length) setIncoming({ files })
          }}
        />
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="类型">
          {filters.map((item) => (
            <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>
              {item.label} <small>{item.count}</small>
            </button>
          ))}
        </div>
        <select className={styles.sort} value={sort} onChange={(event) => setSort(event.target.value as Sort)} aria-label="排序">
          {SORTS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      {tags.length > 1 && (
        <div className={`${styles.chips} ${styles.tags}`} role="group" aria-label="标签">
          {tags.map((name) => (
            <button key={name} type="button" aria-pressed={tag === name} onClick={() => setTag(tag === name ? '' : name)}>
              #{name}
            </button>
          ))}
        </div>
      )}

      {error && (
        <Trouble onRetry={assets ? undefined : load}>{error}</Trouble>
      )}

      {!assets && !error && <Loading>正在读取素材…</Loading>}
      {assets && assets.length === 0 && (
        <button type="button" className={styles.drop} disabled={!usage} onClick={() => picker.current?.click()}>
          <CubeIcon />
          <strong>把文件拖进来，或者点这里选</strong>
          <span>.blend、模型、贴图、整套材质都可以。一套材质的几张贴图一起选，会合成一件素材。</span>
        </button>
      )}
      {assets && assets.length > 0 && shown.length === 0 && <p className={styles.empty}>没有找到。换个词，或者点「全部」看看。</p>}

      <ul className={styles.grid}>
        {shown.map((asset) => {
          const cover = coverUrl(asset)
          return (
            <li key={asset.id} className={styles.card}>
              <button type="button" className={styles.open} onClick={() => setOpenId(asset.id)}>
                <span className={styles.picture}>
                  {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : <CubeIcon />}
                  <span className={styles.badge}>{TYPE_LABEL[asset.type]}</span>
                  {asset.fav && (
                    <span className={styles.star}>
                      <StarIcon on />
                    </span>
                  )}
                </span>
                <span className={styles.name}>{asset.name}</span>
                <span className={styles.sub}>{subtitle(asset)}</span>
              </button>
              <button type="button" className={styles.get} aria-label={asset.files.length === 1 ? `下载 ${asset.name}` : `看 ${asset.name} 的文件`} onClick={() => get(asset)}>
                <DownIcon />
              </button>
            </li>
          )
        })}
      </ul>

      {dragging && <div className={styles.dropping}>松手就能上传</div>}
      {open && !incoming && (
        <DetailDialog
          key={open.id}
          asset={open}
          onChanged={apply}
          onRemoved={(reply) => {
            setAssets((list) => list?.filter((a) => a.id !== open.id) ?? null)
            apply(reply)
            setOpenId('')
          }}
          onAddFiles={(files) => setIncoming({ files, target: open })}
          onClose={() => setOpenId('')}
        />
      )}
      {incoming && usage && <UploadDialog same={incoming.target ? [] : alreadyHere(assets ?? [], incoming.files)} files={incoming.files} target={incoming.target} usage={usage} onSaved={apply} onClose={() => setIncoming(null)} />}
    </main>
  )
}

function UsagePanel({ usage, used }: { usage: Usage; used: number }) {
  const share = (bytes: number) => `${Math.min(100, (bytes / LIMITS.bytes) * 100)}%`
  const size = (bytes: number) => (bytes ? formatSize(bytes) : '0 MB')
  return (
    <div className={styles.panel}>
      <div className={styles.meter}>
        <i className={styles.mine} style={{ width: share(usage.mine) }} />
        <i className={styles.others} style={{ width: share(usage.others ?? 0) }} />
      </div>
      <dl>
        <dt>
          <i className={styles.mine} /> 素材库
        </dt>
        <dd>{size(usage.mine)}</dd>
        <dt>
          <i className={styles.others} /> 健身照片和其他
        </dt>
        <dd>{usage.others === null ? '读不到' : size(usage.others)}</dd>
        <dt>还能放</dt>
        <dd>{usage.others === null ? '—' : size(Math.max(0, LIMITS.bytes - used))}</dd>
        <dt>最近 {WINDOW_DAYS} 天下载</dt>
        <dd>
          {size(usage.down)} / {formatSize(LIMITS.down)}
        </dd>
        <dt>最近 {WINDOW_DAYS} 天上传次数</dt>
        <dd>
          {usage.ops} / {LIMITS.ops}
        </dd>
      </dl>
      <p>到这些数就会停，免得超出免费额度，整个文件存储被锁 30 天。</p>
    </div>
  )
}
