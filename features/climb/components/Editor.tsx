'use client'

import { useRef, useState } from 'react'
import { ANGLES, ANGLE_NAMES, GRADES, type Angle, type ClimbGym, type Grade } from '@/features/workout/lib/constants'
import { circuitLabel } from '@/features/workout/lib/climb'
import { shrinkImage } from '@/features/workout/components/client'
import type { Hold, LineInput, LineView } from '../lib/schema'
import { Stage } from './Stage'
import type { Known } from './useClimb'
import s from './climb.module.css'

const LIMIT = 1_450_000 // 服务器收 150 万字符以内的照片

async function readPhoto(file: File) {
  let data = ''
  for (const [side, quality] of [[1800, 0.8], [1500, 0.75], [1200, 0.7], [1000, 0.6]] as const) {
    data = await shrinkImage(file, side, quality)
    if (data.length <= LIMIT) break
  }
  const img = new Image()
  await new Promise((ok, no) => {
    img.onload = ok
    img.onerror = () => no(new Error('这张图片打不开，换一张试试。'))
    img.src = data
  })
  return { data, w: img.naturalWidth, h: img.naturalHeight }
}

export function Editor({
  line,
  gyms,
  known,
  onSave,
  onCancel,
}: {
  line: LineView | null
  gyms: ClimbGym[]
  known: Known[]
  onSave: (id: string, line: LineInput, photo?: string) => Promise<void>
  onCancel: () => void
}) {
  const home = gyms[0]?.name ?? ''
  const [id] = useState(() => line?.id ?? crypto.randomUUID())
  const [picture, setPicture] = useState<{ src: string | null; w: number; h: number; fresh: boolean } | null>(line ? { src: line.photo, w: line.w, h: line.h, fresh: false } : null)
  const [holds, setHolds] = useState<Hold[]>(line?.holds ?? [])
  const [picked, setPicked] = useState<string | null>(null)
  const [name, setName] = useState(line?.name ?? '')
  const [gym, setGym] = useState(line?.gym ?? home)
  const [level, setLevel] = useState(line?.grade ? 'g:' + line.grade : line?.color ? 'c:' + line.color : '')
  const [angle, setAngle] = useState<Angle | null>(line ? line.angle : 'overhang')
  const [note, setNote] = useState(line?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const circuits = gyms.find((g) => g.name === gym)?.circuits ?? []
  const at = holds.findIndex((h) => h.id === picked)

  async function choose(source: File | undefined) {
    if (!source) return
    setError('')
    setBusy(true)
    try {
      const { data, w, h } = await readPhoto(source)
      setPicture({ src: data, w, h, fresh: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : '照片打不开。')
    } finally {
      setBusy(false)
    }
  }

  async function take(item: Known) {
    setName(item.name)
    setGym(item.gym ?? home)
    if (!item.photo) return
    setBusy(true)
    try {
      const res = await fetch('/api/workout/photo/' + encodeURIComponent(item.photo))
      if (!res.ok) throw new Error('健身记录里的照片读不到，重新拍一张吧。')
      await choose(new File([await res.blob()], 'wall.jpg', { type: 'image/jpeg' }))
    } catch (e) {
      setError(e instanceof Error ? e.message : '照片读不到。')
    } finally {
      setBusy(false)
    }
  }

  function tap(hold: Hold | null, x: number, y: number) {
    if (hold) return setPicked(hold.id === picked ? null : hold.id)
    if (holds.length >= 40) return setError('最多 40 个手点。')
    const fresh = { id: crypto.randomUUID().slice(0, 8), x, y }
    // 选中一个点时，新点插在它后面；没选就接在最后
    setHolds(at >= 0 ? [...holds.slice(0, at + 1), fresh, ...holds.slice(at + 1)] : [...holds, fresh])
    setPicked(at >= 0 ? fresh.id : null)
  }

  async function save() {
    if (!picture) return
    const grade = level.startsWith('g:') ? (level.slice(2) as Grade) : null
    const color = level.startsWith('c:') ? level.slice(2) : null
    const today = new Date()
    const auto = `${color ?? grade ?? ''}${angle ? ANGLE_NAMES[angle] : '线'} ${today.getMonth() + 1}/${today.getDate()}`
    setBusy(true)
    setError('')
    try {
      await onSave(
        id,
        { name: name.trim() || auto, gym: gym === home ? null : gym, color, grade, angle, note: note.trim(), w: picture.w, h: picture.h, holds },
        picture.fresh && picture.src ? picture.src : undefined
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : '没存上，再试一次。')
      setBusy(false)
    }
  }

  const input = (
    <input
      ref={file}
      type="file"
      accept="image/*"
      hidden
      onChange={(e) => {
        void choose(e.target.files?.[0])
        e.target.value = ''
      }}
    />
  )

  if (!picture) {
    return (
      <div className={s.page}>
        {input}
        <div className={s.row}>
          <h1 className={s.h1}>新的线</h1>
          <button className={s.plain} onClick={onCancel}>
            返回
          </button>
        </div>
        <button className={s.shoot} disabled={busy} onClick={() => file.current?.click()}>
          <b>{busy ? '正在读照片…' : '拍这面墙，或选一张照片'}</b>
          <span>站远一点，把起步点到顶都拍进去。照片只有你登录后能看。</span>
        </button>
        <button className={s.plain} disabled={busy} onClick={() => setPicture({ src: null, w: 900, h: 1200, fresh: false })}>
          先不拍，用一面空墙标点
        </button>
        {known.length > 0 && (
          <section className={s.card}>
            <h2 className={s.h2}>健身记录里还没完成的线</h2>
            <p className={s.dim}>点一条接着磕。之前的次数留在健身记录里。</p>
            <div className={s.chips}>
              {known.map((k) => (
                <button key={(k.gym ?? '') + k.name} disabled={busy} onClick={() => void take(k)} className={name === k.name ? s.chipOn : ''}>
                  {k.name}
                  {k.attempts > 0 && ` · ${k.attempts} 次`}
                </button>
              ))}
            </div>
            {name && <p className={s.dim}>已填好「{name}」，接着拍照或用空墙。</p>}
          </section>
        )}
        {error && <p role="alert" className={s.error}>{error}</p>}
      </div>
    )
  }

  return (
    <div className={s.editor}>
      {input}
      <div className={s.editStage}>
        <Stage
          photo={picture.src}
          w={picture.w}
          h={picture.h}
          holds={holds}
          whole
          selected={picked}
          onPoint={tap}
          onGrab={(hold, x, y) => setHolds((list) => list.map((p) => (p.id === hold.id ? { ...p, x, y } : p)))}
        />
      </div>
      <div className={s.form}>
        <div className={s.row}>
          <b>{holds.length === 0 ? '从起步点开始，按顺序点每个手点' : at >= 0 ? `选中了第 ${at + 1} 步` : `标了 ${holds.length} 步，最后一个是顶`}</b>
          <button className={s.plain} onClick={onCancel} disabled={busy}>
            取消
          </button>
        </div>
        <p className={s.dim}>{at >= 0 ? '拖动可以挪位置。再点墙上空的地方，会在它后面加一步。' : '点错了可以拖，或点一下它再删。两指可以放大。'}</p>
        <div className={s.chips}>
          {at >= 0 ? (
            <>
              <button
                onClick={() => {
                  setHolds(holds.filter((h) => h.id !== picked))
                  setPicked(null)
                }}
              >
                删掉这一步
              </button>
              <button onClick={() => setPicked(null)}>不选了</button>
            </>
          ) : (
            <button disabled={!holds.length} onClick={() => setHolds(holds.slice(0, -1))}>
              退回一步
            </button>
          )}
          <button disabled={busy} onClick={() => file.current?.click()}>
            {picture.src ? '换照片' : '加照片'}
          </button>
        </div>
        <label className={s.field}>
          名字
          <input value={name} maxLength={48} placeholder="不写就按颜色和日期起名" onChange={(e) => setName(e.target.value)} />
        </label>
        <div className={s.two}>
          <label className={s.field}>
            攀岩馆
            <select
              value={gym}
              onChange={(e) => {
                setGym(e.target.value)
                if (level.startsWith('c:')) setLevel('')
              }}
            >
              {[...new Set([...gyms.map((g) => g.name), gym])].filter(Boolean).map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            难度
            <select value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="">没写</option>
              {level.startsWith('c:') && !circuits.some((c) => 'c:' + c.color === level) && <option value={level}>{level.slice(2)}</option>}
              {circuits.length > 0 && (
                <optgroup label="颜色">
                  {circuits.map((c) => (
                    <option key={c.color} value={'c:' + c.color}>
                      {circuitLabel(c)}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="V 级">
                {GRADES.map((g) => (
                  <option key={g} value={'g:' + g}>
                    {g}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        </div>
        <div className={s.chips} role="group" aria-label="墙的角度">
          {ANGLES.map((a) => (
            <button key={a} aria-pressed={angle === a} className={angle === a ? s.chipOn : ''} onClick={() => setAngle(angle === a ? null : a)}>
              {ANGLE_NAMES[a]}
            </button>
          ))}
        </div>
        <label className={s.field}>
          备注
          <textarea value={note} maxLength={300} rows={2} placeholder="比如：第 5 步右脚换高一点更稳" onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && <p role="alert" className={s.error}>{error}</p>}
        <button className={s.go} disabled={busy || holds.length < 3} onClick={() => void save()}>
          {busy ? '正在保存…' : holds.length < 3 ? '至少标 3 步' : line ? '保存修改' : '开始磕'}
        </button>
      </div>
    </div>
  )
}
