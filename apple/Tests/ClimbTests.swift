import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

final class ClimbTests: XCTestCase {
  // Wrist heights once a second. `moving` says whether the arm moves enough to count as effort.
  func play(_ d: inout ClimbDetector, _ heights: [Double], from t: Double, moving: Bool, seed: Int)
    -> Double
  {
    var now = t
    for (i, h) in heights.enumerated() {
      now += 1
      if moving { d.motion(now, 0.3) }
      d.take(now, h + Double((i * 7 + seed * 3) % 11 - 5) / 50)
    }
    return now
  }
  func ramp(_ a: Double, _ b: Double, _ n: Int) -> [Double] {
    (1...n).map { a + (b - a) * Double($0) / Double(n) }
  }
  func testHeightAfterRaisingWristToTap() throws {
    for seed in 0..<11 {
      var d = ClimbDetector()
      // Arm hanging, then lifted to the chest to press the button.
      var t = play(&d, [0, 0, 0, 0.65, 0.65, 0.65], from: 0, moving: false, seed: seed)
      d.begin(t)
      t = play(&d, ramp(0.65, 4.2, 20) + [4.2, 4.2], from: t, moving: true, seed: seed)
      t = play(&d, [0.3, 0, 0, 0.65, 0.65], from: t, moving: true, seed: seed)
      XCTAssertEqual(try XCTUnwrap(d.height), 3.55, accuracy: 0.3)
      XCTAssertTrue(d.hint.contains("请确认"))
    }
  }
  func testLateTapKeepsHeightAndQuickRetryHasBaseline() {
    var d = ClimbDetector()
    var t = play(&d, [0, 0, 0, 0], from: 0, moving: false, seed: 1)
    d.begin(t)
    t = play(&d, ramp(0, 3, 15) + [3, 3, 0.2], from: t, moving: true, seed: 1)
    t = play(&d, Array(repeating: 0, count: 260), from: t, moving: false, seed: 1)
    XCTAssertEqual(d.height ?? 0, 3, accuracy: 0.3)
    d.finish()
    XCTAssertNil(d.height)
    d.begin(t + 0.5)
    t = play(&d, ramp(0, 2.5, 12) + [2.5, 2.5], from: t, moving: true, seed: 2)
    XCTAssertEqual(d.height ?? 0, 2.5, accuracy: 0.3)
  }
  func testTraverseStillArmAndGapGiveNoHeight() {
    var d = ClimbDetector()
    var t = play(&d, [0, 0, 0, 0], from: 0, moving: false, seed: 3)
    d.begin(t)
    t = play(&d, ramp(0, 0.6, 20) + ramp(0.6, 0.3, 10), from: t, moving: true, seed: 3)
    XCTAssertNil(d.height)
    d.finish()
    t = play(&d, [0, 0, 0, 0], from: t, moving: false, seed: 4)
    d.begin(t)
    t = play(&d, ramp(0, 1.5, 6), from: t, moving: true, seed: 4)
    t = play(&d, ramp(1.5, 3, 6), from: t + 20, moving: true, seed: 4)
    XCTAssertNil(d.height)
  }
  func testDoubleTapsNeverRecordOrSkipAnAttempt() {
    var w = Workout(.climb, at: 0)
    w.options.rest = 120
    XCTAssertTrue(w.startAttempt(at: 10))
    XCTAssertFalse(w.finishAttempt(.send, at: 10.4, height: nil, hold: nil, reason: nil))
    XCTAssertEqual(w.attemptStart, 10)
    XCTAssertTrue(w.finishAttempt(.fall, at: 40, height: 2.4, hold: "a", reason: "foot"))
    XCTAssertFalse(w.startAttempt(at: 40.4))
    XCTAssertEqual(w.attempts.count, 1)
    XCTAssertEqual(w.attempts[0].hold, "a")
    XCTAssertEqual(w.restUntil, 160)
    XCTAssertTrue(w.startAttempt(at: 60))
    XCTAssertNil(w.restUntil)
    XCTAssertTrue(w.finishAttempt(nil, at: 60.2, height: nil, hold: nil, reason: nil))
    XCTAssertEqual(w.attempts.count, 1)
    w.startAttempt(at: 70)
    w.finishAttempt(.send, at: 90, height: 3, hold: "a", reason: "foot")
    XCTAssertNil(w.attempts[1].hold)
    w.transition(.paused, at: 95)
    XCTAssertFalse(w.startAttempt(at: 99))
  }
  func testAttemptSurvivesRestart() throws {
    let disk = Store(
      root: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
    addTeardownBlock { try? FileManager.default.removeItem(at: disk.root) }
    var w = Workout(.climb, at: 0)
    w.startAttempt(at: 10)
    w.tick(20)
    try disk.save(w)
    var back = try XCTUnwrap(disk.recover())
    XCTAssertEqual(back.attemptStart, 10)
    back.transition(.recording, at: 300)
    XCTAssertTrue(back.finishAttempt(.down, at: 310, height: nil, hold: nil, reason: nil))
    XCTAssertEqual(back.attempts.count, 1)
  }
  func testTypedRouteNameFitsTheSite() throws {
    var w = Workout(.climb, owner: "a", at: 0)
    w.options.project.name = String(repeating: "很长", count: 23) + "🧗🏻‍♂️🧗🏻‍♂️"
    w.startAttempt(at: 1)
    w.finishAttempt(.send, at: 9, height: nil, hold: nil, reason: nil)
    w.transition(.reviewing, at: 10)
    w.transition(.completed, at: 11)
    let route = try XCTUnwrap(Upload(w, owner: "a").attempts?.first?.route)
    XCTAssertLessThan(route.name.utf16.count, 49)
    XCTAssertTrue(route.name.hasPrefix("很长很长"))
  }
}
