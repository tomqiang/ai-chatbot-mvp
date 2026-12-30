import AuthenticationServices
import CryptoKit
import Network
import SwiftUI

struct Credentials: Codable {
  var access: String, refresh: String, owner: String
  var web: String?
  static let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "com.bubuqishi.sports", kSecAttrAccount as String: "website",
  ]
  static func read() -> Self? {
    if Rehearsal.on { return Rehearsal.credentials }
    var q = query
    var result: CFTypeRef?
    q[kSecReturnData as String] = true
    guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess,
      let data = result as? Data
    else { return nil }
    return try? JSONDecoder().decode(Self.self, from: data)
  }
  func save() throws {
    let data = try JSONEncoder().encode(self)
    let attrs = [
      kSecValueData as String: data as Any,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    var status = SecItemUpdate(Self.query as CFDictionary, attrs as CFDictionary)
    if status == errSecItemNotFound {
      status = SecItemAdd(Self.query.merging(attrs) { _, b in b } as CFDictionary, nil)
    }
    guard status == errSecSuccess else { throw CocoaError(.fileWriteNoPermission) }
  }
}
enum NetworkIssue: Error { case expired, conflict, detailDeleted, retry }
@MainActor
final class Account: NSObject, ObservableObject, ASWebAuthenticationPresentationContextProviding {
  static let site = SportsPage.site
  let link = LinkManager.shared
  private var session: ASWebAuthenticationSession?
  private let network = NWPathMonitor()
  private let http = URLSession(configuration: .ephemeral)
  @Published private(set) var credentials = Credentials.read()
  @Published var message = ""
  @Published var busy = false
  @Published private(set) var online = !Rehearsal.offline
  @Published var enabled = false {
    didSet {
      if let owner = credentials?.owner {
        UserDefaults.standard.set(enabled, forKey: "sync." + owner)
      }
    }
  }
  var owner: String { credentials?.owner ?? "" }
  func place(_ w: Workout) -> Place {
    Place(w, signedIn: !owner.isEmpty, syncing: enabled, online: online)
  }
  var last: Date? { UserDefaults.standard.object(forKey: "last." + owner) as? Date }
  override init() {
    super.init()
    restore()
    link.onReceive = { [weak self] in self?.sync() }
    network.pathUpdateHandler = { [weak self] path in
      let up = path.status == .satisfied && !Rehearsal.offline
      Task { @MainActor in
        self?.online = up
        if up { self?.sync() }
      }
    }
    network.start(queue: DispatchQueue(label: "sports.network"))
  }
  private func restore() {
    historyNotice = ""
    book = SiteHistory(owner: owner)
    if !owner.isEmpty, let saved = try? link.store.read(SiteHistory.self, book.filename), saved.owner == owner {
      book = saved
    }
    var data = (try? link.store.read(Catalog.self, owner + ".cache")) ?? Catalog()
    data.owner = owner
    link.use(data)
    enabled = !owner.isEmpty && UserDefaults.standard.bool(forKey: "sync." + owner)
  }
  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first
      ?? UIWindow()
  }
  @Published var signInIssue: String?
  private var webLoginRequired = false
  private var lastRepair: Date?

  func openSports(_ show: @escaping () -> Void) {
    if credentials?.web != nil && !webLoginRequired {
      show()
    } else {
      login(then: show)
    }
  }

  func login(then show: (() -> Void)? = nil) {
    guard session == nil, !Rehearsal.on else { return }
    guard !busy else {
      signInIssue = "正在同步，请稍后再试。"
      return
    }
    let expected = owner
    message = ""
    signInIssue = nil
    var bytes = [UInt8](repeating: 0, count: 32)
    guard SecRandomCopyBytes(kSecRandomDefault, 32, &bytes) == errSecSuccess else {
      message = "无法安全登录"
      return
    }
    let verifier = bytes.map { String(format: "%02x", $0) }.joined()
    let challenge = SHA256.hash(data: Data(verifier.utf8)).map { String(format: "%02x", $0) }
      .joined()
    let state = UUID().uuidString
    let url = URL(
      string: "/watch/connect?scope=sports&state=" + state + "&challenge=" + challenge, relativeTo: Self.site)!
      .absoluteURL
    let auth = ASWebAuthenticationSession(url: url, callbackURLScheme: "bubuqishi-sports") {
      [weak self] url, _ in
      Task { @MainActor in
        guard let self else { return }
        var connected = false
        defer {
          self.session = nil
          if connected {
            self.webLoginRequired = false
            self.lastRepair = nil
            show?()
            self.sync(refresh: true)
          } else if show != nil && self.message != "未完成登录" {
            self.signInIssue = self.message
          }
        }
        guard let url, url.host == "login",
          let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
          items.first(where: { $0.name == "state" })?.value == state,
          let code = items.first(where: { $0.name == "code" })?.value
        else {
          self.message = "未完成登录"
          return
        }
        do {
          guard !self.busy, self.owner == expected else {
            self.message = "账号正在更新，请稍后重试"
            return
          }
          self.busy = true
          defer { self.busy = false }
          let old = self.credentials
          let c = try await self.token(["code": code, "verifier": verifier])
          guard c.web != nil else {
            try? await self.revoke(c)
            self.message = "网站暂时没有返回运动页面授权，请稍后再试。"
            return
          }
          guard expected.isEmpty || expected == c.owner else {
            try? await self.revoke(c)
            self.message = "请选择手机已连接的账号，或在设置里先退出。"
            return
          }
          do { try c.save() } catch {
            try? await self.revoke(c)
            throw error
          }
          self.credentials = c
          self.restore()
          if let old { try? await self.revoke(old) }
        } catch {
          self.message = "登录失败，请检查网络后重试。"
          return
        }
        connected = true
      }
    }
    session = auth
    auth.presentationContextProvider = self
    auth.prefersEphemeralWebBrowserSession = true
    if !auth.start() {
      session = nil
      message = "无法打开系统登录页"
      signInIssue = message
    }
  }
  private func revoke(_ c: Credentials) async throws {
    let body = try JSONSerialization.data(withJSONObject: ["refresh": c.refresh, "revoke": true])
    _ = try await request("token", body: body)
  }
  func logout() async {
    guard let c = credentials, !busy, session == nil else { return }
    busy = true
    defer { busy = false }
    do {
      try await revoke(c)
      message = "已退出登录"
    } catch { message = "已在本机退出，网站未确认撤销，请留意令牌有效期" }
    let status = SecItemDelete(Credentials.query as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else {
      message = "钥匙串清除失败，请重试"
      return
    }
    await SportsBrowser.clearSession(owner: c.owner)
    webLoginRequired = false
    lastRepair = nil
    credentials = nil
    restore()
  }
  private func request(_ path: String, body: Data? = nil, bearer: String? = nil) async throws
    -> Data
  {
    // UI tests never reach a real site. It looks like a site that does not answer.
    if Rehearsal.on { throw NetworkIssue.retry }
    var req = URLRequest(
      url: Self.site.appendingPathComponent("api/watch/" + path), timeoutInterval: 18)
    req.httpMethod = body == nil ? "GET" : "POST"
    req.httpBody = body
    if body != nil { req.setValue("application/json", forHTTPHeaderField: "Content-Type") }
    if let bearer { req.setValue("Bearer " + bearer, forHTTPHeaderField: "Authorization") }
    let (data, response) = try await http.data(for: req)
    switch (response as? HTTPURLResponse)?.statusCode {
    case 200: return data
    case 401: throw NetworkIssue.expired
    case 409 where UploadRefusal.detailDeleted(data): throw NetworkIssue.detailDeleted
    case 409, 422, 413: throw NetworkIssue.conflict
    default: throw NetworkIssue.retry
    }
  }
  private func token(_ body: [String: String]) async throws -> Credentials {
    try await JSONDecoder().decode(
      Credentials.self, from: request("token", body: JSONEncoder().encode(body)))
  }
  private func renew(_ c: Credentials) async throws -> Credentials {
    let fresh = try await token(["refresh": c.refresh])
    guard fresh.owner == c.owner, credentials?.refresh == c.refresh else { throw NetworkIssue.expired }
    try fresh.save()
    credentials = fresh
    return fresh
  }

  // A redirect may be a lost WebKit cookie, not a revoked grant. Resolve it
  // once per account before asking the user to go through browser consent.
  func recoverWebSession(rejected: String) async throws {
    while busy {
      try await Task.sleep(for: .milliseconds(150))
    }
    try Task.checkCancellation()
    guard let c = credentials, c.web != nil, !webLoginRequired else { throw NetworkIssue.expired }
    guard c.web == rejected else { return }
    guard session == nil, lastRepair.map({ Date().timeIntervalSince($0) > 60 }) ?? true else {
      throw NetworkIssue.retry
    }
    busy = true
    defer {
      busy = false
      if pendingSync {
        let refresh = pendingRefresh
        pendingSync = false
        pendingRefresh = false
        sync(refresh: refresh)
      }
    }
    // Don't interrupt a single-use refresh token exchange when the screen closes.
    let rotation = Task { try await self.renew(c) }
    do {
      let fresh = try await rotation.value
      lastRepair = Date()
      guard fresh.web != nil else { throw NetworkIssue.expired }
    } catch NetworkIssue.expired {
      webLoginRequired = true
      throw NetworkIssue.expired
    }
  }

  private func authorized(_ path: String, _ body: Data? = nil) async throws -> Data {
    guard let c = credentials else { throw NetworkIssue.expired }
    do { return try await request(path, body: body, bearer: c.access) } catch NetworkIssue.expired {
      let fresh = try await renew(c)
      return try await request(path, body: body, bearer: fresh.access)
    }
  }
  func confirmGuest(_ guest: Workout, for confirmedAccount: String) {
    guard !busy, enabled, !confirmedAccount.isEmpty, owner == confirmedAccount,
      link.catalog.owner == owner,
      var saved = link.visible.first(where: { $0.id == guest.id }),
      saved.revision == guest.revision, saved.linkGuest(to: confirmedAccount)
    else {
      message = "记录或账号已变化，请重新核对"
      return
    }
    guard link.update(saved) else { return }
    link.acknowledge(saved)
    sync()
  }
  @Published private(set) var book = SiteHistory(owner: "")
  @Published var historyNotice = ""

  private func keep(_ value: SiteHistory) throws {
    guard value.owner == owner, !owner.isEmpty else { throw NetworkIssue.expired }
    try link.store.write(value, value.filename)
    book = value
  }
  func saveDraft(_ row: SiteRow) -> Bool {
    guard !busy, enabled else { return false }
    do {
      var copy = book
      try copy.edit(row)
      try keep(copy)
      sync()
      return true
    } catch { return false }
  }
  func dropDraft(_ id: String) {
    guard !busy else { return }
    var copy = book
    copy.drafts[id] = nil
    copy.conflicts.remove(id)
    do { try keep(copy) } catch { historyNotice = "本机修改尚未清除" }
  }
  static let deletedNote = "这场的明细已在网站删除，不会重新上传。原件仍在手机"
  // Sessions synced earlier are never sent again, so their deletion shows only when asked about.
  private func checkDeleted() async throws {
    let expected = owner
    for batch in DetailCheck.batches(link.visible, owner: expected) {
      guard enabled, owner == expected else { return }
      let data = try await authorized("history", JSONEncoder().encode(batch))
      let answer = try JSONDecoder().decode(DetailCheck.Answer.self, from: data)
      guard answer.owner == expected, enabled, owner == expected else { return }
      for id in answer.deleted {
        guard var w = link.history.first(where: { $0.id == id }), w.owner == expected else { continue }
        w.siteDeleted = true
        if link.update(w) { link.acknowledge(w) }
      }
    }
  }
  // One question when nothing changed, however long the history is.
  private func changes(_ expected: String) async throws -> [SiteRow]? {
    var rows = book.rows
    // More than enough rounds for a full first download, so a wrong answer cannot loop forever.
    for _ in 0..<200 {
      guard enabled, owner == expected else { return nil }
      let data = try await authorized("history", SiteChanges.ask(rows, owner: expected))
      let answer = try JSONDecoder().decode(SiteChanges.self, from: data)
      guard answer.owner == expected else { throw NetworkIssue.conflict }
      rows = answer.applied(to: rows)
      if !answer.more { return rows }
    }
    throw NetworkIssue.conflict
  }
  private func everyPage(_ expected: String) async throws -> [SiteRow]? {
    var rows = [SiteRow](), offset = 0
    var snapshot: String?
    repeat {
      guard enabled, owner == expected else { return nil }
      var query: [String: Any] = ["owner": expected, "offset": offset]
      query["snapshot"] = snapshot
      let data = try await authorized("history", JSONSerialization.data(withJSONObject: query))
      let page = try JSONDecoder().decode(SitePage.self, from: data)
      guard page.owner == expected, snapshot == nil || page.snapshot == snapshot else { throw NetworkIssue.conflict }
      rows += page.rows
      snapshot = page.snapshot
      guard let next = page.next else { break }
      guard next > offset else { throw NetworkIssue.conflict }
      offset = next
    } while true
    return rows
  }
  private func exchangeHistory() async throws {
    let expected = owner
    guard enabled, !expected.isEmpty, book.owner == expected else { return }
    struct Saved: Decodable { let owner: String; let row: SiteRow }
    for row in book.drafts.values where !book.conflicts.contains(row.id) {
      guard enabled, owner == expected else { return }
      do {
        let data = try await authorized("history", row.editPayload(for: expected))
        let saved = try JSONDecoder().decode(Saved.self, from: data)
        guard saved.owner == expected, saved.row.id == row.id, enabled else { return }
        var copy = book
        copy.drafts[row.id] = nil
        if let index = copy.rows.firstIndex(where: { $0.id == row.id }) { copy.rows[index] = saved.row }
        try keep(copy)
      } catch NetworkIssue.conflict {
        var copy = book
        copy.conflicts.insert(row.id)
        try keep(copy)
      }
    }
    guard let rows = try await book.rows.count > SiteChanges.most ? everyPage(expected) : changes(expected)
    else { return }
    guard enabled, owner == expected else { return }
    var copy = book
    try copy.merge(rows, owner: expected)
    try keep(copy)
    historyNotice = book.conflicts.isEmpty ? "" : "有 \(book.conflicts.count) 条修改需要核对。"
  }

  private var pendingRefresh = false
  private var pendingSync = false
  func sync(refresh: Bool = false) {
    guard credentials != nil, session == nil else { return }
    if busy {
      pendingSync = true
      pendingRefresh = pendingRefresh || refresh
      return
    }
    busy = true
    Task {
      defer {
        busy = false
        if pendingSync {
          pendingSync = false
          let again = pendingRefresh
          pendingRefresh = false
          sync(refresh: again)
        }
      }
      if refresh {
        do {
          let c = try await JSONDecoder().decode(Catalog.self, from: authorized("bootstrap"))
          guard c.owner == owner else { throw NetworkIssue.expired }
          try link.store.write(c, owner + ".cache")
          link.use(c)
          message = "手机资料已更新，手表连接后自动接收"
        } catch { message = "无法刷新配置，请检查网络或重新登录" }
      }
      guard enabled else { return }
      let mine = link.visible.filter { !$0.owner.isEmpty && $0.owner == owner }
      for var w in mine
      where w.siteDeleted != true && [.received, .failed, .uploading].contains(w.delivery) {
        guard enabled, w.owner == owner else { break }
        w.delivery = .uploading
        link.update(w)
        do {
          let data = try JSONEncoder().encode(Upload(w, owner: owner))
          let response = try await authorized("sessions", data)
          let ack = try JSONDecoder().decode(UploadReceipt.self, from: response)
          guard ack.matches(w) else { throw NetworkIssue.conflict }
          w.delivery = .synced
          if ack.detailDeleted {
            w.siteDeleted = true
            message = Self.deletedNote
          } else {
            UserDefaults.standard.set(Date(), forKey: "last." + owner)
            message = "已收到网站回执"
          }
        } catch NetworkIssue.detailDeleted {
          // Settled: the correction stays on this phone and is not sent again.
          w.delivery = .conflict
          w.siteDeleted = true
          message = Self.deletedNote
        } catch NetworkIssue.conflict {
          w.delivery = .conflict
          message = "网站已有修改或数据不完整，请核对记录"
        } catch NetworkIssue.expired {
          w.delivery = .failed
          message = "登录已过期，请重新登录"
        } catch {
          w.delivery = .failed
          message = w.missingPars
            ? "请在记录里补齐每洞标准杆" : "记录已保留，联网后会自动重试"
        }
        guard let saved = link.history.first(where: { $0.id == w.id }), saved.revision == w.revision
        else { continue }
        if link.update(w) { link.acknowledge(w) }
      }
      // A failure here changes nothing that is shown. The next refresh asks again.
      try? await checkDeleted()
      do { try await exchangeHistory() }
      catch NetworkIssue.expired { historyNotice = "登录已过期，请重新登录。" }
      catch { historyNotice = "网站记录暂未更新，已保留本机数据。下拉可重试。" }
    }
  }
}
