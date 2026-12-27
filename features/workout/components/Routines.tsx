'use client'

import { ask } from '@/shared/ui/ask'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Routine, routineFrom } from '../lib/training'
import type { Entry, WeightUnit } from '../lib/schema'
import { useSettings } from './SettingsContext'
import { Sheet, edit, useView } from './Tools'
import s from './tools.module.css'

export type Plan = Pick<Routine, 'unit' | 'moves' | 'rest'>
export const draftKey = (owner: string) => 'workout-live-v2:' + owner
export const repeatKey = (owner: string) => 'workout-repeat:' + owner

export function Repeat({ entries }: { entries: Entry[] }) {
  const { owner, settings } = useSettings()
  const router = useRouter()
  const [error, setError] = useState('')
  const moves = routineFrom(entries, settings.weightUnit)
  if (!moves.length || !owner) return null
  async function repeat() {
    try {
      if (localStorage.getItem(draftKey(owner))) {
        if (await ask('你还有训练在进行。先回去完成它？', { yes: '回去训练' })) router.push('/apps/workout/live')
        return
      }
      sessionStorage.setItem(repeatKey(owner), JSON.stringify({ moves, unit: settings.weightUnit, rest: 90 }))
      router.push('/apps/workout/live')
    } catch {
      setError('请允许本机存储后再试。')
    }
  }
  return (
    <>
      <button className={s.link} type="button" onClick={repeat}>
        照上次练
      </button>
      {error && <span className={s.error}>{error}</span>}
    </>
  )
}

function blank() {
  return {
    name: '',
    targets: [
      { weight: null, reps: 8 },
      { weight: null, reps: 8 },
      { weight: null, reps: 8 },
    ],
  }
}
function Editor({
  initial,
  save,
  cancel,
  onChanged,
}: {
  initial: Routine
  save: (v: Routine) => Promise<void>
  cancel: () => void
  onChanged: (changed: boolean) => void
}) {
  const [form, set] = useState(initial)
  useEffect(() => {
    onChanged(JSON.stringify(form) !== JSON.stringify(initial))
    return () => onChanged(false)
  }, [form, initial, onChanged])
  const { settings } = useSettings()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  function change(i: number, patch: Partial<Routine['moves'][number]>) {
    set({ ...form, moves: form.moves.map((m, j) => (j === i ? { ...m, ...patch } : m)) })
  }
  return (
    <div className={s.stack}>
      <label>
        模板名称
        <input
          placeholder="比如 推日、腿部"
          maxLength={40}
          value={form.name}
          onChange={(e) => set({ ...form, name: e.target.value })}
        />
      </label>
      <label>
        组间休息
        <select value={form.rest} onChange={(e) => set({ ...form, rest: Number(e.target.value) })}>
          {[60, 90, 120, 180].map((t) => (
            <option key={t} value={t}>
              {t} 秒
            </option>
          ))}
        </select>
      </label>
      <datalist id="routine-names">
        {settings.exercises.map((e) => (
          <option key={e.name} value={e.name} />
        ))}
      </datalist>
      {form.moves.map((m, i) => (
        <div key={i} className={s.block + ' ' + s.stack}>
          <div className={s.row}>
            <input
              aria-label={'动作 ' + (i + 1)}
              list="routine-names"
              placeholder="动作名称"
              maxLength={60}
              value={m.name}
              onChange={(e) => change(i, { name: e.target.value })}
            />
            {form.moves.length > 1 && (
              <button className={s.remove} onClick={() => set({ ...form, moves: form.moves.filter((_, j) => i !== j) })}>
                移除
              </button>
            )}
          </div>
          <span className={s.dim}>每组重量（{form.unit}）和次数 · 自重留空</span>
          {m.targets.map((t, j) => (
            <div className={s.row} key={j}>
              <span>{j + 1}</span>
              {(['weight', 'reps'] as const).map((k) => (
                <input
                  key={k}
                  type="number"
                  min={k === 'weight' ? 0 : 1}
                  step={k === 'weight' ? 'any' : 1}
                  inputMode={k === 'weight' ? 'decimal' : 'numeric'}
                  aria-label={(k === 'weight' ? '重量' : '次数') + (j + 1)}
                  placeholder={k === 'weight' ? '自重' : '次数'}
                  value={t[k] ?? ''}
                  onChange={(e) =>
                    change(i, {
                      targets: m.targets.map((x, n) =>
                        n === j ? { ...x, [k]: e.target.value === '' ? null : Number(e.target.value) } : x
                      ),
                    })
                  }
                />
              ))}
              <button
                aria-label={'删除第' + (j + 1) + '组'}
                disabled={m.targets.length === 1}
                onClick={() => change(i, { targets: m.targets.filter((_, n) => n !== j) })}
              >
                −
              </button>
            </div>
          ))}
          <button disabled={m.targets.length >= 50} onClick={() => change(i, { targets: [...m.targets, { ...m.targets.at(-1)! }] })}>
            ＋ 加一组
          </button>
        </div>
      ))}
      <button disabled={form.moves.length >= 20} onClick={() => set({ ...form, moves: [...form.moves, blank()] })}>
        ＋ 添加动作
      </button>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={s.pair + ' ' + s.sticky}>
        <button disabled={busy} onClick={cancel}>
          取消
        </button>
        <button
          className={s.primary}
          disabled={busy}
          onClick={async () => {
            const parsed = Routine.safeParse(form)
            if (!parsed.success) {
              setError('请填好名称，动作不要重复，次数应为正整数，重量不能为负。')
              return
            }
            setBusy(true)
            try {
              await save(parsed.data)
            } catch (e) {
              setError((e as Error).message)
              setBusy(false)
            }
          }}
        >
          保存模板
        </button>
      </div>
    </div>
  )
}

