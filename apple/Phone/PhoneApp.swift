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
        NavigationStack { Settings() }.tabItem { Label("设置", systemImage: "gearshape") }
      }
      .environmentObject(account).environmentObject(link)
      .onChange(of: phase) { _, value in if value == .active { account.sync(refresh: account.enabled) } }
    }
  }
}

struct Today: View {
  @EnvironmentObject var account: Account
  @EnvironmentObject var link: LinkManager
  var body: some View {
    List {
      TrainingSection()
      Section {
        Label {
          VStack(alignment: .leading, spacing: 4) {
            Text(account.owner.isEmpty ? "未连接网站" : account.enabled ? "网站同步已开启" : "仅保存到手机")
              .font(.headline)
            Text(account.owner.isEmpty ? "登录后可将新运动同步到网站。" :
              account.enabled ? "手表保存后自动上传。网站历史可在「记录」查看。" : "可在设置中开启网站同步。")
              .font(.subheadline).foregroundStyle(.secondary)
          }
        } icon: {
          Image(systemName: account.enabled ? "checkmark.icloud.fill" : "applewatch")
            .foregroundStyle(.mint)
        }.padding(.vertical, 4)
        if account.owner.isEmpty { Button("登录网站") { account.login() } }
        if !link.message.isEmpty { Text(link.message).font(.footnote) }
        if !account.message.isEmpty { Text(account.message).font(.footnote) }
      }
      HealthToday()
      NavigationLink { GolfFilms(workout: nil) } label: {
        Label("挥杆录像", systemImage: "video")
      }
      if !link.catalog.plans.isEmpty {
        Section("今天的计划") {
          ForEach(link.catalog.plans.indices, id: \.self) { Text(link.catalog.plans[$0]) }
          Link("打开运动教练", destination: Account.site.appendingPathComponent("apps/workout/coach"))
        }
      }
      Section("最近运动") {
        let recent = TimelineEntry.combine(link.visible, account.book.visible)
        if recent.isEmpty {
          Text(account.enabled ? "保存运动后，这里会显示手表和网站的记录。" : "在手表结束并保存运动后，记录会出现在这里。")
            .foregroundStyle(.secondary)
        }
        ForEach(recent.prefix(5)) { item in HistoryItem(item: item) }
      }
    }.navigationTitle("今天")
  }
}
struct Row: View {
  @EnvironmentObject var account: Account
  let w: Workout
  var body: some View {
    NavigationLink {
      Detail(id: w.id)
    } label: {
      Label {
        VStack(alignment: .leading, spacing: 4) {
          Text(w.sport.title + " · " + w.headline).bold()
          if w.sport == .golf, let speed = w.latestHandSpeed {
            Text("最近有效手速约 " + speed).font(.subheadline).monospacedDigit()
          }
          Text(w.localDate + " · " + w.syncDescription(enabled: account.enabled))
            .font(.caption).foregroundStyle(w.owner.isEmpty || w.delivery == .failed || w.delivery == .conflict ? Color.orange : Color.secondary)
        }
      } icon: {
        Image(systemName: w.sport.icon).foregroundStyle(w.sport.tint)
      }
    }
  }
}
struct Records: View {
  @EnvironmentObject var account: Account
  @State var sport: Sport?
  var body: some View {
    List {
      Picker("运动", selection: $sport) {
        Text("全部").tag(Sport?.none)
        ForEach(Sport.allCases, id: \.self) { Text($0.title).tag($0 as Sport?) }
      }.pickerStyle(.segmented)
      HistoryRows(sport: sport)
    }.navigationTitle("运动记录").refreshable {
      account.sync(refresh: true)
      while account.busy && !Task.isCancelled { try? await Task.sleep(for: .milliseconds(150)) }
    }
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
        SyncStatus(w: w)
        if w.sport == .golf && !w.measuredSwings.isEmpty {
          NavigationLink { GolfFilms(workout: w) } label: {
            Label("逐杆视频回放", systemImage: "film")
          }
        }
        ReportView(w: w, previous: previous(w), curve: curve)
        ForEach(account.book.rows.filter { $0.sessions.contains(w.id) }) { row in
          NavigationLink("网站记录 · " + row.title) { SiteDetails(id: row.id) }
        }
        Section {
          DisclosureGroup("全部数字") { Summary(w: w) }
          NavigationLink("核对与修改") { EditSession(w: w) }.disabled(account.busy)
        }
      }.confirmationDialog("删除手机副本？手表、健康和网站记录将保留。", isPresented: $deleting) {
        Button("确认删除", role: .destructive) {
          link.delete(w)
          dismiss()
        }
      }.navigationTitle(w.sport.title + " · " + w.localDate)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          Menu {
            Button("删除手机副本", role: .destructive) { deleting = true }.disabled(account.busy)
          } label: { Label("更多", systemImage: "ellipsis.circle") }
        }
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

