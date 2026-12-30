import SwiftUI
import WidgetKit

@main
struct WatchApp: App {
  @StateObject private var recorder = Recorder()
  @StateObject private var link = LinkManager.shared
  @Environment(\.scenePhase) var scene
  var body: some Scene {
    WindowGroup {
      Group {
        if let w = recorder.shown {
          if recorder.busy {
            ProgressView("正在准备或保存")
          } else if w.phase == .reviewing {
            Review(w: w)
          } else {
            Live(w: w)
          }
        } else if let done = recorder.saved, done.belongs(to: link.catalog.owner) {
          NavigationStack { SavedScreen(w: link.history.first { $0.id == done.id } ?? done) }
        } else if let done = recorder.finished, done.belongs(to: link.catalog.owner) {
          NavigationStack { ZoneScreen(zones: done.zones ?? []) { recorder.finished = nil } }
        } else {
          Home()
        }
      }
      .environmentObject(recorder).environmentObject(link)
      .onChange(of: scene, initial: true) { _, value in
        // The static complication has no scheduled refresh. Keep existing face slots.
        if value == .active,
          let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String,
          UserDefaults.standard.string(forKey: "sportsFaceRefreshBuild") != build {
          WidgetCenter.shared.reloadTimelines(ofKind: "SportsFace")
          UserDefaults.standard.set(build, forKey: "sportsFaceRefreshBuild")
        }
      }
      .onChange(of: scene) { _, value in
        if value == .active { link.retry() } else { recorder.persist() }
      }
    }
  }
}

struct Home: View {
  @EnvironmentObject var recorder: Recorder
  @EnvironmentObject var link: LinkManager
  var body: some View {
    NavigationStack {
      List {
        if !recorder.notice.isEmpty { Text(recorder.notice) }
        if let range = recorder.lastRange {
          Button {
            recorder.start(.golf, range)
          } label: {
            VStack(alignment: .leading, spacing: 2) {
              Label("再来练习场", systemImage: "play.fill").font(.headline).foregroundStyle(.mint)
              Text(range.club + (link.catalog.owner.isEmpty ? " · 未绑定账号" : " · 传到手机"))
                .font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
            }.padding(.vertical, 5)
          }
          .listRowBackground(RoundedRectangle(cornerRadius: 12).fill(.mint.opacity(0.22)))
          .disabled(recorder.blocked)
        }
        ForEach(Sport.allCases, id: \.self) { sport in
          NavigationLink {
            Setup(sport: sport, o: recorder.options(sport))
          } label: {
            Label {
              Text(sport.title).font(.headline)
            } icon: {
              Image(systemName: sport.icon).foregroundStyle(sport.tint).font(.title3)
            }.padding(.vertical, 5)
          }.disabled(recorder.blocked)
        }
        NavigationLink("本机记录") { History() }
        #if DEBUG
          NavigationLink("传感器实验室") { Laboratory() }
        #endif
        if !link.message.isEmpty { Text(link.message) }
        AppVersion().listRowBackground(Color.clear)
      }.navigationTitle("布布骑士")
    }
  }
}

