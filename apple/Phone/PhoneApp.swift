import SwiftUI

@main
struct PhoneApp: App {
  @StateObject var account = Account()
  @StateObject var link = LinkManager.shared
  @Environment(\.scenePhase) var phase
  var body: some Scene {
    WindowGroup {
      TabView {
        NavigationStack { Today() }.tabItem { Label("今天", systemImage: "sun.max") }
        NavigationStack { Records() }.tabItem { Label("记录", systemImage: "clock.arrow.circlepath") }
        NavigationStack { WatchStatus() }.tabItem { Label("手表", systemImage: "applewatch") }
        NavigationStack { Settings() }.tabItem { Label("设置", systemImage: "gearshape") }
      }
      .environmentObject(account).environmentObject(link)
      .onChange(of: phase) { _, value in if value == .active { account.sync() } }
    }
  }
}

struct Today: View {
  @EnvironmentObject var account: Account
  @EnvironmentObject var link: LinkManager
  var body: some View {
    List {
      Section {
        VStack(alignment: .leading, spacing: 12) {
          Image(systemName: "figure.run.circle.fill").font(.largeTitle).foregroundStyle(.mint)
          Text("布布骑士运动").font(.title2.bold())
          Text(link.reachable ? "手表已连接" : "手表离线时也可以独立记录").foregroundStyle(.secondary)
        }.padding(.vertical, 8)
        if account.owner.isEmpty {
          Button("登录并连接网站") { account.login() }
        } else {
          Button("更新手表上的计划和项目") { account.sync(refresh: true) }.disabled(account.busy)
        }
        if !account.message.isEmpty { Text(account.message) }
        if !link.message.isEmpty { Text(link.message) }
      }
      Section("今天的计划") {
        if link.catalog.plans.isEmpty { Text("暂无已下载的计划").foregroundStyle(.secondary) }
        ForEach(link.catalog.plans.indices, id: \.self) { Text(link.catalog.plans[$0]) }
        Link("打开运动教练", destination: Account.site.appendingPathComponent("apps/workout/coach"))
      }
      Section("最近运动") {
        if link.visible.isEmpty { Text("完成运动后，手表会在连接时自动传回记录。") }
        ForEach(link.visible.prefix(5)) { Row(w: $0) }
      }
    }.navigationTitle("今天")
  }
}
struct Row: View {
  let w: Workout
  var body: some View {
    NavigationLink {
      Detail(id: w.id)
    } label: {
      Label {
        VStack(alignment: .leading, spacing: 4) {
          Text(w.sport.title + " · " + w.headline).bold()
          Text(w.localDate + " · " + (w.owner.isEmpty ? "只在本机" : w.delivery.rawValue)).font(.caption).foregroundStyle(.secondary)
        }
      } icon: {
        Image(systemName: w.sport.icon).foregroundStyle(w.sport.tint)
      }
    }
  }
}
struct Records: View {
  @EnvironmentObject var link: LinkManager
  @State var sport: Sport?
  var body: some View {
    List {
      Picker("运动", selection: $sport) {
        Text("全部").tag(Sport?.none)
        ForEach(Sport.allCases, id: \.self) { Text($0.title).tag($0 as Sport?) }
      }.pickerStyle(.segmented)
      ForEach(link.visible.filter { sport == nil || $0.sport == sport }) { Row(w: $0) }
      if link.visible.isEmpty { Text("暂无手机记录") }
    }.navigationTitle("运动记录")
  }
}
struct Detail: View {
  let id: UUID
  @EnvironmentObject var link: LinkManager
  @EnvironmentObject var account: Account
  @Environment(\.dismiss) var dismiss
  @State var deleting = false
  @State var curve = [Curve.Dot]()
  func previous(_ w: Workout) -> Workout? {
    link.visible.first {
      $0.started < w.started && $0.previousKey == w.previousKey
        && (!w.options.round || $0.options.course?.id == w.options.course?.id)
    }
  }
  var body: some View {
    if let w = link.visible.first(where: { $0.id == id }) {
      List {
        ReportView(w: w, previous: previous(w), curve: curve)
        Section {
          DisclosureGroup("全部数字") { Summary(w: w) }
        }
        Section("网站同步") {
          Text(w.owner.isEmpty ? "没绑定网站账号，只留在这台 iPhone 和手表，不会上传" : w.delivery.rawValue)
          if w.delivery == .conflict { Text("网站已有修改或记录不完整。请先查看原日记，应用不会强行覆盖。") }
          NavigationLink("核对与修改") { EditSession(w: w) }.disabled(account.busy)
          if !w.owner.isEmpty {
            Link("查看网站记录", destination: Account.site.appendingPathComponent("apps/" + w.sport.path))
          }
          Button("删除手机副本", role: .destructive) { deleting = true }.disabled(account.busy)
        }
      }.confirmationDialog("删除手机副本？手表、健康和网站记录将保留。", isPresented: $deleting) {
        Button("确认删除", role: .destructive) {
          link.delete(w)
          dismiss()
        }
      }.navigationTitle(w.sport.title + " · " + w.localDate)
        .navigationBarTitleDisplayMode(.inline)
        .task(id: w.id) {
          let url = link.store.curve(w.id)
          let sport = w.sport
          curve = await Task.detached {
            // Climbs are short, so they need finer steps to keep their shape.
            Curve.line(
              (try? Curve.read(url)) ?? [], sport: sport, most: sport == .climb ? 1600 : 500)
          }.value
        }
    }
  }
}

