// Reads body points out of a video in the browser. Nothing leaves the device.
import { detectSwingRanges } from './engine/swing-detection.mjs'
import { suggestMarkers, metrics } from './engine/analysis.mjs'
import { detectView } from './engine/view-detection.mjs'
import { extras, handsUp, startOfSwing } from './extra.mjs'

export const SCAN_FPS = 12, DETAIL_FPS = 30, MAX_SECONDS = 180
const LONG_SIDE = 720 // the model works on a small picture; full 4K frames only cost time

export class Cancelled extends Error {}

export function createPose(onDownload) {
  const worker = new Worker(new URL('./pose-worker.js', import.meta.url))
  const waiting = new Map()
  let seq = 0, clock = 0
  const failAll = (e) => { for (const w of waiting.values()) w.reject(e); waiting.clear() }
  worker.onmessage = ({ data }) => {
    if (data.progress !== undefined) return onDownload(data.progress)
    const w = waiting.get(data.id)
    if (!w) return
    waiting.delete(data.id)
    data.ok ? w.resolve(data) : w.reject(Error(data.error || '识别没有成功。'))
  }
  worker.onerror = () => failAll(Error('识别程序没有启动，请刷新页面再试。'))
  const call = (msg, transfer = []) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); worker.postMessage({ id, ...msg }, transfer) })
  return {
    ready: call({ type: 'init' }),
    // The model wants ever-increasing timestamps, also when a new swing starts earlier in the video.
    frame: (bitmap, step) => call({ type: 'frame', bitmap, t: (clock += Math.max(1, Math.round(step * 1000))) }, [bitmap]),
    close() { worker.terminate(); failAll(new Cancelled()) },
  }
}

export function loadVideo(video, url) {
  return new Promise((resolve, reject) => {
    const end = (fn, v) => { clearTimeout(timer); video.removeEventListener('loadeddata', ok); video.removeEventListener('error', bad); fn(v) }
    // A picture track the browser can't decode may still load as sound only.
    const ok = () => (video.videoWidth ? end(resolve) : bad())
    const bad = () => end(reject, Error('这个浏览器放不了这段视频。iPhone 拍的可以在手机上分析，或者先转成 H.264 的 MP4。'))
    const timer = setTimeout(bad, 30000)
    video.addEventListener('loadeddata', ok); video.addEventListener('error', bad)
    video.src = url; video.load()
    // iPhone only decodes frames of a video that has been started once.
    video.play?.().then(() => video.pause()).catch(() => {})
  })
}

export function seek(video, t) {
  return new Promise((resolve, reject) => {
    if (Math.abs(video.currentTime - t) < 0.001 && video.readyState >= 2 && !video.seeking) return resolve()
    const end = (fn, v) => { clearTimeout(timer); video.removeEventListener('seeked', ok); fn(v) }
    const ok = () => end(resolve)
    const timer = setTimeout(() => end(reject, Error('视频定位太慢，停下了。换一段短一点的再试。')), 8000)
    video.addEventListener('seeked', ok)
    video.currentTime = t
  })
}

const canvas = document.createElement('canvas')
async function grab(video, pose, step) {
  const k = Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight))
  const w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k)
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  canvas.getContext('2d').drawImage(video, 0, 0, w, h)
  const { p, poseCount } = await pose.frame(await createImageBitmap(canvas), step)
  return { t: video.currentTime, p, poseCount }
}

async function sample(video, pose, from, to, fps, alive, onStep) {
  const n = Math.max(1, Math.floor((to - from) * fps) + 1), frames = []
  for (let i = 0; i < n; i++) {
    if (!alive()) throw new Cancelled()
    await seek(video, Math.min(from + i / fps, video.duration - 0.03))
    if (!alive()) throw new Cancelled()
    frames.push(await grab(video, pose, 1 / fps))
    onStep?.((i + 1) / n)
  }
  return frames
}

const aspectOf = (video) => video.videoWidth / video.videoHeight

export async function findSwings(video, pose, alive, onStep) {
  const frames = await sample(video, pose, 0, video.duration, SCAN_FPS, alive, onStep)
  return { seen: frames.some((f) => f.p.length), ranges: detectSwingRanges(frames, video.duration, aspectOf(video)) }
}

export const measure = (s) => ({ ...metrics(s.frames, { ...s.markers, confirmed: true }, s.aspect), ...extras(s.frames, s.markers, s.aspect) })
const ordered = (m) => m && [m.address, m.top, m.impact].every(Number.isFinite) && m.address < m.top && m.top < m.impact

// 30 samples a second over one swing, then the three moments and the numbers.
export async function studySwing(video, pose, range, alive, onStep) {
  const aspect = aspectOf(video)
  const frames = await sample(video, pose, range.start, range.end, DETAIL_FPS, alive, onStep)
  let markers = suggestMarkers(frames, aspect)
  if (!ordered(markers) && ordered({ address: range.before, top: range.top, impact: range.impact })) markers = { address: range.before, top: range.top, impact: range.impact }
  // Nobody swinging here, for example when the wrong moment was picked as the top.
  if (!ordered(markers) || !handsUp(frames, markers, aspect)) return { frames, aspect, markers: null, metrics: null, view: 'unknown' }
  const found = { frames, aspect, markers: { address: startOfSwing(frames, markers.address, aspect), top: markers.top, impact: markers.impact } }
  const view = detectView(frames, aspect, { start: Math.max(frames[0].t, found.markers.address - 0.5), end: found.markers.address + 0.1 }).angle
  return { ...found, view, metrics: measure(found) }
}