export function RoutineLibrary({ start, seed, close }: { start?: (plan: Plan) => void; seed?: Plan; close: () => void }) {
  const { settings } = useSettings()
  const { data, setData, status } = useView<Routine[]>('routines')
  const [error, setError] = useState('')
  const [form, setForm] = useState<Routine | null>(() => (seed ? { ...seed, name: '', id: crypto.randomUUID() } : null))
  const [changed, setChanged] = useState(false)
  return (
    <Sheet title={form ? '编辑模板' : '训练模板'} unsaved={!!form && changed} close={close}>
      {form ? (
        <Editor
          initial={form}
          onChanged={setChanged}
          cancel={() => (seed ? close() : setForm(null))}
          save={async (v) => {
            setData(await edit('routines', v))
            setForm(null)
            if (seed) close()
          }}
        />
      ) : (
        <>
          {status}
          {data?.map((r) => (
            <div key={r.id} className={s.block + ' ' + s.stack}>
              <strong>{r.name}</strong>
              <p className={s.dim}>
                {r.moves.map((m) => m.name + ' × ' + m.targets.length + ' 组').join(' · ')} · {r.rest} 秒休息
              </p>
              <div className={s.between}>
                <button className={s.primary} onClick={() => start?.(r)}>
                  开始训练
                </button>
                <button onClick={() => setForm(r)}>编辑</button>
                <button
                  className={s.remove}
                  onClick={async () => {
                    if (await ask('删除模板「' + r.name + '」？已完成的记录会保留。', { yes: '删除', danger: true })) {
                      try {
                        setData(await edit<Routine>('routines', undefined, r.id))
                      } catch (e) {
                        setError((e as Error).message)
                      }
                    }
                  }}
                >
                  删除
                </button>
              </div>
            </div>
          ))}
          {error && <p className={s.error}>{error}</p>}
          <button
            onClick={() => setForm({ id: crypto.randomUUID(), unit: settings.weightUnit, name: '', rest: 90, moves: [blank()] })}
          >
            ＋ 新建模板
          </button>
        </>
      )}
    </Sheet>
  )
}

export function QuickStart({ start }: { start: (plan?: Plan) => void }) {
  const [open, setOpen] = useState(false)
  const { data } = useView<{ date?: string; moves: Plan['moves']; unit: WeightUnit }>('last')
  return (
    <div className={s.stack}>
      {data?.moves.length ? (
        <div className={s.strip}>
          <div>
            <small>上次训练 · {data.date}</small>
            <b>
              {data.moves
                .slice(0, 2)
                .map((m) => m.name)
                .join('、')}
              {data.moves.length > 2 ? ' 等 ' + data.moves.length + ' 项' : ''}
            </b>
          </div>
          <button className={s.cta} onClick={() => start({ ...data, rest: 90 })}>
            照上次练
          </button>
        </div>
      ) : null}
      <div className={s.tools}>
        <button onClick={() => start()}>{data?.moves.length ? '＋ 开始空白训练' : '开始训练'}</button>
        <button onClick={() => setOpen(true)}>训练模板 →</button>
      </div>
      {open && (
        <RoutineLibrary
          start={(p) => {
            setOpen(false)
            start(p)
          }}
          close={() => setOpen(false)}
        />
      )}
    </div>
  )
}