struct EditSession: View {
  @State var w: Workout
  @EnvironmentObject var link: LinkManager
  @EnvironmentObject var account: Account
  @Environment(\.dismiss) var dismiss
  var body: some View {
    Form {
      ForEach($w.runs) { $run in
        Toggle("计入总趟数", isOn: $run.confirmed)
        Picker("难度", selection: $run.level) {
          ForEach(Level.allCases, id: \.self) { Text($0.title).tag($0) }
        }
        TextField("垂降（米）", value: $run.descent, format: .number).keyboardType(.decimalPad)
      }
      ForEach($w.attempts) { $a in
        Text(a.route.name + " · " + a.outcome.rawValue)
        TextField("手腕爬升（米）", value: $a.height, format: .number).keyboardType(.decimalPad)
        if a.outcome == .fall && !a.route.id.isEmpty {
          Picker("岩点", selection: $a.hold) {
            Text("待补充").tag(String?.none)
            ForEach(Array(a.route.holds.enumerated()), id: \.offset) { i, id in
              Text("第 \(i+1) 个").tag(id as String?)
            }
          }
          Picker("原因", selection: $a.reason) {
            Text("待补充").tag(String?.none)
            ForEach(["foot", "hand", "swing", "reach", "pump", "fear"].indices, id: \.self) { i in
              Text(["脚掉了", "手脱了", "甩出去了", "够不到", "没劲了", "没敢出手"][i]).tag(
                ["foot", "hand", "swing", "reach", "pump", "fear"][i] as String?)
            }
          }
        }
      }
      ForEach($w.card) { $h in
        Section("第 \(h.number) 洞") {
          TextField("标准杆", value: $h.par, format: .number).keyboardType(.numberPad)
          TextField("杆数", value: $h.score, format: .number).keyboardType(.numberPad)
          TextField("推杆", value: $h.putts, format: .number).keyboardType(.numberPad)
        }
      }
      ForEach($w.swings) { $s in
        Picker(s.club, selection: $s.status) {
          ForEach([Shot.pending, .real, .practice, .ignored], id: \.self) {
            Text($0.rawValue).tag($0)
          }
        }
      }
      ForEach($w.sets) { $s in
        Text(s.exercise)
        TextField("重量（" + s.unit + "）", value: $s.weight, format: .number).keyboardType(.decimalPad)
        Stepper("\(s.reps) 次", value: $s.reps, in: 1...999)
      }
    }.navigationTitle("核对与修改").toolbar {
      Button("保存") {
        guard let original = link.visible.first(where: { $0.id == w.id }),
          original.revision == w.revision
        else { return }
        for i in w.runs.indices where w.runs[i].descent != original.runs[i].descent {
          w.runs[i].origin = .corrected
        }
        for i in w.attempts.indices where w.attempts[i].height != original.attempts[i].height {
          w.attempts[i].origin = .corrected
        }
        w.revision += 1
        w.delivery = .received
        if link.update(w) {
          account.sync()
          dismiss()
        }
      }.disabled(account.busy)
    }
  }
}

