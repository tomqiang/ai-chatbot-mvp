import SwiftUI

struct Ski: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  var body: some View {
    let ski = r.live.ski
    let count = w.confirmedRuns.count
    let drop = [w.vertical, ski.drop].compactMap { $0 }.sumOrNil
    let blind = ski.state == "信号不足"
    let fresh = r.latest.flatMap { mark in
      Date().seconds - mark.time < 90 ? w.confirmedRuns.first { $0.id == mark.id } : nil
    }
    if let odd = w.runs.last(where: \.undecided) {
      BigNumber(value: "\(count)", unit: " +1？", unitTint: .yellow)
      Subline("不像一趟，下降 " + w.whole(odd.descent))
      Button("✓ 算一趟") { r.setCounted(odd.id, true) }
        .buttonStyle(.borderedProminent).tint(.yellow).foregroundStyle(.black)
        .state("等确认", .yellow)
      Button("不算") { r.setCounted(odd.id, false) }
    } else if let fresh {
      BigNumber(value: "\(count)", unit: " 趟")
      Subline("刚才这趟 " + w.whole(fresh.descent))
      Button("不算这趟") { r.setCounted(fresh.id, false) }.state("数到了", .green)
    } else {
      BigNumber(value: "\(count)", unit: " 趟")
      Subline(drop.map { "落差 " + w.whole($0) } ?? (blind ? "自己点也能记" : "滑下来会自己数"))
      Button("＋ 记一趟") { r.countRun() }.tint(.cyan)
        .state(blind ? "没有高度" : ski.state, blind ? .gray : .cyan)
    }
    levelPicker(r.binding(\.options.level, fallback: w.options.level)).frame(height: 60)
  }
}
struct SkiEdits: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  func change(_ run: Run, _ op: (inout Run) -> Void) {
    r.edit { w in if let i = w.runs.firstIndex(where: { $0.id == run.id }) { op(&w.runs[i]) } }
  }
  var body: some View {
    Button("补记一趟") { r.countRun() }
    if !w.runs.isEmpty { Button("撤销最后一趟") { r.edit { _ = $0.runs.popLast() } } }
    ForEach(w.runs.reversed()) { run in
      VStack {
        Text(
          (run.confirmed ? "计入 " : run.undecided ? "待确认 " : "不计入 ") + w.altitude(run.descent))
        Button(run.confirmed ? "不算这趟" : "算一趟") { r.setCounted(run.id, !run.confirmed) }
        levelPicker(Binding(get: { run.level }, set: { v in change(run) { $0.level = v } }))
        Stepper(
          "垂降 " + w.altitude(run.descent),
          value: Binding(
            get: { run.descent ?? 0 },
            set: { v in
              change(run) {
                $0.descent = v
                $0.origin = .corrected
              }
            }), in: 0...5000, step: 5)
        if run.id != w.runs.first?.id {
          Button("与前一趟合并") {
            r.edit { w in
              guard let i = w.runs.firstIndex(where: { $0.id == run.id }), i > 0 else { return }
              let combined = [w.runs[i - 1].descent, run.descent].compactMap { $0 }.sumOrNil
              w.runs[i - 1].end = run.end
              w.runs[i - 1].descent = combined
              w.runs[i - 1].origin = .corrected
              w.runs.remove(at: i)
            }
          }
        }
        Button("拆分为两趟，保留总落差") {
          r.edit { w in
            guard let i = w.runs.firstIndex(where: { $0.id == run.id }) else { return }
            w.runs.insert(
              Run(
                start: run.end, end: run.end, level: run.level, descent: nil, origin: .corrected,
                confirmed: run.confirmed), at: i + 1)
          }
        }
        Button("移除") { r.edit { $0.runs.removeAll { $0.id == run.id } } }
      }
    }
    if w.phase != .reviewing {
      Button(w.phase == .recording ? "暂停" : "继续") {
        if w.phase == .recording { r.pause() } else { r.resume() }
      }
    }
  }
}
