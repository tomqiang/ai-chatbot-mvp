import SwiftUI

struct Climbing: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  @State var hold = ""
  @State var reason = ""
  var body: some View {
    let p = w.options.project
    Text([p.grade, p.color, p.name].compactMap { $0 }.joined(separator: " ")).font(.headline)
    Text(w.headline).foregroundStyle(.orange)
    if w.attemptStart == nil {
      Button("开始尝试") {
        hold = ""
        reason = ""
        r.sensors.attempt()
        r.edit {
          $0.attemptStart = Date().seconds
          $0.restUntil = nil
        }
      }.tint(.orange)
      Rest(w: w)
      if !w.attempts.isEmpty {
        Button("撤销上次") {
          r.edit {
            _ = $0.attempts.popLast()
            $0.restUntil = nil
          }
        }
      }
      RoutePicker(project: r.binding(\.options.project, fallback: p))
    } else {
      Text(r.live.climb.height.map { "估计手腕爬升 " + w.altitude($0) } ?? "高度暂时无法准确估计").font(.caption)
      Text(r.live.climb.hint).font(.caption2)
      Button("✓ 完攀") { r.outcome(.send, hold: nil, reason: nil) }.tint(.green)
      Button("↓ 掉落") {
        r.outcome(.fall, hold: hold.isEmpty ? nil : hold, reason: reason.isEmpty ? nil : reason)
      }
      Button("主动下来") { r.outcome(.down, hold: nil, reason: nil) }
      if !p.holds.isEmpty {
        Picker("失败岩点", selection: $hold) {
          Text("待补充").tag("")
          ForEach(Array(p.holds.enumerated()), id: \.offset) { i, id in Text("第 \(i+1) 个").tag(id) }
        }
        choices(
          "原因", $reason,
          [
            "": "待补充", "foot": "脚掉了", "hand": "手脱了", "swing": "甩出去了", "reach": "够不到", "pump": "没劲了",
            "fear": "没敢出手",
          ])
      }
      Button("忽略") { r.outcome(nil, hold: nil, reason: nil) }
    }
  }
}
