import SwiftUI
import WebKit

@MainActor private final class SportsRouter: ObservableObject {
  @Published var page: SportsPage?
}

// Each tab retains its own navigation stack and scroll position. The system
// owns the interactive pop gesture, including cancellation halfway through.
struct SportsStack<Content: View>: View {
  @ViewBuilder let content: () -> Content
  var body: some View {
    NavigationStack { content().sportsDestination() }
  }
}

extension View {
  // Present from the screen containing the links, outside its lazy rows.
  // A destination owned by the tab root would replace the current detail.
  func sportsDestination() -> some View { modifier(SportsDestination()) }
}

private struct SportsDestination: ViewModifier {
  @StateObject private var router = SportsRouter()
  @EnvironmentObject var account: Account

  func body(content: Content) -> some View {
    content
      .environmentObject(router)
      .navigationDestination(item: $router.page) { page in
        SportsScreen(page: page)
      }
      .onChange(of: router.page) { previous, next in
        if previous != nil && next == nil && !account.owner.isEmpty {
          account.sync(refresh: true)
        }
      }
  }
}

struct SportsLink<Content: View>: View {
  @EnvironmentObject private var router: SportsRouter
  let page: SportsPage
  @ViewBuilder let label: () -> Content
  @EnvironmentObject var account: Account
  var body: some View {
    Button {
      account.openSports { router.page = page }
    } label: {
      label()
    }
  }
}

@MainActor final class PageControls: ObservableObject {
  weak var web: WKWebView?
  @Published var current: SportsPage?
  @Published var hasHistory = false

  func visit(_ url: URL) {
    guard SportsPage.route(url) == .page else { return }
    web?.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
  }
}

private struct SportsScreen: View {
  @StateObject private var controls = PageControls()
  private var current: SportsPage { controls.current ?? page }
  let page: SportsPage
  @EnvironmentObject var account: Account
  @Environment(\.dismiss) var dismiss
  @State private var films = false
  @State private var rejected: String?
  // A rehearsal never opens a website, it starts on the page for no connection.
  @State private var failed = Rehearsal.on
  @State private var loading = true
  @State private var attempt = 0

  var body: some View {
    ZStack {
      SportsBackground()
      if failed {
        VStack(spacing: 18) {
          Image(systemName: "wifi.exclamationmark").font(.system(size: 46)).foregroundStyle(.mint)
          Text(page.title).font(.title.bold())
          Text("暂时无法打开网页。手机记录和挥杆录像仍可离线使用。")
            .foregroundStyle(.secondary).multilineTextAlignment(.center)
          Button("重新加载") {
            failed = false
            loading = true
            attempt += 1
          }.buttonStyle(.borderedProminent)
        }.padding(32)
      } else if let ticket = account.credentials?.web, rejected == nil {
        SportsBrowser(
          controls: controls, page: page, ticket: ticket, owner: account.owner,
          loading: $loading, failed: $failed, rejected: $rejected, films: $films,
          close: { dismiss() }
        ).id(attempt)
      }
      if loading && !failed {
        ProgressView().allowsHitTesting(false).accessibilityLabel("正在打开" + page.title)
      }
    }
    .navigationTitle(current.title)
    .navigationBarTitleDisplayMode(.inline)
    .toolbar(.visible, for: .navigationBar)
    .toolbar(.hidden, for: .tabBar)
    .toolbar {
      ToolbarItemGroup(placement: .topBarTrailing) {
        if current == .golf || current == .swing {
          Button {
            films = true
          } label: {
            Label("挥杆录像与回放", systemImage: "video")
          }
        }
        Menu {
          if controls.hasHistory {
            Button {
              controls.web?.goBack()
            } label: {
              Label("返回上个网页", systemImage: "chevron.backward")
            }
          }
          if current == .coach || current == .plan {
            Button("教练设置") { controls.visit(SportsPage.coach.url.appendingPathComponent("setup")) }
            ForEach([SportsPage.workout, .golf, .swing, .ski]) { item in
              Button(item.title) { controls.visit(item.url) }
            }
          } else {
            if current == .workout || current == .progress {
              Button("健身设置") {
                controls.visit(SportsPage.workout.url.appendingPathComponent("settings"))
              }
            }
            Button("运动教练") { controls.visit(SportsPage.coach.url) }
          }
          Divider()
          Button {
            controls.web?.reload()
          } label: {
            Label("刷新", systemImage: "arrow.clockwise")
          }
        } label: {
          Label("更多", systemImage: "ellipsis")
        }
        .disabled(failed || rejected != nil)
      }
    }
    .task(id: rejected) {
      guard let ticket = rejected else { return }
      loading = true
      do {
        try await account.recoverWebSession(rejected: ticket)
        guard !Task.isCancelled else { return }
        attempt += 1
      } catch NetworkIssue.expired {
        guard !Task.isCancelled else { return }
        dismiss()
        account.signInIssue = "网站登录已过期。下次打开任一运动页面时登录一次即可。"
        return
      } catch {
        if Task.isCancelled { return }
        failed = true
      }
      rejected = nil
    }
    .sheet(isPresented: $films) {
      NavigationStack {
        GolfFilms(workout: nil).toolbar {
          ToolbarItem(placement: .confirmationAction) { Button("完成") { films = false } }
        }
      }
    }
  }

}

