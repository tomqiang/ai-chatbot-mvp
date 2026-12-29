import SwiftUI

struct Climbing: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  var body: some View {
    let now = Date().seconds
    if w.attemptStart != nil || r.live.climb.active {
      climbing(now)
    } else if let item = w.question(at: now) {
      Question(w: w, item: item)
    } else {
      resting(now)
    }
  }
  @ViewBuilder func climbing(_ now: Double) -> some View {
    let time = short(now - (w.attemptStart ?? r.live.climb.start ?? now))
    if let height = r.live.climb.height {
      BigNumber(
        value: String(format: "%.1f", w.options.metric ? height : height / 0.3048),
        unit: w.options.metric ? " 米" : " 英尺")
      Subline("第 \(w.climbs + 1) 次 · " + time)
    } else {
      BigNumber(value: time)
      Subline("第 \(w.climbs + 1) 次 · 高度测不准")
    }
    Button("下来了") { r.comeDown() }.tint(.orange).state("在爬", .orange)
  }
  @ViewBuilder func resting(_ now: Double) -> some View {
    let sent = w.attempts.filter { $0.outcome == .send }.count
    let total = "\(w.climbs) 次 · 完攀 \(sent)"
    let auto = r.noticesClimbs
    if let until = w.restUntil {
      BigNumber(value: short(until - now))
      Subline(total)
    } else {
      BigNumber(value: "\(w.climbs)", unit: " 次")
      Subline(auto ? "直接爬，下来会问你" : "爬之前点一下开始")
    }
    if !w.waiting.isEmpty {
      Button("选结果 · \(w.waiting.count) 次") { r.edit { $0.ask(at: Date().seconds) } }
        .buttonStyle(.borderedProminent).tint(.yellow).foregroundStyle(.black)
    }
    Group {
      if auto {
        Button("＋ 补一次") { r.edit { $0.addMissed(at: Date().seconds) } }
        Button("开始尝试") { r.startAttempt() }
      } else {
        Button("开始尝试") { r.startAttempt() }
        Button("＋ 补一次") { r.edit { $0.addMissed(at: Date().seconds) } }
      }
    }.tint(.orange).state(w.restUntil == nil ? "准备" : "休息", .orange)
    Rest(w: w, timer: false)
    if !w.attempts.isEmpty {
      Button("撤销上次") {
        r.edit {
          _ = $0.attempts.popLast()
          $0.restUntil = nil
        }
      }
    }
    RoutePicker(project: r.binding(\.options.project, fallback: w.options.project))
  }
}

struct Question: View {
  let w: Workout
  let item: Unsorted
  @EnvironmentObject var r: Recorder
  var body: some View {
    VStack(spacing: 4) {
      if let height = item.height { Text(w.altitude(height)).font(.title3.bold()) }
      Subline("这次怎么样？")
      Button("✓ 完攀") { r.sort(item, as: .send) }
        .buttonStyle(.borderedProminent).tint(.green).foregroundStyle(.black)
        .doubleTap()
      HStack(spacing: 4) {
        Button("掉落") { r.sort(item, as: .fall) }
        Button("自己下") { r.sort(item, as: .down) }
      }.lineLimit(1).minimumScaleFactor(0.7)
      Button("没在爬") { r.sort(item, as: nil) }
        .buttonStyle(.plain).font(.footnote).foregroundStyle(.secondary).padding(.vertical, 6)
    }.state("第 \(w.climbs) 次", .yellow)
  }
}

// Which hold and why, for a fall on a saved project. It can wait until the session is over.
struct FallDetails: View {
  let attempt: Attempt
  @EnvironmentObject var r: Recorder
  func value(_ key: WritableKeyPath<Attempt, String?>) -> Binding<String> {
    Binding(
      get: { attempt[keyPath: key] ?? "" },
      set: { v in
        r.edit { w in
          if let i = w.attempts.firstIndex(where: { $0.id == attempt.id }) {
            w.attempts[i][keyPath: key] = v.isEmpty ? nil : v
          }
        }
      })
  }
  var body: some View {
    Picker("失败岩点", selection: value(\.hold)) {
      Text("待补充").tag("")
      ForEach(Array(attempt.route.holds.enumerated()), id: \.offset) { i, id in
        Text("第 \(i+1) 个").tag(id)
      }
    }
    choices(
      "原因", value(\.reason),
      [
        "": "待补充", "foot": "脚掉了", "hand": "手脱了", "swing": "甩出去了", "reach": "够不到", "pump": "没劲了",
        "fear": "没敢出手",
      ])
  }
}
