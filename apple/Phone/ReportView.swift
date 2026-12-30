import Charts
import SwiftUI

// One session from top to bottom: the big number, the curve, the best part, the body.
struct ReportView: View {
  let w: Workout
  let previous: Workout?
  let curve: [Curve.Dot]
  @Binding var films: Bool
  var body: some View {
    let report = Report(w, previous: previous)
    VStack(alignment: .leading, spacing: 2) {
      Text(
        "\(Text(report.value).font(.system(size: 56, weight: .heavy, design: .rounded))) \(Text(report.unit).font(.title3.bold()))"
      )
      if !report.line.isEmpty { Text(report.line).foregroundStyle(.secondary) }
    }.accessibilityElement(children: .combine)
    if w.sport == .golf {
      GolfNext(w: w, films: $films)
      SwingSpeeds(w: w)
    }
    chart
    if !report.best.isEmpty {
      Card(report.bestTitle) {
        LazyVGrid(columns: Array(repeating: GridItem(alignment: .leading), count: 3), spacing: 12) {
          ForEach(report.best, id: \.label) { fact in
            VStack(alignment: .leading, spacing: 2) {
              Text(fact.value).font(.title3.bold())
              Text(fact.label).font(.caption).foregroundStyle(.secondary)
              if !fact.note.isEmpty { Text(fact.note).font(.caption2) }
            }.lineLimit(1).minimumScaleFactor(0.7).accessibilityElement(children: .combine)
          }
        }
      }
    }
    if !report.messy.isEmpty { Card("后来越打越乱") { rows(report.messy) } }
    if let zones = w.zones, zones.contains(where: { $0.seconds > 0 }) {
      Card("心率区间") { ZoneBar(zones: zones) }
    }
    if !report.tired.isEmpty { Card("累不累") { rows(report.tired) } }
    if !report.items.isEmpty { Card(report.itemsTitle) { rows(report.items) } }
  }
  @ViewBuilder var chart: some View {
    switch w.sport {
    case .ski, .climb:
      if curve.count > 1 {
        Card(w.sport == .ski ? "高度和每趟" : "手腕高度和每次") {
          HeightChart(curve: curve, parts: parts, tint: w.sport.tint, metric: w.options.metric)
        }
      } else if bars.count > 1 {
        Card(w.sport == .ski ? "每趟落差" : "每次爬多高") {
          Chart(bars, id: \.n) { bar in
            BarMark(x: .value("第几", "\(bar.n)"), y: .value("高度", bar.height), width: .fixed(14))
              .foregroundStyle(w.sport.tint).cornerRadius(4)
          }.chartYAxisLabel(w.options.metric ? "米" : "英尺").frame(height: 130)
        }
      }
    case .golf:
      if !w.options.round, let club = w.mainClub {
        let turns = w.swings.filter { $0.club == club && $0.status == .real }.compactMap(\.turn)
        if turns.count > 1 {
          Card(club + "：每球的上杆幅度") {
            TurnChart(turns: turns, limit: w.options.longest?[club])
          }
        }
      }
    case .strength: EmptyView()
    }
  }
  struct Bar { var n: Int, height: Double }
  var bars: [Bar] {
    let heights = w.sport == .ski ? w.confirmedRuns.map(\.descent) : w.attempts.map(\.height)
    let scale = w.options.metric ? 1 : 1 / 0.3048
    return heights.enumerated().compactMap { i, h in h.map { Bar(n: i + 1, height: $0 * scale) } }
  }
  var parts: [ClosedRange<Double>] {
    let spans =
      w.sport == .ski
      ? w.confirmedRuns.map { ($0.start, $0.end) } : w.attempts.map { ($0.start, $0.end) }
    return spans.compactMap { $0.1 > $0.0 ? $0.0...$0.1 : nil }
  }
  func rows(_ rows: [Report.Row]) -> some View {
    VStack(spacing: 8) {
      ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
        HStack(alignment: .firstTextBaseline) {
          Text(row.label).foregroundStyle(.secondary)
          Spacer()
          Text(row.value).bold().multilineTextAlignment(.trailing)
        }.font(.subheadline).accessibilityElement(children: .combine)
      }
    }
  }
}

// What people do after a golf session, one tap away: watch it, have it analyzed, write it down.
struct GolfNext: View {
  let w: Workout
  @Binding var films: Bool
  @EnvironmentObject var link: LinkManager
  @Environment(\.dynamicTypeSize) private var textSize
  @ScaledMetric(relativeTo: .title3) private var iconHeight: CGFloat = 26
  @State private var count = 0
  var body: some View {
    let layout =
      textSize.isAccessibilitySize
      ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 8))
    layout {
      Button {
        films = true
      } label: {
        tile("逐杆录像", count > 0 ? "\(count) 段" : "还没有", "video", .mint)
      }
      SportsLink(page: .swing) { tile("挥杆分析", "去分析", "figure.golf", .orange) }
      SportsLink(page: .golf) { tile("球场日记", diary, "flag", .yellow) }
    }
    .fixedSize(horizontal: false, vertical: true)
    .buttonStyle(.plain)
    .listRowInsets(EdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 8))
    .onAppear { count = (try? GolfFilms.films(link, for: w).count) ?? 0 }
  }
  private var diary: String {
    if w.delivery == .synced && w.siteDeleted != true { return "看记录" }
    let today = Calendar.current.isDateInToday(Date(timeIntervalSince1970: w.started))
    return today ? "写今天的" : "去补记"
  }
  private func tile(_ title: String, _ note: String, _ icon: String, _ tint: Color) -> some View {
    VStack(spacing: 4) {
      Image(systemName: icon).font(.title3).foregroundStyle(tint).frame(height: iconHeight)
        .accessibilityHidden(true)
      Text(title).font(.subheadline.bold())
      Text(note).font(.caption).foregroundStyle(.secondary)
    }.lineLimit(1).minimumScaleFactor(0.7).padding(.vertical, 10)
      .frame(maxWidth: .infinity, minHeight: 76, maxHeight: textSize.isAccessibilitySize ? nil : .infinity)
      .background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 14))
      .contentShape(Rectangle()).accessibilityElement(children: .combine)
  }
}

