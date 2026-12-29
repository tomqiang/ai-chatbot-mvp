import SwiftUI

struct Rest: View {
  let w: Workout
  var timer = true
  @EnvironmentObject var r: Recorder
  var body: some View {
    if let until = w.restUntil {
      if timer { Text("休息 " + clock(until - Date().seconds)).foregroundStyle(.yellow) }
      HStack {
        Button("−15 秒") { r.edit { $0.restUntil = until - 15 } }
        Button("＋15 秒") { r.edit { $0.restUntil = until + 15 } }
      }
      Button("跳过休息") { r.edit { $0.restUntil = nil } }
      Button("重新计时") { r.edit { $0.restUntil = Date().seconds + Double(w.options.rest) } }
    }
  }
}
struct Strength: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  @EnvironmentObject var link: LinkManager
  @FocusState var adjusting: Bool
  var body: some View {
    let o = w.options
    let count = w.sets.filter { $0.exercise == o.exercise }.count
    let target = o.routine?.moves.first { $0.name == o.exercise }
    Rest(w: w)
    Text(o.exercise).font(.headline)
    if o.bodyweight {
      Text("自重")
    } else {
      Text(number(o.weight, o.unit)).font(.title2.bold()).foregroundStyle(.orange)
        .focusable().focused($adjusting)
        .digitalCrownRotation(
          r.binding(\.options.weight, fallback: o.weight), from: 0, through: 2000, by: 0.5,
          sensitivity: .low, isContinuous: false, isHapticFeedbackEnabled: true
        )
        .onTapGesture { adjusting = true }
        .accessibilityLabel("点按后旋转表冠调节重量")
    }
    Text("× \(o.reps) 次 · 第 \(count+1) 组" + (target.map { " / \($0.targets.count)" } ?? ""))
    Button("完成这组") {
      adjusting = false
      r.edit { w in
        w.addSet(Date().seconds)
        if let target, target.targets.indices.contains(count + 1) {
          let next = target.targets[count + 1]
          w.options.weight = next.weight ?? 0
          w.options.bodyweight = next.weight == nil
          w.options.reps = next.reps ?? o.reps
        }
      }
      WKInterfaceDevice.current().play(.click)
    }.tint(.orange)
    Stepper("\(o.reps) 次", value: r.binding(\.options.reps, fallback: o.reps), in: 1...999)
    if let previous = (link.visible.flatMap { $0.sets.reversed() } + link.catalog.recent).first(
      where: { $0.exercise == o.exercise })
    {
      Text(
        "上次 " + (previous.weight == nil ? "自重" : number(previous.weight, previous.unit))
          + " × \(previous.reps)"
      ).font(.caption)
    }
    choices(
      "换动作",
      Binding(
        get: { o.exercise },
        set: { value in
          r.edit { w in
            w.options.exercise = value
            if let t = o.routine?.moves.first(where: { $0.name == value })?.targets.first {
              w.options.weight = t.weight ?? 0
              w.options.bodyweight = t.weight == nil
              w.options.reps = t.reps ?? 8
            }
          }
        }), exercises(link.catalog, o))
    Toggle("自重", isOn: r.binding(\.options.bodyweight, fallback: o.bodyweight))
    Stepper(
      "重量 " + number(o.weight, o.unit), value: r.binding(\.options.weight, fallback: o.weight),
      in: 0...2000, step: 0.5)
    Stepper(
      "休息 \(o.rest) 秒", value: r.binding(\.options.rest, fallback: o.rest), in: 15...600, step: 15)
    if !w.sets.isEmpty {
      Button("撤销上一组") {
        r.edit {
          _ = $0.sets.popLast()
          $0.restUntil = nil
        }
      }
    }
  }
}
