import Foundation

enum SportsPage: String, CaseIterable, Identifiable {
  case workout, climb, golf, swing, ski
  case coach = "workout/coach"
  case plan = "workout/coach/plan"
  case progress = "workout/progress"

  var id: String { rawValue }
  var title: String {
    switch self {
    case .workout: "健身记录"
    case .climb: "磕线"
    case .golf: "球场日记"
    case .swing: "挥杆分析"
    case .ski: "滑雪"
    case .coach: "运动教练"
    case .plan: "训练计划"
    case .progress: "进步趋势"
    }
  }
  static let site = URL(string: "https://bubuqishi.com")!
  static func sessionCookie(ticket: String) -> HTTPCookie? {
    let value = "__Host-bubu-sports=\(ticket); Path=/; Secure; HttpOnly; SameSite=Lax"
    guard
      let cookie = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": value], for: site)
        .first,
      cookie.isHTTPOnly, cookie.isSecure, cookie.value == ticket, !ticket.isEmpty,
      cookie.domain == site.host, cookie.path == "/"
    else { return nil }
    return cookie
  }
  var url: URL { Self.site.appendingPathComponent("apps/" + rawValue) }

  static func destination(_ url: URL) -> SportsPage? {
    guard route(url) == .page else { return nil }
    return allCases.filter { page in
      url.path == page.url.path || url.path.hasPrefix(page.url.path + "/")
    }.max { $0.rawValue.count < $1.rawValue.count }
  }

  enum Route { case page, home, login, films, external, blocked }
  static func route(_ url: URL) -> Route {
    guard url.scheme == "https", url.user == nil, url.password == nil,
      url.port == nil || url.port == 443, let host = url.host?.lowercased()
    else { return .blocked }
    guard host == site.host else { return .external }
    let path = url.path(percentEncoded: true)
    if path == "/" || path == "" { return .home }
    if path == "/watch/films" { return .films }
    if path == "/login" || path == "/access-denied" { return .login }
    guard !path.contains(".."), !path.contains("%"), !path.contains("\\") else { return .blocked }
    for page in [workout, climb, golf, swing, ski] {
      let base = page.url.path
      if path == base || path.hasPrefix(base + "/") { return .page }
    }
    return .blocked
  }
}
