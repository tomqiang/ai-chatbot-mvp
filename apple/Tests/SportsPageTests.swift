import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

final class SportsPageTests: XCTestCase {
  func testSportsDestinations() {
    XCTAssertEqual(SportsPage.allCases.count, 8)
    for page in SportsPage.allCases { XCTAssertEqual(SportsPage.route(page.url), .page) }
    XCTAssertEqual(SportsPage.route(SportsPage.site), .home)
    XCTAssertEqual(SportsPage.route(SportsPage.site.appendingPathComponent("watch/films")), .films)
    XCTAssertEqual(SportsPage.route(SportsPage.site.appendingPathComponent("login")), .login)
    XCTAssertEqual(SportsPage.route(URL(string: "https://maps.apple.com/?q=golf")!), .external)
    XCTAssertEqual(
      SportsPage.route(URL(string: "https://bubuqishi.com/apps/workout/history?day=1#entry")!),
      .page)
  }

  func testWebKitSessionCookie() throws {
    let cookie = try XCTUnwrap(SportsPage.sessionCookie(ticket: "test.example.token"))
    XCTAssertEqual(cookie.name, "__Host-bubu-sports")
    XCTAssertTrue(cookie.isSecure && cookie.isHTTPOnly && cookie.isSessionOnly)
    XCTAssertEqual(cookie.domain, "bubuqishi.com")
    XCTAssertEqual(cookie.path, "/")
    XCTAssertNil(SportsPage.sessionCookie(ticket: ""))
    XCTAssertNil(SportsPage.sessionCookie(ticket: "bad; Domain=other.test"))
  }

  func testNativeBarFollowsTheMostSpecificSportsRoute() {
    for page in SportsPage.allCases {
      XCTAssertEqual(SportsPage.destination(page.url), page)
    }
    XCTAssertEqual(
      SportsPage.destination(SportsPage.coach.url.appendingPathComponent("setup")), .coach)
    XCTAssertEqual(
      SportsPage.destination(SportsPage.workout.url.appendingPathComponent("settings")), .workout)
    XCTAssertNil(SportsPage.destination(URL(string: "https://other.test/apps/golf")!))
  }

  func testBrowserBoundary() {
    for address in [
      "http://bubuqishi.com/apps/golf", "javascript:alert(1)", "file:///private/tmp/",
      "https://bubuqishi.com@other.test/apps/golf", "https://bubuqishi.com:9000/apps/golf",
      "https://bubuqishi.com/apps/golfer", "https://bubuqishi.com/api/watch/token",
      "https://bubuqishi.com/apps/golf/%2e%2e/admin", "bubuqishi-sports://login",
    ] {
      XCTAssertEqual(SportsPage.route(URL(string: address)!), .blocked, address)
    }
  }
}