struct SyncStatus: View {
  let w: Workout
  @EnvironmentObject var account: Account
  @EnvironmentObject var link: LinkManager
  @State private var target: String?
  var body: some View {
    Section {
      Label(w.syncDescription(enabled: account.enabled),
        systemImage: w.delivery == .synced ? "checkmark.icloud" : "iphone")
        .font(.subheadline.bold())
      if w.owner.isEmpty && account.enabled && !account.owner.isEmpty {
        Button("仅同步这条记录到网站") { target = account.owner }
          .disabled(account.busy)
      } else if w.delivery == .conflict {
        Text("网站已有修改或记录不完整。请先核对原日记，应用不会覆盖它。")
      } else if w.delivery != .synced && !account.enabled {
        Text(account.owner.isEmpty ? "请先在设置里登录并开启网站同步。" :
          w.owner.isEmpty ? "开启网站同步后，仍需单独确认这条记录。" : "在设置里打开网站同步后会自动上传。")
          .font(.footnote).foregroundStyle(.secondary)
      } else if w.delivery == .failed && account.enabled {
        Button("重试上传") { account.sync() }.disabled(account.busy)
      }
      if w.delivery == .synced || w.delivery == .conflict {
        Link("打开网站记录", destination: Account.site.appendingPathComponent("apps/" + w.sport.path))
      }
      if !link.message.isEmpty { Text(link.message).font(.footnote) }
      if w.delivery == .failed && !account.message.isEmpty { Text(account.message).font(.footnote) }
    }.alert("确认这是你的运动？", isPresented: Binding(
      get: { target != nil }, set: { if !$0 { target = nil } }), presenting: target
    ) { owner in
      Button("确认绑定并上传") { account.confirmGuest(w, for: owner) }
      Button("取消", role: .cancel) {}
    } message: { owner in
      Text("\(w.localDate) · \(w.sport.title) · \(w.headline)\n仅将这一场绑定到当前网站账号（\(owner.prefix(8))），上传运动明细和已有的心率摘要。其他本机记录保持不变。绑定后无法改归其他账号。")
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
        Button("更新手表资料并重试上传") { account.sync(refresh: true) }.disabled(
          account.busy || account.owner.isEmpty)
      }
      Text("从网站取回今天的计划、抱石线路、球场和训练方案。开启网站同步后也会重试待上传的记录。")
        .font(.footnote).foregroundStyle(.secondary)
      if !link.labs.isEmpty {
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
      }
    }.navigationTitle("手表与同步").confirmationDialog(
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
          Toggle("同步网站运动记录", isOn: $account.enabled).onChange(of: account.enabled) { _, on in
            if on { account.sync() }
          }
          Button("退出并撤销授权", role: .destructive) { Task { await account.logout() } }.disabled(
            account.busy)
        }
        if !account.message.isEmpty { Text(account.message) }
      }
      Section {
        NavigationLink("手表连接与资料更新") { WatchStatus() }
      }
      DisclosureGroup("同步哪些数据？") {
        Text("网站同步默认关闭。开启后下载网站健身记录，并同步手机对网站备注、时长、训练组和练习球数的修改。开启后把每场的汇总和明细存到你自己的网站账号，包括心率、心率区间、静息心率、心率变异和主观强度。不上传逐秒心率、活动能量、高度曲线、完整轨迹、原始动作或视频。")
        Text("在手表开始运动前可单独选择苹果健康、定位或省电模式。离线记录保留在原账号下。")
      }
      DisclosureGroup("网站应用") {
        Link("运动教练", destination: Account.site.appendingPathComponent("apps/workout/coach"))
        ForEach(Sport.allCases, id: \.self) { s in
          Link(s.title, destination: Account.site.appendingPathComponent("apps/" + s.path))
        }
        Link("挥杆分析", destination: Account.site.appendingPathComponent("apps/swing"))
      }
    }.navigationTitle("设置")
  }
}
