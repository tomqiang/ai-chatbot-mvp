import SwiftUI

struct Live: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  @State var page = 0
  // Skiing and climbing fill the first screen with one number and name their state beside the time.
  var big: Bool {
    w.phase == .recording && !w.options.lab && (w.sport == .ski || w.sport == .climb)
  }
  var body: some View {
    TabView(selection: $page) {
      NavigationStack {
        ScrollView {
          VStack(spacing: 5) {
            if !big {
              HStack {
                Image(systemName: w.sport.icon).foregroundStyle(w.sport.tint)
                Text(w.phase == .recording ? clock(w.active) : "已暂停").bold().font(.subheadline)
                if let pulse = w.pulse {
                  Text("♥ \(Int(pulse))").foregroundStyle(.pink).font(.caption2)
                }
              }
            }
            if w.options.lab {
              Experiment(w: w)
            } else if w.phase == .recording {
              switch w.sport {
              case .ski: Ski(w: w)
              case .climb: Climbing(w: w)
              case .golf: Golf(w: w)
              case .strength: Strength(w: w)
              }
            } else {
              Text(w.headline)
              Button("继续运动") { r.resume() }
            }
            if big { Text("运动 " + clock(w.active)).font(.caption) }
            Label(number(w.pulse, " 次/分"), systemImage: "heart.fill").foregroundStyle(.pink)
            Text(number(w.kcal, " 千卡")).font(.caption)
            if !r.notice.isEmpty { Text(r.notice).font(.caption).foregroundStyle(.yellow) }
            Button("运动控制") { page = 3 }
          }
        }.pickerStyle(.navigationLink)
      }.tag(0)
      if w.sport == .ski && !w.options.lab {
        ScrollView {
          VStack(alignment: .leading) {
            Text("当前滑行").foregroundStyle(.cyan)
            Text(w.altitude(r.live.ski.drop)).font(.title2)
            Text(r.live.ski.time.map(clock) ?? "—")
            let scale = w.options.metric ? 3.6 : 2.23694
            let unit = w.options.metric ? " 公里/时" : " 英里/时"
            Text("速度 " + number(r.live.speed.map { $0 * scale }, unit))
            Text("最高 " + number(w.fastest.map { $0 * scale }, unit))
            Text("累计 " + number(w.distance, " 米"))
          }
        }.tag(1)
      }
      if !w.options.lab { NavigationStack { Corrections(w: w) }.tag(2) }
      ScrollView {
        VStack {
          if w.phase == .recording {
            Button("暂停") { r.pause() }
          } else {
            Button("继续") {
              r.resume()
              page = 0
            }
          }
          if w.attemptStart != nil {
            Text("请先点「下来了」")
            Button("忽略本次尝试") { r.dropAttempt() }
          } else {
            Button("结束并回顾") { r.review() }.tint(.orange)
          }
          Text("电量 " + number(r.sensors.battery, "%"))
          if !w.options.lab { Summary(w: w) }
        }
      }.tag(3)
    }.tabViewStyle(.page).monospacedDigit()
  }
}

struct Review: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  @State private var confirm = false
  var body: some View {
    NavigationStack {
      List {
        Button("保存记录") { r.finish() }.tint(.mint)
        if !r.notice.isEmpty { Text(r.notice).font(.caption) }
        if !w.options.lab {
          NavigationLink("核对与修改") { Corrections(w: w) }
          if w.runs.contains(where: { !$0.confirmed }) { Text("未确认的滑行不会计入总趟数") }
          if !w.waiting.isEmpty { Text("\(w.waiting.count) 次没选结果，不计入") }
        }
        Summary(w: w)
        Button("放弃记录", role: .destructive) { confirm = true }
      }.navigationTitle("运动回顾").confirmationDialog("确认放弃本次记录？", isPresented: $confirm) {
        Button("确认放弃", role: .destructive) { r.discard() }
        Button("取消", role: .cancel) {}
      }
    }
  }
}

