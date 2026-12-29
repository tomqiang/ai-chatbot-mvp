import SwiftUI
import WebKit

struct SportsLink<Content: View>: View {
  let page: SportsPage
  @ViewBuilder let label: () -> Content
  @State private var open = false
  @EnvironmentObject var account: Account

  var body: some View {
    Button {
      open = true
    } label: {
      label()
    }
    .fullScreenCover(
      isPresented: $open,
      onDismiss: {
        if !account.owner.isEmpty { account.sync(refresh: true) }
      }
    ) {
      SportsScreen(page: page)
    }
  }
}

private struct SportsScreen: View {
  let page: SportsPage
  @EnvironmentObject var account: Account
  @Environment(\.dismiss) var dismiss
  @State private var films = false
  @State private var expired = false
  @State private var failed = false
  @State private var loading = true
  @State private var attempt = 0

  var body: some View {
    ZStack {
      SportsBackground()
      if let ticket = account.credentials?.web, !expired, !failed {
        SportsBrowser(
          page: page, ticket: ticket, owner: account.owner,
          loading: $loading, failed: $failed, expired: $expired, films: $films, close: { dismiss() }
        )
        .id(attempt)
        if loading {
          ProgressView().allowsHitTesting(false).accessibilityLabel("正在打开" + page.title)
          closeButton
        }
      } else {
        VStack(spacing: 18) {
          Image(systemName: failed ? "wifi.exclamationmark" : "person.crop.circle")
            .font(.system(size: 46)).foregroundStyle(.mint)
          Text(page.title).font(.title.bold())
          Text(
            failed
              ? "暂时无法打开网站。你可以离线查看手机记录或拍摄挥杆视频。"
              : "使用\(account.owner.isEmpty ? "受邀" : "手机已连接的")账号授权运动页面。网页修改直接保存到网站，手表自动上传由你在设置中开启。"
          )
          .foregroundStyle(.secondary).multilineTextAlignment(.center)
          Button(failed ? "重新加载" : account.owner.isEmpty ? "登录并继续" : "重新授权") {
            if failed {
              failed = false
              loading = true
              attempt += 1
            } else {
              account.login()
            }
          }.buttonStyle(.borderedProminent).disabled(account.busy && !failed)
          if !failed && !account.message.isEmpty {
            Text(account.message).font(.footnote).foregroundStyle(.secondary)
          }
        }.padding(32)
        closeButton
      }
    }
    .sheet(isPresented: $films) {
      NavigationStack {
        GolfFilms(workout: nil).toolbar {
          ToolbarItem(placement: .confirmationAction) { Button("完成") { films = false } }
        }
      }
    }
    .onChange(of: account.credentials?.web) { _, new in
      if new != nil && expired {
        expired = false
        loading = true
      }
    }
  }

  private var closeButton: some View {
    VStack {
      HStack {
        Button {
          dismiss()
        } label: {
          Image(systemName: "xmark").frame(width: 44, height: 44).background(
            .thinMaterial, in: Circle())
        }.accessibilityLabel("返回运动首页")
        Spacer()
      }.padding(.horizontal)
      Spacer()
    }
  }
}

struct SportsBrowser: UIViewRepresentable {
  let page: SportsPage
  let ticket: String
  let owner: String
  @Binding var loading: Bool
  @Binding var failed: Bool
  @Binding var expired: Bool
  @Binding var films: Bool
  let close: () -> Void

  // Isolate web drafts and cookies by the same opaque account key used by the phone.
  private static func store(_ owner: String) -> WKWebsiteDataStore {
    let key = "sportsWeb." + owner
    let defaults = UserDefaults.standard
    if let raw = defaults.string(forKey: key), let id = UUID(uuidString: raw) {
      return WKWebsiteDataStore(forIdentifier: id)
    }
    let id = UUID()
    defaults.set(id.uuidString, forKey: key)
    return WKWebsiteDataStore(forIdentifier: id)
  }
  static func clearSession(owner: String) async {
    let store = store(owner)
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
    let web = WKWebView(frame: .zero, configuration: config)
    web.isOpaque = false
    web.backgroundColor = .clear
    web.allowsBackForwardNavigationGestures = true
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
      await web?.configuration.websiteDataStore.httpCookieStore.setCookie(cookie)
      guard !Task.isCancelled else { return }
      if first || web?.url == nil { web?.load(URLRequest(url: page.url)) }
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
      case .login: screen.expired = true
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
        if [401, 403].contains(http.statusCode) {
          screen.expired = true
        } else {
          screen.failed = true
        }
        return .cancel
      }
      return .allow
    }
    func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) { screen.loading = false }
    func webView(_ web: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
      if screen.expired || (error as? URLError)?.code == .cancelled { return }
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
