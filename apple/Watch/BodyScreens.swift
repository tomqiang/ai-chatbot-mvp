import SwiftUI

// Resting numbers next to the person's own usual, before a workout. No verdict.
struct TodayScreen: View {
  let recovery: Recovery
  var body: some View {
    VStack(spacing: 6) {
      if let v = recovery.resting {
        BigNumber(value: String(format: "%.0f", v))
        Text("静息心率" + usual(recovery.usualResting)).font(.footnote)
          .foregroundStyle(off(v, recovery.usualResting) ? .yellow : .secondary)
      }
      if let v = recovery.hrv {
        if recovery.resting == nil {
          BigNumber(value: String(format: "%.0f", v))
          Text("心率变异" + usual(recovery.usualHRV)).font(.footnote)
        } else {
          HStack {
            cell(String(format: "%.0f", v), "心率变异")
            if let o = recovery.usualHRV { cell(String(format: "%.0f", o), "平时") }
          }
        }
      }
    }.monospacedDigit().state("今天", .orange)
  }
  func usual(_ v: Double?) -> String { v.map { String(format: " · 平时 %.0f", $0) } ?? "" }
  func off(_ v: Double, _ usual: Double?) -> Bool { usual.map { abs(v - $0) > $0 * 0.1 } ?? false }
}
func cell(_ value: String, _ label: String) -> some View {
  VStack(spacing: 0) {
    Text(value).font(.title3.bold())
    Text(label).font(.caption2).foregroundStyle(.secondary)
  }.lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity)
}

// One run on the whole screen. The crown goes through the others.
struct RunScreen: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  @State var back = 0.0
  @FocusState var focused: Bool
  var body: some View {
    let runs = w.confirmedRuns
    let i = max(0, runs.count - 1 - Int(back.rounded()))
    VStack(spacing: 6) {
      if r.live.ski.open != nil, back < 0.5 {
        let speed = w.pace(r.live.speed)
        BigNumber(value: speed ?? w.whole(r.live.ski.drop))
        Subline(speed == nil ? "正在往下" : w.paceUnit)
        HStack {
          if speed != nil { cell(w.whole(r.live.ski.drop), "落差") }
          if let t = r.live.ski.time { cell(short(t), "时间") }
        }
      } else if runs.indices.contains(i) {
        let run = runs[i]
        if let fast = w.pace(run.maxSpeed) {
          BigNumber(value: fast, unit: " 最快")
          Subline(w.paceUnit)
          HStack {
            if let v = w.pace(run.averageSpeed) { cell(v, "平均") }
            if let v = run.slope { cell(String(format: "%.0f%%", v), "坡度") }
            cell(w.whole(run.descent), "落差")
          }
        } else {
          BigNumber(value: w.whole(run.descent))
          Subline("落差")
          if !w.options.gps { Subline("想看速度，下次打开定位测速") }
        }
      } else {
        BigNumber(value: "0", unit: " 趟")
        Subline("滑完一趟这里有速度和坡度")
      }
    }
    .monospacedDigit().focusable().focused($focused)
    .digitalCrownRotation(
      $back, from: 0, through: Double(max(1, runs.count - 1)), by: 1, sensitivity: .low,
      isContinuous: false, isHapticFeedbackEnabled: true
    )
    .onAppear { focused = true }
    .onChange(of: runs.count) { _, _ in back = 0 }
    .state(
      r.live.ski.open != nil && back < 0.5 ? "正在滑" : runs.isEmpty ? "每趟" : "第 \(i + 1) 趟", .cyan)
  }
}

struct EffortScreen: View {
  @EnvironmentObject var r: Recorder
  let done: () -> Void
  @State var value = 5.0
  @FocusState var focused: Bool
  var body: some View {
    let n = Int(value.rounded())
    ScrollView {
      VStack(spacing: 5) {
        BigNumber(value: "\(n)").focusable().focused($focused)
          .digitalCrownRotation(
            $value, from: 1, through: 10, by: 1, sensitivity: .low, isContinuous: false,
            isHapticFeedbackEnabled: true)
          .accessibilityLabel("多累")
          .accessibilityValue("\(n)，\(Workout.effortWord(n))")
          .accessibilityAdjustableAction { direction in
            value = min(10, max(1, value + (direction == .increment ? 1 : -1)))
          }
        Text(Workout.effortWord(n)).font(.headline)
        Subline("转表冠，1 到 10")
        Button("存好") {
          r.edit { $0.effort = n }
          done()
        }.tint(.orange)
        Button("不打分") { done() }.buttonStyle(.plain).font(.footnote)
          .foregroundStyle(.secondary).padding(.vertical, 6)
      }
    }.onAppear { focused = true }.state("多累？", .orange)
  }
}

// Right after a range session was stored: what, where it got to, and how hard it was if they like.
struct SavedScreen: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  @State private var value = 5.0
  @State private var turned = false
  @FocusState private var focused: Bool
  var body: some View {
    let n = Int(value.rounded())
    ScrollView {
      VStack(spacing: 4) {
        BigNumber(value: "\(w.balls)", unit: " 球", compact: true)
        Subline(w.reach)
        VStack(spacing: 0) {
          Text(turned ? "多累？\(n) \(Workout.effortWord(n))" : "多累？").font(.headline)
            .foregroundStyle(.orange)
          Subline(turned ? "点「好」记下" : "转表冠打分，不转不记")
        }
        .focusable().focused($focused)
        .digitalCrownRotation(
          $value, from: 1, through: 10, by: 1, sensitivity: .low, isContinuous: false,
          isHapticFeedbackEnabled: true)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("多累")
        .accessibilityValue(turned ? "\(n)，\(Workout.effortWord(n))" : "还没打分")
        .accessibilityAdjustableAction { direction in
          value = min(10, max(1, value + (direction == .increment ? 1 : -1)))
          turned = true
        }
        Button("好") { r.rated(turned ? n : nil) }.tint(.orange)
      }
    }.monospacedDigit()
      .onChange(of: value) { _, _ in turned = true }
      .onAppear { focused = true }
      .state("已存好", .mint)
  }
}

struct ZoneScreen: View {
  let zones: [Zone]
  let done: () -> Void
  var body: some View {
    let most = max(1, zones.map(\.seconds).max() ?? 1)
    ScrollView {
      VStack(spacing: 6) {
        ForEach(Array(zones.enumerated().reversed()), id: \.offset) { i, zone in
          HStack(spacing: 6) {
            Text("\(i + 1)").frame(width: 14)
            GeometryReader { g in
              Capsule().fill(.orange.opacity(0.35 + 0.65 * Double(i + 1) / Double(zones.count)))
                .frame(width: max(6, g.size.width * zone.seconds / most))
            }.frame(height: 12)
            Text(short(zone.seconds)).frame(width: 52, alignment: .trailing)
          }.font(.footnote).foregroundStyle(.secondary)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("第 \(i + 1) 区 " + short(zone.seconds))
        }
        if zones.count >= 3 {
          Subline("高强度 " + short(zones.suffix(2).reduce(0) { $0 + $1.seconds }))
        }
        Button("好") { done() }.tint(.orange)
      }
    }.monospacedDigit().state("心率区间", .orange)
  }
}