struct SwingSpeeds: View {
  let w: Workout
  var body: some View {
    let swings = w.measuredSwings
    Card("下杆手速 · 估算") {
      if let speed = w.latestHandSpeed {
        Text(speed).font(.title.bold()).monospacedDigit()
        Text("最近有效的一杆 · 共 \(swings.compactMap(w.handSpeed).count) 杆有读数")
          .font(.subheadline).foregroundStyle(.secondary)
      } else {
        Text(swings.isEmpty ? "暂无可测挥杆，手动补球不含手速。" : "这场没有可靠的手速读数。")
      }
      if !swings.isEmpty {
        DisclosureGroup("逐杆手速") {
          ForEach(Array(swings.enumerated().reversed()), id: \.element.id) { i, swing in
            LabeledContent("\(i+1) · \(swing.club) · \(swing.status.rawValue)",
              value: w.handSpeed(swing) ?? "未测到").font(.footnote).monospacedDigit()
          }
        }
      }
      Text("手速来自手腕传感器，适合个人对比。球速需要外部测速设备。")
        .font(.footnote).foregroundStyle(.secondary)
    }
  }
}

struct Card<Content: View>: View {
  let title: String
  let content: Content
  init(_ title: String, @ViewBuilder content: () -> Content) {
    self.title = title
    self.content = content()
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text(title).font(.subheadline).foregroundStyle(.secondary)
      content
    }.padding(.vertical, 4)
  }
}

// The whole session in gray, each counted run or climb in color.
struct HeightChart: View {
  let curve: [Curve.Dot]
  let parts: [ClosedRange<Double>]
  let tint: Color
  let metric: Bool
  var body: some View {
    let scale = metric ? 1 : 1 / 0.3048
    let start = curve.first?.t ?? 0
    Chart {
      ForEach(curve) { p in
        LineMark(
          x: .value("分钟", (p.t - start) / 60), y: .value("高度", p.h * scale),
          series: .value("段", "全程")
        ).foregroundStyle(.gray.opacity(0.6)).lineStyle(StrokeStyle(lineWidth: 1.5))
      }
      ForEach(Array(parts.enumerated()), id: \.offset) { i, part in
        ForEach(curve.filter { part.contains($0.t) }) { p in
          LineMark(
            x: .value("分钟", (p.t - start) / 60), y: .value("高度", p.h * scale),
            series: .value("段", "\(i + 1)")
          ).foregroundStyle(tint).lineStyle(StrokeStyle(lineWidth: 3, lineCap: .round))
        }
      }
    }
    .chartXAxisLabel("分钟").chartYAxisLabel(metric ? "米" : "英尺").frame(height: 170)
    .accessibilityLabel("高度曲线，数到 \(parts.count) 段")
  }
}

struct TurnChart: View {
  let turns: [Double]
  let limit: Double?
  var body: some View {
    let low = (turns + [limit].compactMap { $0 }).min() ?? 0
    let high = (turns + [limit].compactMap { $0 }).max() ?? 1
    Chart {
      ForEach(Array(turns.enumerated()), id: \.offset) { i, v in
        let over = limit.map { v > $0 } ?? false
        PointMark(x: .value("第几球", i + 1), y: .value("上杆", v))
          .symbol(over ? .triangle : .circle).foregroundStyle(over ? Color.orange : .mint)
      }
      if let limit {
        RuleMark(y: .value("目标", limit)).foregroundStyle(.secondary)
          .lineStyle(StrokeStyle(lineWidth: 1, dash: [4, 4]))
          .annotation(position: .top, alignment: .leading) {
            Text(String(format: "目标 %.0f°", limit)).font(.caption2)
          }
      }
    }
    .chartYScale(domain: (low - 10)...(high + 10)).chartXAxisLabel("第几球")
    .frame(height: 150)
  }
}

struct ZoneBar: View {
  let zones: [Zone]
  var body: some View {
    let total = max(1, zones.reduce(0) { $0 + $1.seconds })
    VStack(spacing: 6) {
      GeometryReader { g in
        HStack(spacing: 2) {
          ForEach(Array(zones.enumerated()), id: \.offset) { i, zone in
            RoundedRectangle(cornerRadius: 4)
              .fill(.orange.opacity(0.3 + 0.7 * Double(i + 1) / Double(zones.count)))
              .frame(
                width: max(2, (g.size.width - 2 * CGFloat(zones.count)) * zone.seconds / total))
          }
        }
      }.frame(height: 16).accessibilityHidden(true)
      ForEach(Array(zones.enumerated().reversed()), id: \.offset) { i, zone in
        HStack {
          Text("第 \(i + 1) 区 " + bounds(zone)).foregroundStyle(.secondary)
          Spacer()
          Text(clock(zone.seconds)).monospacedDigit()
        }.font(.caption)
      }
    }
  }
  func bounds(_ z: Zone) -> String {
    switch (z.low, z.high) {
    case (let low?, let high?): String(format: "%.0f 到 %.0f", low, high)
    case (let low?, nil): String(format: "%.0f 以上", low)
    case (nil, let high?): String(format: "%.0f 以下", high)
    default: ""
    }
  }
}
