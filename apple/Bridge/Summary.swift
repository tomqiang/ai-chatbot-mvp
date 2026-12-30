import SwiftUI

struct AppVersion: View {
  var body: some View {
    let info = Bundle.main.infoDictionary
    let version = info?["CFBundleShortVersionString"] as? String ?? "—"
    let build = info?["CFBundleVersion"] as? String ?? "—"
    Text("版本 \(version) · 构建 \(build)")
      .font(.footnote)
      .foregroundStyle(.secondary)
      .multilineTextAlignment(.center)
      .frame(maxWidth: .infinity)
      .accessibilityIdentifier("app-version")
  }
}

extension Sport {
  var icon: String {
    switch self {
    case .ski: "figure.skiing.downhill"
    case .climb: "figure.climbing"
    case .golf: "figure.golf"
    case .strength: "dumbbell.fill"
    }
  }
  var tint: Color {
    switch self {
    case .ski: .cyan
    case .climb: .orange
    case .golf: .mint
    case .strength: .red
    }
  }
  var path: String { self == .strength ? "workout" : rawValue }
}
func number(_ x: Double?, _ suffix: String = "") -> String {
  x.map { String(format: "%.1f", $0) + suffix } ?? "—"
}
struct Summary: View {
  let w: Workout
  var body: some View {
    VStack(alignment: .leading, spacing: 9) {
      Label(w.sport.title, systemImage: w.sport.icon).foregroundStyle(w.sport.tint)
      Text(w.headline).font(.headline)
      Text(w.localDate)
      Text("运动 " + clock(w.active))
      Text("总计 " + clock(w.elapsed))
      switch w.sport {
      case .ski: ski
      case .climb: climb
      case .golf: golf
      case .strength:
        ForEach(w.sets) { s in
          Text(
            s.exercise + " · " + (s.weight == nil ? "自重" : number(s.weight, s.unit))
              + " × \(s.reps)")
        }
      }
      if let n = w.effort { Text("你打的分 \(n) " + Workout.effortWord(n)) }
      Text("平均心率 " + number(w.average))
      Text("最高心率 " + number(w.maximum))
      Text("活动能量 " + number(w.kcal, " 千卡"))
      if let note = w.healthNote { Text(note).foregroundStyle(.secondary) }
      if let b = w.batteryStart, let e = w.batteryEnd {
        Text("电量 \(Int(b))% → \(Int(e))%")
        if w.elapsed >= 60 { Text("每小时约 " + number((b - e) * 3600 / w.elapsed, "%")) }
      }
    }.font(.subheadline).monospacedDigit().frame(maxWidth: .infinity, alignment: .leading)
  }
  var ski: some View {
    let heights = w.confirmedRuns.compactMap(\.descent)
    return Group {
      Text("估计垂降 · 最长 " + w.altitude(heights.max()))
      Text("平均 " + w.altitude(heights.mean))
      ForEach(Level.allCases, id: \.self) { level in
        Text("\(level.title)  \(w.confirmedRuns.filter { $0.level == level }.count) 趟")
      }
      Text("累计上升 " + (w.ascent > 0 ? w.altitude(w.ascent) : "—"))
      Text("下滑 " + clock(w.downhill))
      Text("疑似缆车 " + clock(w.lift))
      Text("停留 " + clock(w.stationary))
      Text("未知 " + clock(w.active - w.downhill - w.lift - w.stationary))
      Text(
        "距离 "
          + number(
            w.distance.map { $0 / (w.options.metric ? 1000 : 1609.344) },
            w.options.metric ? " 公里" : " 英里"))
      Text(
        "最高速度 "
          + number(
            w.fastest.map { $0 * (w.options.metric ? 3.6 : 2.23694) },
            w.options.metric ? " 公里/时" : " 英里/时"))
    }
  }
  var climb: some View {
    let a = w.attempts
    let heights = a.compactMap(\.height)
    let duration = a.reduce(0) { $0 + $1.end - $1.start }
    return Group {
      Text(
        "掉落 \(a.filter { $0.outcome == .fall }.count) · 主动下来 \(a.filter { $0.outcome == .down }.count)"
      )
      Text("估计手腕爬升 " + w.altitude(heights.sumOrNil))
      Text("最高 " + w.altitude(heights.max()) + " · 有效 \(heights.count)/\(a.count)")
      Text("尝试 " + clock(duration) + " · 间歇 " + clock(w.active - duration))
      if !w.waiting.isEmpty { Text("\(w.waiting.count) 次没选结果，不计入") }
      ForEach(a) { item in
        Text(item.route.name + " · " + item.outcome.rawValue + " " + w.altitude(item.height))
      }
    }
  }
  var golf: some View {
    let tempos = w.swings.compactMap { $0.status == .ignored ? nil : $0.tempo }.sorted()
    return Group {
      if w.options.round {
        Text(w.options.course?.name ?? "自选球场")
        if let relative = w.relativeScore { Text("已记球洞相对标准杆 " + String(format: "%+d", relative)) }
        ForEach(w.card) { h in Text("第 \(h.number) 洞 · \(h.score.map(String.init) ?? "—") 杆") }
        Text("步行距离 " + number(w.distance, " 米"))
      }
      if let speed = w.latestHandSpeed { Text("最近有效手速约 " + speed) }
      if !w.options.goal.isEmpty { Text("练习目标 " + w.options.goal) }
      Text("传感器候选 \(w.swings.filter { $0.rotation != nil }.count) 次")
      Text("平均节奏 " + number(tempos.mean))
      if let mean = tempos.mean, tempos.count > 1 {
        let variance = tempos.reduce(0) { $0 + ($1 - mean) * ($1 - mean) } / Double(tempos.count)
        Text("节奏标准差 " + number(sqrt(variance)))
      }
      if !tempos.isEmpty {
        Text("中位数 " + number((tempos[(tempos.count - 1) / 2] + tempos[tempos.count / 2]) / 2))
      }
      ForEach(Set(w.swings.map(\.club)).sorted(), id: \.self) { club in
        Text("\(club) · \(w.swings.filter { $0.club == club && $0.status == .real }.count) 球")
      }
    }
  }
}
