import SwiftUI

extension Color {
  fileprivate init(rgb: Int) {
    self.init(
      red: Double(rgb >> 16) / 255, green: Double(rgb >> 8 & 255) / 255,
      blue: Double(rgb & 255) / 255)
  }
}

struct SportsBackground: View {
  var body: some View {
    ZStack {
      Color(rgb: 0x07080c)
      RadialGradient(
        colors: [Color(rgb: 0x6848dc).opacity(0.34), .clear],
        center: UnitPoint(x: 0.12, y: -0.06), startRadius: 0, endRadius: 380)
      RadialGradient(
        colors: [Color(rgb: 0x1c8270).opacity(0.26), .clear],
        center: UnitPoint(x: 0.96, y: -0.02), startRadius: 0, endRadius: 330)
    }.ignoresSafeArea()
  }
}

extension View {
  func panel() -> some View {
    padding(16).frame(maxWidth: .infinity, alignment: .leading)
      .background(.white.opacity(0.065), in: RoundedRectangle(cornerRadius: 20))
      .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(.white.opacity(0.1)))
  }
  fileprivate func roundControl() -> some View {
    frame(width: 44, height: 44).background(.white.opacity(0.09), in: Circle())
      .overlay(Circle().strokeBorder(.white.opacity(0.14)))
  }
}

private struct SportsIcon: View {
  let page: SportsPage
  var colors: [Int] {
    switch page {
    case .workout: [0xf97316, 0x14b8a6]
    case .climb: [0x2b3140, 0xf0568f, 0xff6a45]
    case .golf: [0x0e2a26, 0x4c8a3f, 0xffd440]
    case .swing: [0x143a31, 0x2fa98c, 0xffb27f]
    case .ski: [0x0c1a33, 0x3b82f6, 0xa5f3fc]
    case .coach: [0x402e70, 0x805ae7, 0xd5a8ff]
    case .plan: [0x263652, 0x467cb4, 0x74d0c5]
    case .progress: [0x15403e, 0x158d76, 0x99dc82]
    }
  }
  var body: some View {
    VStack(spacing: 8) {
      ZStack {
        RoundedRectangle(cornerRadius: 16)
          .fill(
            LinearGradient(
              stops: colors.enumerated().map { index, rgb in
                .init(
                  color: Color(rgb: rgb),
                  location: index == 0 ? 0 : index == colors.count - 1 ? 1 : 0.6)
              }, startPoint: .topLeading, endPoint: .bottomTrailing))
        RoundedRectangle(cornerRadius: 16).strokeBorder(.white.opacity(0.14))
        switch page {
        case .coach: Image(systemName: "sparkles")
        case .plan: Image(systemName: "calendar")
        case .progress: Image(systemName: "chart.xyaxis.line")
        default: Image("web-" + page.rawValue)
        }
      }.font(.system(size: 23, weight: .medium)).frame(width: 58, height: 58)
        .accessibilityHidden(true)
      Text(page.title).font(.footnote).lineLimit(1).minimumScaleFactor(0.75)
    }.frame(maxWidth: .infinity).contentShape(Rectangle())
  }
}

