import SwiftUI

// The newest watch session at the top of the home page: how far it got, and the one thing to do.
struct LatestCard: View {
  let w: Workout
  @EnvironmentObject var account: Account
  @EnvironmentObject var link: LinkManager
  @Environment(\.dynamicTypeSize) private var textSize
  @ScaledMetric(relativeTo: .footnote) private var ring = 30.0
  // Kept here and not in links: confirming an upload changes the buttons, and the page that is open
  // must not close with them. The id stays too, for when a newer session arrives meanwhile.
  private enum Page: Hashable { case detail(UUID), compare(UUID), settings, site(String) }
  @State private var page: Page?
  private var big: Bool { textSize.isAccessibilitySize }
  var body: some View {
    let place = account.place(w)
    let tint: Color = place.needsPerson ? .orange : .mint
    VStack(alignment: .leading, spacing: 12) {
      Button {
        page = .detail(w.id)
      } label: {
        HStack(spacing: 12) {
          Image(systemName: w.sport.icon).font(.title2).foregroundStyle(w.sport.tint)
          VStack(alignment: .leading, spacing: 3) {
            Text(w.sport.title + " · " + w.headline).font(.headline)
            Text(when).font(.footnote).foregroundStyle(.secondary)
          }
          Spacer(minLength: 0)
          Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
        }.contentShape(Rectangle())
      }
      path(place)
      VStack(alignment: .leading, spacing: 3) {
        Text(place.title).font(.subheadline.bold()).foregroundStyle(tint)
        // The last answer is more exact than the general note, such as an expired sign-in.
        Text(
          place == .failed && !w.missingPars && !account.message.isEmpty
            ? account.message : place.note(for: w)
        )
        .font(.footnote).foregroundStyle(.secondary)
        .fixedSize(horizontal: false, vertical: true)
      }
      actions(place)
    }
    .buttonStyle(.plain).panel()
    .overlay(
      RoundedRectangle(cornerRadius: 20)
        .strokeBorder(place.needsPerson ? Color.orange.opacity(0.45) : .clear)
    )
    .navigationDestination(item: $page) { page in
      switch page {
      case .detail(let id): Detail(id: id)
      case .compare(let id): SiteCompare(id: id)
      case .settings: Settings()
      case .site(let id): SiteDetails(id: id)
      }
    }
  }
  private var when: String {
    let start = Date(timeIntervalSince1970: w.started)
    let day =
      Calendar.current.isDateInToday(start)
      ? "今天" : Calendar.current.isDateInYesterday(start) ? "昨天" : w.localDate
    let time = start.formatted(.dateTime.hour().minute())
    let speed = w.sport == .golf ? w.latestHandSpeed.map { " · 手速约 " + $0 } ?? "" : ""
    return day + " " + time + speed
  }
  // A session is on this iPhone only because the watch had saved it, so two steps are always done.
  private func path(_ place: Place) -> some View {
    let site = place == .saved ? "checkmark" : place == .deleted ? "xmark" : "minus"
    return Group {
      if big {
        // Three names no longer fit beside each other.
        VStack(alignment: .leading, spacing: 10) {
          HStack(spacing: 12) { step("手表", "checkmark", true) }
          HStack(spacing: 12) { step("手机", "checkmark", true) }
          HStack(spacing: 12) { step("网站", site, place == .saved) }
        }
      } else {
        HStack(spacing: 6) {
          VStack(spacing: 4) { step("手表", "checkmark", true) }.frame(minWidth: 52)
          line(true)
          VStack(spacing: 4) { step("手机", "checkmark", true) }.frame(minWidth: 52)
          line(place == .saved)
          VStack(spacing: 4) { step("网站", site, place == .saved) }.frame(minWidth: 52)
        }
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("手表和手机已存，" + place.title)
  }
  @ViewBuilder private func step(_ name: String, _ symbol: String, _ done: Bool) -> some View {
    Image(systemName: symbol).font(.footnote.bold())
      .foregroundStyle(done ? Color.black : Color.secondary)
      .frame(width: ring, height: ring)
      .background(done ? Color.mint : Color.clear, in: Circle())
      .overlay(
        Circle().strokeBorder(
          done ? Color.clear : Color.secondary, style: StrokeStyle(lineWidth: 2, dash: [4, 3])))
    Text(name).font(.caption).fixedSize()
  }
  private func line(_ done: Bool) -> some View {
    Capsule().fill(done ? Color.mint : Color.secondary.opacity(0.4)).frame(height: 3)
      .frame(maxWidth: .infinity).padding(.bottom, 20)
  }
  @ViewBuilder private func actions(_ place: Place) -> some View {
    switch place {
    case .unclaimed:
      let row = big ? AnyLayout(VStackLayout(spacing: 10)) : AnyLayout(HStackLayout(spacing: 10))
      row {
        Button {
          page = .detail(w.id)
        } label: {
          CardButton(title: "核对这一场", main: true)
        }
        Button {
          keep()
        } label: {
          CardButton(title: "只留本机", main: false)
        }.disabled(account.busy)
      }
    case .signedOut:
      Button {
        account.login()
      } label: {
        CardButton(title: "登录网站", main: true)
      }.disabled(account.busy)
    case .off:
      Button {
        page = .settings
      } label: {
        CardButton(title: "打开同步设置", main: false)
      }
    case .failed:
      if w.missingPars {
        Button {
          page = .detail(w.id)
        } label: {
          CardButton(title: "补齐标准杆", main: true)
        }
      } else {
        Button {
          account.sync()
        } label: {
          CardButton(title: "重试", main: true)
        }.disabled(account.busy)
      }
    case .conflict:
      Button {
        page = .compare(w.id)
      } label: {
        CardButton(title: "看差在哪", main: true)
      }
    case .saved:
      if let row = account.book.rows(of: w.id).first {
        Button {
          page = .site(row.id)
        } label: {
          CardButton(title: "看网站上的记录", main: false)
        }
      } else {
        SportsLink(page: SportsPage(rawValue: w.sport.path) ?? .workout) {
          CardButton(title: "打开网站", main: false)
        }
      }
    case .kept, .offline, .queued, .uploading, .deleted: EmptyView()
    }
  }
  private func keep() {
    // Take the newest copy: the watch may have answered since this card was drawn.
    guard var saved = link.history.first(where: { $0.id == w.id }), saved.keepLocal() else { return }
    link.update(saved)
  }
}

private struct CardButton: View {
  let title: String
  let main: Bool
  var body: some View {
    Text(title).font(.subheadline.bold()).frame(maxWidth: .infinity, minHeight: 44)
      .foregroundStyle(main ? Color.black : Color.primary)
      .background(main ? Color.mint : Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 13))
      .contentShape(Rectangle())
  }
}

// Every session that waits for the person, newest first.
struct Waiting: View {
  @EnvironmentObject var account: Account
  @EnvironmentObject var link: LinkManager
  var body: some View {
    let all = link.visible.filter { account.place($0).needsPerson }
    List {
      if all.isEmpty { Text("没有要处理的场次") }
      ForEach(all) { w in
        VStack(alignment: .leading, spacing: 6) {
          Row(w: w)
          Text(account.place(w).note(for: w)).font(.footnote).foregroundStyle(.secondary)
        }
      }
    }.scrollContentBackground(.hidden).background(SportsBackground()).navigationTitle("待处理")
  }
}

// Both versions one above the other. Nothing is changed from here.
struct SiteCompare: View {
  let id: UUID
  @EnvironmentObject var account: Account
  @EnvironmentObject var link: LinkManager
  var body: some View {
    let rows = account.book.rows(of: id)
    let w = link.visible.first { $0.id == id }
    List {
      Section("手机上的这一场") {
        if let w {
          Text(w.headline)
          LabeledContent("时长", value: number(w.active / 60) + " 分钟")
        } else {
          Text("手机上已没有这一场")
        }
      }
      if rows.isEmpty {
        Section("网站上") {
          Text("没找到对应的网站记录。它可能已被删除，或还没更新到手机。")
          Button("更新网站记录") { account.sync(refresh: true) }.disabled(account.busy || !account.enabled)
        }
      }
      ForEach(rows) { row in
        Section("网站上 · " + row.title + " · " + row.date) {
          if let minutes = row.minutes { LabeledContent("时长", value: number(minutes) + " 分钟") }
          if !row.note.isEmpty { Text(row.note) }
          ForEach(row.displayDetails.indices, id: \.self) { Text(row.displayDetails[$0]) }
          if row.sessions.count > 1 {
            Text("网站这条合计了 \(row.sessions.count) 场。").font(.footnote).foregroundStyle(.secondary)
          }
        }
      }
      Section {
        if let w {
          NavigationLink("修改手机上的这一场") { Detail(id: id) }
          SportsLink(page: SportsPage(rawValue: w.sport.path) ?? .workout) { Text("去网站修改") }
        }
      } footer: {
        Text("网站那份不会被覆盖。以哪份为准由你决定。")
      }
    }.scrollContentBackground(.hidden).background(SportsBackground()).navigationTitle("看差在哪")
      .sportsDestination()
  }
}