struct SportsBrowser: UIViewRepresentable {
  let controls: PageControls
  let page: SportsPage
  let ticket: String
  let owner: String
  @Binding var loading: Bool
  @Binding var failed: Bool
  @Binding var rejected: String?
  @Binding var films: Bool
  let close: () -> Void

  // Isolate web drafts and cookies by the same opaque account key used by the phone.
  private static var current: (owner: String, store: WKWebsiteDataStore)?
  private static func store(_ owner: String) -> WKWebsiteDataStore {
    if let current, current.owner == owner { return current.store }
    let key = "sportsWeb." + owner
    let defaults = UserDefaults.standard
    let id = defaults.string(forKey: key).flatMap(UUID.init(uuidString:)) ?? UUID()
    defaults.set(id.uuidString, forKey: key)
    let store = WKWebsiteDataStore(forIdentifier: id)
    current = (owner, store)
    return store
  }
  static func clearSession(owner: String) async {
    let store = store(owner)
    current = nil
    await store.removeData(
      ofTypes: [
        WKWebsiteDataTypeCookies, WKWebsiteDataTypeDiskCache,
        WKWebsiteDataTypeMemoryCache,
      ], modifiedSince: .distantPast)
  }
  func makeCoordinator() -> Coordinator { Coordinator(self) }
  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = Self.store(owner)
    config.allowsInlineMediaPlayback = true
    config.applicationNameForUserAgent = "BubuSportsNative/2"
    let web = WKWebView(frame: .zero, configuration: config)
    web.isOpaque = false
    web.backgroundColor = .clear
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.scrollView.keyboardDismissMode = .interactive
    web.scrollView.scrollsToTop = true
    controls.web = web
    context.coordinator.observe(web)
    web.navigationDelegate = context.coordinator
    return web
  }
  func updateUIView(_ web: WKWebView, context: Context) {
    let coordinator = context.coordinator
    guard coordinator.installed != ticket else { return }
    let first = coordinator.installed == nil
    coordinator.installed = ticket
    coordinator.install?.cancel()
    coordinator.install = Task { @MainActor [weak web] in
      guard let cookie = SportsPage.sessionCookie(ticket: ticket) else {
        failed = true
        return
      }
      guard let jar = web?.configuration.websiteDataStore.httpCookieStore else { return }
      let saved = await jar.allCookies()
      if !saved.contains(where: {
        $0.name == cookie.name && $0.domain == cookie.domain && $0.value == ticket && $0.isHTTPOnly
          && $0.isSecure
      }) {
        await jar.setCookie(cookie)
      }
      guard !Task.isCancelled else { return }
      if first || web?.url == nil {
        web?.load(URLRequest(url: page.url, cachePolicy: .reloadIgnoringLocalCacheData))
      }
    }
  }
  static func dismantleUIView(_ web: WKWebView, coordinator: Coordinator) {
    coordinator.install?.cancel()
    web.navigationDelegate = nil
    web.stopLoading()
  }

  @MainActor final class Coordinator: NSObject, WKNavigationDelegate {
    let screen: SportsBrowser
    var installed: String?
    var install: Task<Void, Never>?
    init(_ screen: SportsBrowser) { self.screen = screen }

    private var observations: [NSKeyValueObservation] = []
    func observe(_ web: WKWebView) {
      observations = [
        web.observe(\.url, options: [.new]) { [weak self] _, change in
          guard let url = change.newValue ?? nil, let value = SportsPage.destination(url) else {
            return
          }
          Task { @MainActor in self?.screen.controls.current = value }
        },
        web.observe(\.canGoBack, options: [.new]) { [weak self] _, change in
          let hasHistory = change.newValue ?? false
          Task { @MainActor in self?.screen.controls.hasHistory = hasHistory }
        },
      ]
    }

    func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction) async
      -> WKNavigationActionPolicy
    {
      guard let url = action.request.url else { return .cancel }
      if action.targetFrame?.isMainFrame == false { return .allow }
      switch SportsPage.route(url) {
      case .page:
        if action.targetFrame == nil {
          web.load(action.request)
          return .cancel
        }
        return .allow
      case .films:
        if action.sourceFrame.isMainFrame && action.navigationType == .linkActivated {
          screen.films = true
        }
      case .home: screen.close()
      case .login: screen.rejected = installed
      case .external:
        if action.navigationType == .linkActivated {
          _ = await UIApplication.shared.open(url)
        } else if web.url == nil {
          screen.failed = true
        }
      case .blocked:
        if web.url == nil { screen.failed = true }
      }
      return .cancel
    }
    func webView(_ web: WKWebView, decidePolicyFor response: WKNavigationResponse) async
      -> WKNavigationResponsePolicy
    {
      if response.isForMainFrame, let http = response.response as? HTTPURLResponse,
        http.statusCode >= 400
      {
        if http.statusCode == 401 {
          screen.rejected = installed
        } else {
          screen.failed = true
        }
        return .cancel
      }
      return .allow
    }
    func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) { screen.loading = false }
    func webView(_ web: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
      if screen.rejected != nil || (error as? URLError)?.code == .cancelled { return }
      screen.failed = true
    }
    func webView(
      _ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
      withError error: Error
    ) {
      webView(web, didFail: navigation, withError: error)
    }
    func webViewWebContentProcessDidTerminate(_ web: WKWebView) { screen.failed = true }
  }
}
