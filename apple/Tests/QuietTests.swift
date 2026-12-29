import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

final class QuietTests: XCTestCase {
  func testRemindsAfterThreeQuartersOfAnHour() {
    var q = Quiet(at: 0)
    let w = Workout(.ski, at: 0)
    XCTAssertTrue(q.active(100))
    XCTAssertFalse(q.active(130))
    XCTAssertTrue(q.active(200))
    XCTAssertEqual(q.alarms(w).map(\.time), [200 + 2700, 200 + 7200])
  }
  func testPausedAndFinished() {
    let q = Quiet(at: 0)
    var w = Workout(.climb, at: 0)
    w.transition(.paused, at: 600)
    XCTAssertEqual(q.alarms(w).map(\.time), [600 + 1800])
    w.transition(.reviewing, at: 700)
    XCTAssertEqual(q.alarms(w).count, 0)
  }
  func testOnlySkiingAndClimbing() {
    XCTAssertEqual(Quiet(at: 0).alarms(Workout(.golf, at: 0)).count, 0)
    XCTAssertEqual(Quiet(at: 0).alarms(Workout(.strength, at: 0)).count, 0)
  }
  func testOneWordPerDrive() {
    var q = Quiet(at: 0)
    XCTAssertEqual([false, true, true, false, true].map { q.driving($0) }, [false, true, false, false, true])
  }
}
