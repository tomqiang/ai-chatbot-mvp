'use client'

import { useEffect, useRef, useState } from 'react'
import { readFile } from '../lib/client'
import { formatSize, type Asset, type AssetFile } from '../lib/library'
import { BACKDROPS, LIGHTS, openModel, type BackdropId, type LightId, type ModelInfo } from '../lib/viewer'
import styles from './Blender.module.css'

type Viewer = Awaited<ReturnType<typeof openModel>>

export function ModelViewer({ asset, file }: { asset: Asset; file: AssetFile }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const viewer = useRef<Viewer | null>(null)
  const [source, setSource] = useState<'store' | File>('store')
  const [info, setInfo] = useState<ModelInfo | null>(null)
  const [error, setError] = useState('')
  const [light, setLight] = useState<LightId>('studio')
  const [backdrop, setBackdrop] = useState<BackdropId>('dark')
  const [wire, setWire] = useState(false)

  useEffect(() => {
    const stop = new AbortController()
    let opened: Viewer | undefined
    setError('')
    setInfo(null)
    void (async () => {
      let data: File
      try {
        data = source === 'store' ? await readFile(asset, file, stop.signal) : source
      } catch (problem) {
        if (stop.signal.aborted) return
        // 服务器给的原因（比如下载量快满了）照说；浏览器自己报的英文错换成人话
        const own = problem instanceof Error && /[\u4e00-\u9fff]/.test(problem.message) ? problem.message : '文件没读进来'
        return setError(`${own.replace(/。$/, '')}。可以先下载，再从电脑里选它来看。`)
      }
      try {
        if (stop.signal.aborted || !canvas.current) return
        opened = await openModel(canvas.current, data)
        if (stop.signal.aborted) return opened.close()
        viewer.current = opened
        setInfo(opened.info)
      } catch (problem) {
        console.warn('3D preview failed:', problem)
        if (!stop.signal.aborted) setError('这个模型打不开。文件可能不完整，或者贴图、.bin 放在别的文件里。')
      }
    })()
    return () => {
      stop.abort()
      viewer.current = null
      opened?.close()
    }
    // 收藏、改名会换一个新的 asset，不用重新读文件
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id, file.id, source])
  useEffect(() => viewer.current?.light(light), [light, info])
  useEffect(() => viewer.current?.backdrop(backdrop), [backdrop, info])
  useEffect(() => viewer.current?.wire(wire), [wire, info])

  function key(event: React.KeyboardEvent) {
    const v = viewer.current
    if (!v) return
    const step = 0.2
    if (event.key === 'ArrowLeft') v.turn(-step, 0)
    else if (event.key === 'ArrowRight') v.turn(step, 0)
    else if (event.key === 'ArrowUp') v.turn(0, -step)
    else if (event.key === 'ArrowDown') v.turn(0, step)
    else if (event.key === '+' || event.key === '=') v.zoom(0.85)
    else if (event.key === '-') v.zoom(1.18)
    else return
    event.preventDefault()
  }

  return (
    <div className={styles.viewer}>
      <div className={styles.stage}>
        {/* 换来源要换一块新画布：旧的 WebGL 已经放掉了 */}
        <canvas
          key={`${file.id}-${source === 'store' ? '' : source.name + source.lastModified}`}
          ref={canvas}
          tabIndex={0}
          role="img"
          aria-label={`${file.name} 的 3D 预览。方向键转，加减号放大缩小。`}
          onKeyDown={key}
        />
        {!info && (
          <p role="status">
            {error || `正在读 ${file.name}（${formatSize(file.size)}）…`}
            {error && (
              <button type="button" className={styles.ghost} onClick={() => picker.current?.click()}>
                从电脑里选
              </button>
            )}
          </p>
        )}
      </div>
      <input
        ref={picker}
        type="file"
        hidden
        accept=".glb,.gltf,.fbx,.obj,.stl,.ply"
        onChange={(event) => {
          const picked = event.target.files?.[0]
          event.target.value = ''
          if (picked) setSource(picked)
        }}
      />
      {info && (
        <>
          <div className={styles.tools}>
            <button type="button" onClick={() => viewer.current?.zoom(0.8)} aria-label="放大">＋</button>
            <button type="button" onClick={() => viewer.current?.zoom(1.25)} aria-label="缩小">－</button>
            <button type="button" onClick={() => viewer.current?.reset()}>回到开头</button>
            <button type="button" aria-pressed={wire} onClick={() => setWire(!wire)}>线框</button>
            <label>
              灯光
              <select value={light} onChange={(event) => setLight(event.target.value as LightId)}>
                {LIGHTS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </label>
            <label>
              背景
              <select value={backdrop} onChange={(event) => setBackdrop(event.target.value as BackdropId)}>
                {BACKDROPS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
              </select>
            </label>
          </div>
          <p className={styles.meta}>
            {info.triangles.toLocaleString('zh-CN')} 个三角面 · {info.meshes} 个物体 · {info.materials} 种材质
            {info.clips > 0 && ` · ${info.clips} 段动画（这里不播）`}
            <br />
            宽高深 {info.size.map((n) => Number(n.toPrecision(3))).join(' × ')}（文件里的单位）
          </p>
        </>
      )}
    </div>
  )
}