struct History: View {
  @EnvironmentObject var link: LinkManager
  @State var target: Workout?
  var body: some View {
    List {
      if link.visible.isEmpty { Text("尚无记录") }
      ForEach(link.visible) { w in
        NavigationLink {
          List {
            Summary(w: w)
            if !w.options.lab {
              Text(w.delivery.rawValue)
              Button(w.owner.isEmpty ? "发送到手机本机" : "重新传到手机") { link.retry(w.id) }
              if w.owner.isEmpty { Text("仅在手机未登录时可见，不会上传网站。").font(.caption2) }
            }
            Button("删除本机记录", role: .destructive) { target = w }
          }
        } label: {
          VStack(alignment: .leading) {
            Text(w.options.lab ? "传感器实验" : w.sport.title).foregroundStyle(w.sport.tint)
            Text(w.localDate).font(.caption)
            Text(w.headline).font(.caption)
          }
        }
      }
    }.confirmationDialog(
      "只删除手表副本？", isPresented: Binding(get: { target != nil }, set: { if !$0 { target = nil } }),
      presenting: target
    ) { w in
      Button("确认删除", role: .destructive) { link.delete(w) }
    }
  }
}

struct Corrections: View {
  let w: Workout
  @EnvironmentObject var r: Recorder
  var body: some View {
    let item = r.current ?? w
    return List {
      switch item.sport {
      case .ski: SkiEdits(w: item)
      case .climb:
        Button("补一次") { r.edit { $0.addMissed(at: Date().seconds) } }
        ForEach(item.waiting.reversed()) { found in
          VStack {
            Text("待选结果 " + item.altitude(found.height)).foregroundStyle(.yellow)
            Button("完攀") { r.sort(found, as: .send) }
            Button("掉落") { r.sort(found, as: .fall) }
            Button("自己下") { r.sort(found, as: .down) }
            Button("没在爬") { r.sort(found, as: nil) }
          }.buttonStyle(.bordered)
        }
        ForEach(item.attempts.reversed()) { a in
          VStack {
            Text(a.route.name)
            Picker(
              "结果",
              selection: Binding(
                get: { a.outcome },
                set: { value in
                  r.edit { w in
                    if let i = w.attempts.firstIndex(where: { $0.id == a.id }) {
                      w.attempts[i].outcome = value
                      w.attempts[i].hold = nil
                      w.attempts[i].reason = nil
                    }
                  }
                })
            ) { ForEach([Outcome.send, .fall, .down], id: \.self) { Text($0.rawValue).tag($0) } }
            Stepper(
              "高度 " + item.altitude(a.height),
              value: Binding(
                get: { a.height ?? 0 },
                set: { value in
                  r.edit { w in
                    if let i = w.attempts.firstIndex(where: { $0.id == a.id }) {
                      w.attempts[i].height = value
                      w.attempts[i].origin = .corrected
                    }
                  }
                }), in: 0...15, step: 0.1)
            if a.outcome == .fall && !a.route.holds.isEmpty { FallDetails(attempt: a) }
            Button("移除") { r.edit { $0.attempts.removeAll { $0.id == a.id } } }
          }
        }
      case .golf:
        if item.options.round { Scorecard(w: item) }
        ForEach(item.swings.reversed()) { swing in
          Text(swing.club + " · " + number(swing.tempo))
          Picker(
            "分类",
            selection: Binding(
              get: { swing.status },
              set: { value in
                r.edit { w in
                  if let i = w.swings.firstIndex(where: { $0.id == swing.id }) {
                    w.swings[i].status = value
                  }
                }
              })
          ) {
            ForEach([Shot.real, .practice, .ignored, .pending], id: \.self) {
              Text($0.rawValue).tag($0)
            }
          }
          Button("删除挥杆") { r.edit { $0.swings.removeAll { $0.id == swing.id } } }
        }
      case .strength:
        ForEach(item.sets.reversed()) { s in
          Text(s.exercise)
          Stepper(
            "\(s.reps) 次",
            value: Binding(
              get: { s.reps },
              set: { v in
                r.edit { w in
                  if let i = w.sets.firstIndex(where: { $0.id == s.id }) { w.sets[i].reps = v }
                }
              }), in: 1...999)
          if let weight = s.weight {
            Stepper(
              number(weight, s.unit),
              value: Binding(
                get: { weight },
                set: { v in
                  r.edit { w in
                    if let i = w.sets.firstIndex(where: { $0.id == s.id }) { w.sets[i].weight = v }
                  }
                }), in: 0...2000, step: 0.5)
          }
          Button("删除此组") { r.edit { $0.sets.removeAll { $0.id == s.id } } }
        }
      }
    }.navigationTitle("核对与修改")
  }
}
