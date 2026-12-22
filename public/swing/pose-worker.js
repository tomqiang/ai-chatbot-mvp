// Finds body points in one video frame at a time. A classic worker, because
// MediaPipe's loader needs importScripts.
self.exports = {}
importScripts('vendor/mediapipe-0.10.32/vision_bundle.js')
// The bundle fills the global scope with short names, so ours stay in a block.
{
const { FilesetResolver, PoseLandmarker } = self.exports
const at = (p) => new URL(p, self.location.href).href
let model
const download = async (url, report) => {
  const r = await fetch(url)
  if (!r.ok) throw Error('识别模型下载失败，请检查网络后再试。')
  const total = +r.headers.get('content-length') || 9398198
  if (!r.body) return new Uint8Array(await r.arrayBuffer())
  const reader = r.body.getReader(), parts = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value); size += value.length; report(Math.min(1, size / total))
  }
  const all = new Uint8Array(size)
  let i = 0
  for (const p of parts) { all.set(p, i); i += p.length }
  return all
}
self.onmessage = async ({ data }) => {
  const { id, type, bitmap, t } = data
  try {
    if (type === 'init') {
      const modelAssetBuffer = await download(at('vendor/pose-full-1/pose_landmarker_full.task'), (done) => self.postMessage({ progress: done }))
      const files = await FilesetResolver.forVisionTasks(at('vendor/mediapipe-0.10.32/wasm'))
      model = await PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer, delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 2, minPoseDetectionConfidence: 0.6, minTrackingConfidence: 0.6 })
      self.postMessage({ id, ok: true })
    } else {
      const r = model.detectForVideo(bitmap, t)
      const p = r.landmarks[0]?.map((q) => ({ x: +q.x.toFixed(5), y: +q.y.toFixed(5), visibility: +q.visibility.toFixed(3) })) || []
      self.postMessage({ id, ok: true, p, poseCount: r.landmarks.length })
    }
  } catch (e) {
    self.postMessage({ id, ok: false, error: (type === 'init' ? '识别模型没有启动。刷新再试，还不行就把这句发给我：' : '') + (e?.message || String(e)) })
  } finally {
    bitmap?.close?.()
  }
}
}