struct Today: View {
  @EnvironmentObject var account: Account
  @EnvironmentObject var link: LinkManager
  @ObservedObject private var display = TrainingDisplay.shared
  @Environment(\.dynamicTypeSize) private var textSize
  // Kept here and not in links, so that a page stays open when what led to it is settled.
  @State private var watch = false
  @State private var waiting = false
  @State private var settings = false
  private var pending: Int { link.visible.filter { account.place($0).needsPerson }.count }
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 24) {
        header
        if account.owner.isEmpty && !account.message.isEmpty {
          Text(account.message).font(.footnote).foregroundStyle(.secondary)
        }
        if display.signal != nil {
          VStack(alignment: .leading, spacing: 12) { TrainingSection() }.panel()
        }
        if let latest = link.visible.first { LatestCard(w: latest) }
        if !link.catalog.plans.isEmpty {
          SportsLink(page: .plan) {
            VStack(alignment: .leading, spacing: 8) {
              HStack {
                Label("今天的计划", systemImage: "calendar").font(.subheadline.bold()).foregroundStyle(
                  .mint)
                Spacer()
                Image(systemName: "chevron.right").font(.caption)
              }
              ForEach(link.catalog.plans.indices, id: \.self) { Text(link.catalog.plans[$0]) }
            }.panel()
          }.buttonStyle(.plain)
        }
        VStack(alignment: .leading, spacing: 14) {
          Text("运动").font(.subheadline.bold())
          LazyVGrid(
            columns: Array(
              repeating: GridItem(.flexible(), spacing: 4),
              count: textSize.isAccessibilitySize ? 2 : 4), spacing: 18
          ) {
            ForEach(SportsPage.allCases) { page in
              SportsLink(page: page) { SportsIcon(page: page) }.buttonStyle(.plain)
            }
          }
        }
        VStack(alignment: .leading, spacing: 14) {
          HealthToday().tint(.pink)
          Divider()
          NavigationLink {
            GolfFilms(workout: nil)
          } label: {
            HStack {
              Label("挥杆录像", systemImage: "video.fill").foregroundStyle(.mint)
              Spacer()
              Text("拍摄与回放").foregroundStyle(.secondary).font(.footnote)
              Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
            }.frame(minHeight: 32).contentShape(Rectangle())
          }.buttonStyle(.plain)
        }.panel()
        VStack(alignment: .leading, spacing: 12) {
          // The newest one has its own card above.
          let recent = TimelineEntry.combine(link.visible, account.book.visible)
            .filter { $0.id != link.visible.first.map { TimelineEntry.watch($0).id } }
          if !recent.isEmpty || link.visible.isEmpty { Text("最近运动").font(.subheadline.bold()) }
          if recent.isEmpty && link.visible.isEmpty {
            HStack(spacing: 12) {
              Image(systemName: "applewatch").font(.title2).foregroundStyle(.mint)
              Text(account.enabled ? "手表和网站的运动记录会显示在这里。" : "在手表上结束并保存运动后，就能在这里查看。")
                .font(.subheadline).foregroundStyle(.secondary).fixedSize(
                  horizontal: false, vertical: true)
            }.panel()
          }
          ForEach(recent.prefix(5)) { item in
            HistoryItem(item: item).buttonStyle(.plain).panel()
          }
        }
      }.frame(maxWidth: 620).padding(.horizontal, 20).padding(.vertical, 18)
    }
    .background(SportsBackground())
    .toolbar(.hidden, for: .navigationBar)
    .navigationDestination(isPresented: $watch) { WatchStatus() }
    .navigationDestination(isPresented: $waiting) { Waiting() }
    .navigationDestination(isPresented: $settings) { Settings() }
    .refreshable {
      account.sync(refresh: true)
      while account.busy && !Task.isCancelled { try? await Task.sleep(for: .milliseconds(150)) }
    }
  }

  private var header: some View {
    TimelineView(.everyMinute) { tick in
      Group {
        if textSize.isAccessibilitySize {
          tallHeader(tick.date)
        } else {
          // One row where every word fits on one line, otherwise the buttons go below the greeting.
          ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) {
              greeting(tick.date)
              Spacer()
              controls
            }
            tallHeader(tick.date)
          }
        }
      }.buttonStyle(.plain)
    }
  }
  private func tallHeader(_ now: Date) -> some View {
    VStack(alignment: .leading, spacing: 14) {
      greeting(now)
      HStack(spacing: 10) { controls }
    }.frame(maxWidth: .infinity, alignment: .leading)
  }
  private func greeting(_ now: Date) -> some View {
    let hour = Calendar.current.component(.hour, from: now)
    return VStack(alignment: .leading, spacing: 3) {
      Text(hour < 5 ? "夜深了" : hour < 11 ? "早上好" : hour < 13 ? "中午好" : hour < 18 ? "下午好" : "晚上好")
        .font(.title.bold())
      Text(
        now.formatted(
          .dateTime.month(.wide).day().weekday(.wide).locale(Locale(identifier: "zh_CN")))
      )
      .font(.subheadline).foregroundStyle(.secondary)
    }
  }
  @ViewBuilder private var controls: some View {
    Button {
      watch = true
    } label: {
      // The circle keeps its size, so the drawing in it stops growing before it sticks out.
      Image(systemName: "applewatch").dynamicTypeSize(...DynamicTypeSize.xxxLarge).roundControl()
        .overlay(alignment: .bottomTrailing) {
          Circle().fill(link.reachable ? .mint : .gray).frame(width: 9, height: 9).padding(3)
        }
    }.accessibilityLabel(link.reachable ? "手表在线" : "检查手表连接")
    // The switch lives in the settings. Nothing waiting does not mean everything was synced.
    Button {
      if account.owner.isEmpty { account.login() } else if pending > 0 { waiting = true } else { settings = true }
    } label: {
      if account.owner.isEmpty {
        pill("登录网站", .mint)
      } else if pending > 0 {
        pill("\(pending) 场待处理", .orange)
      } else {
        pill("设置", .mint)
      }
    }
    .disabled(account.owner.isEmpty && account.busy)
    .accessibilityIdentifier("home-status")
  }
  private func pill(_ text: String, _ tint: Color) -> some View {
    Text(text).font(.footnote.bold()).foregroundStyle(tint)
      .padding(.horizontal, 13).frame(minHeight: 44).background(tint.opacity(0.13), in: Capsule())
  }
}