struct WatchStatus: View {
  @EnvironmentObject var link: LinkManager
  @EnvironmentObject var account: Account
  @State var deleting: URL?
  var body: some View {
    List {
      Section("连接") {
        Text(link.pairing)
        Label(link.reachable ? "手表在线" : "手表当前不可达", systemImage: "applewatch")
        Text(
          "待同步 \(link.visible.filter { !$0.owner.isEmpty && $0.delivery != .synced }.count) · 失败 \(link.visible.filter { $0.delivery == .failed || $0.delivery == .conflict }.count)"
        )
        if let date = account.last { Text("上次成功 " + date.formatted()) }
        if !link.message.isEmpty { Text(link.message) }
        if !account.message.isEmpty { Text(account.message) }
        Button("刷新配置并重试") { account.sync(refresh: true) }.disabled(
          account.busy || account.owner.isEmpty)
      }
      Section("传感器实验室") {
        Text("原始数据仅在手表上手动发送后出现。导出文件可能含位置和心率。")
        ForEach(link.labs, id: \.self) { url in
          NavigationLink {
            LabDetail(url: url)
          } label: {
            Text(
              "实验 " + url.lastPathComponent.prefix(8) + " · "
                + ByteCountFormatter.string(
                  fromByteCount: Int64(
                    (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0),
                  countStyle: .file))
          }.swipeActions { Button("删除", role: .destructive) { deleting = url } }
        }
      }
    }.navigationTitle("手表").confirmationDialog(
      "删除手机上的实验文件？",
      isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
      presenting: deleting
    ) { url in
      Button("删除", role: .destructive) { link.removeLab(url) }
    }
  }
}
struct LabDetail: View {
  let url: URL
  @State var output: URL?
  @State var text = ""
  @State var busy = false
  @State var sport = Sport.ski
  var body: some View {
    List {
      Picker("回放算法", selection: $sport) {
        ForEach(Sport.allCases, id: \.self) { Text($0.title).tag($0) }
      }
      Button("校验并回放") { process(nil) }
      Text(text)
      Button("准备表格文件（CSV）") { process(true) }
      Button("准备逐行数据（JSONL）") { process(false) }
      if let output {
        ShareLink(item: output) { Label("导出文件", systemImage: "square.and.arrow.up") }
      }
      if busy { ProgressView() }
    }.disabled(busy).navigationTitle("实验回放").onDisappear {
      if let output { try? FileManager.default.removeItem(at: output) }
    }
  }
  func process(_ csv: Bool?) {
    let source = url
    let kind = sport
    if let output { try? FileManager.default.removeItem(at: output) }
    output = nil
    busy = true
    Task {
      defer { busy = false }
      do {
        if let csv {
          output = try await Task.detached { try Lab.export(source, csv: csv) }.value
        } else {
          let a = try await Task.detached { try Analysis.replay(source, sport: kind) }.value
          text =
            "共 \(a.rates.values.reduce(0){$0+$1.count}) 个样本 · \(a.rates[.marker]?.count ?? 0) 个标记\n动作频率 "
            + number(a.rates[.motion]?.hz, " 赫兹")
            + "\n滑行候选 \(a.suggestions.count) 趟 · 爬升候选 \(a.climbs.count) 次 · 挥杆候选 \(a.candidates.count) 次\n估计手腕爬升 "
            + number(a.climb.height ?? a.climbs.last?.height, " 米")
        }
      } catch { text = "文件不完整或校验失败，已保留原件" }
    }
  }
}
struct Settings: View {
  @EnvironmentObject var account: Account
  var body: some View {
    Form {
      Section("网站账号") {
        if account.owner.isEmpty {
          Button("使用受邀账号登录") { account.login() }
        } else {
          Text("已连接 · " + account.owner.prefix(8))
          Toggle("同步运动摘要到网站", isOn: $account.enabled).onChange(of: account.enabled) { _, on in
            if on { account.sync() }
          }
          Button("退出并撤销授权", role: .destructive) { Task { await account.logout() } }.disabled(
            account.busy)
        }
        if !account.message.isEmpty { Text(account.message) }
      }
      Section("隐私") {
        Text("网站同步默认关闭。开启后把每场的汇总和明细存到你自己的网站账号，包括心率、心率区间、静息心率、心率变异和主观强度。不上传逐秒心率、活动能量、高度曲线、完整轨迹、原始动作或视频。")
        Text("在手表开始运动前可单独选择苹果健康、定位或省电模式。离线记录保留在原账号下。")
      }
      Section("网站应用") {
        ForEach(Sport.allCases, id: \.self) { s in
          Link(s.title, destination: Account.site.appendingPathComponent("apps/" + s.path))
        }
        Link("挥杆分析", destination: Account.site.appendingPathComponent("apps/swing"))
      }
    }.navigationTitle("设置")
  }
}
