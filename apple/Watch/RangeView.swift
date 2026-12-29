import SwiftUI

// Keep the most recent swing legible at a glance. Manual corrections never create speed readings.
struct RangeView: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  @State private var correcting = false
  var body: some View {
    let club = w.options.club
    let last = w.measuredSwings.last
    let fresh = last.map { Date().seconds - $0.time < 12 } ?? false
    if correcting {
      BigNumber(value: "\(w.balls)", unit: " 球").state(club, .mint)
      HStack {
        Button("−1") { r.edit { $0.takeBall() } }.disabled(w.balls == 0)
          .accessibilityLabel("去掉一球")
        Button("＋1") { r.addBalls(1) }
        Button("＋10") { r.addBalls(10) }
      }
      Button("收起修正") { correcting = false }
    } else {
      if let last {
        HStack(alignment: .firstTextBaseline) {
          Text("\(w.balls) 球").font(.title3.bold())
          Spacer()
          Text(last.status == .practice ? "试挥 · 未计球" : last.status.rawValue)
            .font(.caption.bold()).foregroundStyle(last.status == .practice ? Color.yellow : Color.mint)
        }.lineLimit(1).minimumScaleFactor(0.75).state(last.club, .mint)
        if let speed = w.handSpeedValue(last) {
          HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text("手速约").font(.caption)
            Text(speed)
              .font(.system(size: 34, weight: .bold, design: .rounded)).foregroundStyle(.mint)
            Text(w.paceUnit).font(.caption2)
          }.lineLimit(1).minimumScaleFactor(0.7)
            .accessibilityElement(children: .ignore).accessibilityLabel("手速约 " + speed + " " + w.paceUnit)
        } else {
          Text("这杆手速未测到").font(.headline).foregroundStyle(.secondary)
        }
        Subline(last.note ?? numbers(last) ?? "挥杆已记录")
      } else {
        BigNumber(value: "\(w.balls)", unit: " 球").state(club, .mint)
        Subline(w.options.detect ? "挥杆自动记 · 无需点按" : "手动计球 · 识别已关")
      }
      Button("结束并保存") { r.saveRange() }.tint(.mint)
      if let trend = r.messy {
        messy(trend)
      } else if fresh, let last, last.status == .real, let note = last.note {
        remark(last, note)
      } else if fresh, let last, last.status == .practice {
        Button("其实是球") { r.set(last.id, .real) }
      }
      Button("修正球数") { correcting = true }
    }
    choices("球杆", r.binding(\.options.club, fallback: club), clubs)
    NavigationLink("挥杆详情与目标") {
      ScrollView {
        if let last, last.status == .real { best(last) }
        limit(club)
        averages(club)
        Text("手速按手腕动作估算。球速需要外部测速设备。").font(.caption2).foregroundStyle(.secondary)
      }
    }
  }
  func numbers(_ s: Swing) -> String? {
    let parts = [
      s.turn.map { "上杆 " + degrees($0) }, s.tempo.map { "节奏 " + number($0) },
    ].compactMap { $0 }
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
  }
  func degrees(_ v: Double) -> String { String(format: "%.0f°", v) }
  @ViewBuilder func remark(_ s: Swing, _ note: String) -> some View {
    let best = w.options.best?[s.club]?.swings ?? []
    Text(note).font(.title.bold()).foregroundStyle(.yellow).lineLimit(1).minimumScaleFactor(0.7)
    if w.tooLong(s), let turn = s.turn, let limit = w.options.longest?[s.club] {
      Text(degrees(turn)).font(.title2.bold())
      Subline("你的目标 " + degrees(limit))
    } else if note.hasPrefix(Template.Part.turn.rawValue), let turn = s.turn {
      Text(degrees(turn)).font(.title2.bold())
      Subline("最好三杆 " + (best.compactMap(\.turn).mean.map(degrees) ?? "—"))
    } else if note.hasPrefix(Template.Part.tempo.rawValue), let tempo = s.tempo {
      Text(number(tempo)).font(.title2.bold())
      Subline("最好三杆 " + number(best.compactMap(\.tempo).mean))
    } else {
      Subline("和你最好的三杆不一样")
    }
    Button("不算这球") { r.set(s.id, .ignored) }.state("第 \(w.balls) 球", .yellow)
  }
  @ViewBuilder func messy(_ t: Trend) -> some View {
    Text("越打越乱").font(.title2.bold())
    if let end = t.turnEnd, let start = t.turnStart, (t.turn ?? 0) >= Trend.worse {
      Subline("上杆每次差 " + degrees(end) + "，原来 " + degrees(start))
    } else {
      Subline("节奏比开始时乱 " + number(t.tempo) + " 倍")
    }
    let why = [
      t.pace.flatMap { $0 < 0.85 ? "间隔短了" : nil },
      t.pulse.flatMap { $0 > 5 ? String(format: "心率高 %.0f", $0) : nil },
    ].compactMap { $0 }
    if !why.isEmpty { Subline(why.joined(separator: "，")) }
    Button("知道了") { r.messy = nil }.state("歇会儿？", .yellow)
  }
  // The three swings the person liked best, picked right after hitting them.
  @ViewBuilder func best(_ s: Swing) -> some View {
    let best = w.options.best?[s.club]
    Divider()
    if let best, best.ready, let gap = best.gaps(s) {
      row("和最好三杆比", "")
      row("上杆", gap.turn.magnitude < 2 ? "一样" : (gap.turn > 0 ? "长 " : "短 ") + degrees(gap.turn.magnitude))
      row("节奏", gap.tempo.magnitude < 0.2 ? "一样" : (gap.tempo > 0 ? "慢 " : "快 ") + number(gap.tempo.magnitude))
    }
    let kept = best?.swings.contains { $0.id == s.id } == true
    let count = best?.swings.count ?? 0
    Button(kept ? "已选 · \(count)/3" : "这杆很好 · \(count)/3") { r.edit { $0.praise(s) } }
      .disabled(kept || s.shape == nil || s.turn == nil || s.tempo == nil)
  }
  // No target until the person sets one. The first guess comes from their own swings.
  @ViewBuilder func limit(_ club: String) -> some View {
    let suggested = w.suggestedLimit(club)
    if let limit = w.options.longest?[club] {
      Stepper(
        "上杆目标 " + degrees(limit),
        value: Binding(
          get: { limit }, set: { v in r.edit { $0.options.longest?[club] = v } }), in: 30...400,
        step: 5)
      Button("不设目标") { r.edit { $0.options.longest?[club] = nil } }
    } else if let suggested {
      Button("设上杆目标 " + degrees(suggested)) {
        r.edit { $0.options.longest = ($0.options.longest ?? [:]).merging([club: suggested]) { $1 } }
      }
      Text("比你平时长一点，超过就震一下。").font(.caption2).foregroundStyle(.secondary)
    } else {
      Text("打 3 球后可以设上杆目标").font(.caption2).foregroundStyle(.secondary)
    }
  }
  @ViewBuilder func averages(_ club: String) -> some View {
    let m = w.rhythm(club)
    if m.turn != nil || m.tempo != nil {
      Divider()
      row(club + " 平均", "")
      if let v = m.turn { row("上杆", degrees(v) + (m.turnSpread.map { " ±" + degrees($0) } ?? "")) }
      if let v = m.tempo { row("节奏", number(v) + (m.tempoSpread.map { " ±" + number($0) } ?? "")) }
      if let v = w.pace(m.hand) { row("手速", v + " " + w.paceUnit) }
      if let v = m.lost { row("下杆掉速", String(format: "%.0f%%", v * 100)) }
      if m.hand == nil { Text("同杆满 10 个有效手速后显示平均").font(.caption2).foregroundStyle(.secondary) }
    }
  }
  func row(_ a: String, _ b: String) -> some View {
    HStack {
      Text(a).foregroundStyle(.secondary)
      Spacer()
      Text(b).bold()
    }.font(.footnote).lineLimit(1).minimumScaleFactor(0.7)
  }
}