struct Setup: View {
  let sport: Sport
  @State var o: Options
  @EnvironmentObject var r: Recorder
  @EnvironmentObject var link: LinkManager
  @State var recovery: Recovery?
  static let offline: [Course] = {
    guard let url = Bundle.main.url(forResource: "Courses", withExtension: "json"),
      let data = try? Data(contentsOf: url)
    else { return [] }
    return (try? JSONDecoder().decode([Course].self, from: data)) ?? []
  }()
  var courses: [Course] { link.catalog.courses.isEmpty ? Self.offline : link.catalog.courses }
  var body: some View {
    Form {
      Button(o.lab ? "开始实验" : sport == .golf ? (o.round ? "开始运动 · 下场" : "开始运动 · 练习场") : "开始运动") {
        r.start(sport, o)
      }
      .buttonStyle(.borderedProminent).tint(sport.tint).foregroundStyle(.black).disabled(r.busy)
      if sport == .golf && !o.round && !o.lab {
        Text(link.catalog.owner.isEmpty ? "未绑定账号 · 仅存本机" : "已连接账号 · 保存后传到手机")
          .font(.caption2).foregroundStyle(link.catalog.owner.isEmpty ? Color.yellow : Color.secondary)
      }
      if let recovery {
        NavigationLink {
          TodayScreen(recovery: recovery)
        } label: {
          Text(
            recovery.resting.map { String(format: "今天 · 静息心率 %.0f", $0) }
              ?? "今天 · 心率变异")
        }
      }
      if !link.catalog.plans.isEmpty {
        Text(link.catalog.plans.joined(separator: " · ")).font(.caption)
      }
      if !o.lab {
        switch sport {
        case .ski:
          choices("雪区", $o.area, areas)
          Toggle("单板滑雪", isOn: $o.board)
          levelPicker($o.level)
          Toggle("公制单位", isOn: $o.metric)
          Toggle(
            "自动锁屏", isOn: Binding(get: { o.lock ?? true }, set: { o.lock = $0 }))
          Text("开始 10 秒后锁住触屏，按住表冠解开。要打开健康或定位才有效。").font(.caption2)
        case .climb: RoutePicker(project: $o.project)
        case .golf:
          Button(o.round ? "切换到练习场" : "切换到下场记分") { o.round.toggle() }
          if o.round {
            Picker(
              "球场",
              selection: Binding(
                get: { o.course?.id ?? "" },
                set: { id in
                  o.course = courses.first { $0.id == id }
                  o.tee = ""
                  o.section = "全场"
                })
            ) {
              Text("自选球场").tag("")
              ForEach(courses) { Text($0.name).tag($0.id) }
            }
            if o.course?.pars?.count != 9 { choices("球洞", $o.section, ["全场", "前九洞", "后九洞"]) }
            if let tees = o.course?.tees { choices("发球台", $o.tee, [""] + tees) }
          } else {
            TextField("练习目标", text: $o.goal)
          }
          choices("球杆", $o.club, clubs)
        case .strength:
          if !link.catalog.routines.isEmpty {
            Picker(
              "训练计划",
              selection: Binding(
                get: { o.routine?.id ?? "" },
                set: { id in
                  o.routine = link.catalog.routines.first { $0.id == id }
                  if let routine = o.routine, let move = routine.moves.first {
                    o.unit = routine.unit
                    o.rest = routine.rest
                    o.exercise = move.name
                    o.weight = move.targets.first?.weight ?? 0
                    o.reps = move.targets.first?.reps ?? 8
                    o.bodyweight = move.targets.first?.weight == nil
                  }
                })
            ) {
              Text("自由训练").tag("")
              ForEach(link.catalog.routines) { Text($0.name).tag($0.id) }
            }
          }
          choices("动作", $o.exercise, exercises(link.catalog, o))
          choices("重量单位", $o.unit, ["kg", "lb"])
        }
      }
      if sport == .strength || sport == .climb {
        Stepper("休息 \(o.rest) 秒", value: $o.rest, in: 15...600, step: 15)
      }
      if sport != .strength { Toggle(sport == .golf ? "自动识别挥杆" : "实验性识别", isOn: $o.detect) }
      if sport == .ski || sport == .golf && o.round || o.lab { Toggle("定位测速", isOn: $o.gps) }
      Toggle(o.lab ? "借助健康训练采样" : "保存到苹果健康", isOn: $o.health)
      if o.health && o.gps && !o.lab && (sport == .ski || sport == .golf && o.round) {
        Toggle("保存路线到健康", isOn: Binding(get: { o.saveRoute ?? false }, set: { o.saveRoute = $0 }))
      }
      if o.health && (sport == .golf || o.lab) { Toggle("高频采样", isOn: $o.highRate) }
      Toggle("省电模式", isOn: $o.saver)
      Text(o.health ? "同一时间只运行一项训练，请先结束其他训练。" : "手动模式下，后台采集可能中断。").font(.caption2)
      if link.catalog.owner.isEmpty { Text("未绑定账号，只存在手表和你的 iPhone").font(.caption) }
    }.navigationTitle(sport.title)
      // Reads only what was allowed before. It never asks, so the first time shows nothing.
      .task(id: o.health) { recovery = o.health && !o.lab ? await r.health.recovery() : nil }
  }
}

let areas = ["west": "西区", "central": "中央区", "east": "东区", "silverfir": "银杉区", "alpental": "阿尔彭塔尔"]
let clubs = [
  "1号木", "3号木", "5号木", "混合杆", "3号铁", "4号铁", "5号铁", "6号铁", "7号铁", "8号铁", "9号铁", "P杆", "A杆", "S杆",
  "L杆", "推杆",
]
func exercises(_ c: Catalog, _ o: Options) -> [String] {
  var seen = Set<String>()
  let defaults = ["杠铃卧推", "深蹲", "硬拉", "哑铃弯举", "肩推", "引体向上"]
  return
    ((o.routine?.moves.map(\.name) ?? []) + [o.exercise] + c.recent.map(\.exercise) + defaults
    + c.exercises).filter { seen.insert($0).inserted }
}
func choices(_ title: String, _ value: Binding<String>, _ values: [String: String]) -> some View {
  Picker(title, selection: value) {
    ForEach(values.keys.sorted(), id: \.self) { Text(values[$0]!).tag($0) }
  }
}
func choices(_ title: String, _ value: Binding<String>, _ values: [String]) -> some View {
  Picker(title, selection: value) {
    ForEach(values, id: \.self) { Text($0.isEmpty ? "未选" : $0).tag($0) }
  }
}
func levelPicker(_ value: Binding<Level>) -> some View {
  Picker("难度", selection: value) { ForEach(Level.allCases, id: \.self) { Text($0.title).tag($0) } }
}
struct RoutePicker: View {
  @Binding var project: Project
  @EnvironmentObject var link: LinkManager
  var body: some View {
    Picker(
      "线路",
      selection: Binding(
        get: { project.id },
        set: { id in project = link.catalog.projects.first { $0.id == id } ?? Options().project })
    ) {
      Text("自由线路").tag("")
      ForEach(link.catalog.projects) { Text($0.name).tag($0.id) }
    }
    if project.id.isEmpty {
      TextField("线路名称", text: $project.name)
      choices(
        "岩馆", Binding(get: { project.gym ?? "" }, set: { project.gym = $0.isEmpty ? nil : $0 }),
        [""] + link.catalog.gyms)
      choices(
        "难度", Binding(get: { project.grade ?? "" }, set: { project.grade = $0.isEmpty ? nil : $0 }),
        ["", "VB"] + (0...17).map { "V\($0)" })
      TextField("颜色", text: Binding(get: { project.color ?? "" }, set: { project.color = $0 }))
    }
  }
}
