import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

// Invented wrist heights, one a second. Only a real watch can show how well this works on a wall.
final class ClimbTests: XCTestCase {
  struct Track {
    var seed: Int
    var d = ClimbDetector(), t = 0.0, h = 0.0, found = [Climb]()
    mutating func go(_ n: Int, _ rise: Double = 0, moving: Bool = false) {
      for _ in 0..<n {
        t += 1
        h += rise / Double(n)
        if moving { d.motion(t, 0.3) }
        let noise = Double((Int(t) * 7 + seed * 3) % 11 - 5) / 50
        if let c = d.take(t, h + noise) { found.append(c) }
      }
    }
    mutating func climb(_ up: Double, _ n: Int = 15) {
      go(n, up, moving: true)
      go(1, -up, moving: true)
    }
  }
  func each(_ body: (inout Track) throws -> Void) rethrows {
    for seed in 0..<11 {
      var track = Track(seed: seed)
      try body(&track)
    }
  }
  func testClimbIsNoticedWithHeightAndTimes() {
    each { x in
      x.go(30)
      x.climb(3)
      x.go(10)
      XCTAssertEqual(x.found.count, 1)
      guard let c = x.found.first else { return }
      XCTAssertEqual(c.height ?? 0, 3, accuracy: 0.35)
      XCTAssertEqual(c.start, 31, accuracy: 4)
      XCTAssertEqual(c.end, 46, accuracy: 2)
      XCTAssertFalse(x.d.active)
    }
  }
  func testTwoInARowAndAWholeSession() {
    each { x in
      x.go(30)
      x.climb(2.5)
      x.go(6)
      x.climb(3.5)
      x.go(120)
      for _ in 0..<8 {
        x.climb(2.5)
        x.go(100, 0, moving: true)
      }
      XCTAssertEqual(x.found.count, 10)
    }
  }
  func testThingsThatAreNotClimbs() {
    each { x in
      x.go(30)
      for _ in 0..<5 {
        // Brushing a hold or stretching: from a hanging arm to straight overhead.
        x.go(1, 1.35, moving: true)
        x.go(12, 0, moving: true)
        x.go(1, -1.35, moving: true)
        x.go(20, 0, moving: true)
      }
      x.go(20, 0.5, moving: true)
      x.go(20, -0.5, moving: true)
      // A lift, without arm movement.
      x.go(8, 4)
      x.go(90)
      x.go(8, -4)
      x.go(60)
      XCTAssertEqual(x.found.count, 0)
      XCTAssertFalse(x.d.active)
    }
  }
  func testAnotherFloorIsForgottenButAShortTripIsAsked() {
    each { x in
      x.go(30)
      x.go(12, 4, moving: true)
      XCTAssertTrue(x.d.active)
      x.go(80, 0, moving: true)
      XCTAssertFalse(x.d.active)
      x.go(12, -4, moving: true)
      x.go(60)
      XCTAssertEqual(x.found.count, 0)
      x.climb(3)
      x.go(5)
      XCTAssertEqual(x.found.count, 1)
      // Known limit: up and straight down some stairs looks like a climb.
      x.go(60)
      x.go(12, 4, moving: true)
      x.go(12, -4, moving: true)
      x.go(5)
      XCTAssertEqual(x.found.count, 2)
    }
  }
  func testLowFallIsMissed() {
    each { x in
      x.go(30)
      x.climb(1, 6)
      x.go(30)
      XCTAssertEqual(x.found.count, 0)
    }
  }
  func testManualStartKeepsHeightThroughRaisedWristAndLateTap() throws {
    try each { x in
      x.d.auto = false
      x.go(3)
      x.go(1, 0.65)
      x.go(2)
      x.d.begin(x.t)
      x.go(20, 3.5, moving: true)
      x.go(1, -4, moving: true)
      x.go(260)
      XCTAssertTrue(x.d.active)
      let c = try XCTUnwrap(x.d.finish(x.t))
      XCTAssertEqual(c.height ?? 0, 3.5, accuracy: 0.35)
      XCTAssertTrue(x.found.isEmpty)
      // Starting again seconds later still has a baseline.
      x.d.begin(x.t)
      x.go(12, 2.5, moving: true)
      XCTAssertEqual(x.d.finish(x.t)?.height ?? 0, 2.5, accuracy: 0.35)
    }
  }
  func testManualStartIsLandedByTheWatch() {
    each { x in
      x.go(10)
      x.d.begin(x.t)
      x.climb(3)
      x.go(4)
      XCTAssertEqual(x.found.count, 1)
      XCTAssertEqual(x.found.first?.start, 10)
    }
  }
  func testMissingSamplesGiveNoHeight() {
    each { x in
      x.go(30)
      x.go(10, 2.5, moving: true)
      x.t += 20
      x.go(5, 0.5, moving: true)
      XCTAssertNil(x.d.height)
      XCTAssertTrue(x.d.active)
      x.go(1, -3, moving: true)
      x.go(5)
      XCTAssertEqual(x.found.count, 1)
      XCTAssertNil(x.found.first?.height ?? nil)
    }
    var d = ClimbDetector()
    d.begin(1)
    XCTAssertNil(d.height)
    XCTAssertEqual(d.finish(5)?.end, 5)
  }

  func climbing() -> Workout {
    var w = Workout(.climb, owner: "a", at: 0)
    w.options.rest = 120
    return w
  }
  func testAnswerCountsAndUnansweredDoesNot() throws {
    var w = climbing()
    XCTAssertTrue(w.land(Climb(start: 10, end: 40, height: 2.8), origin: .estimated, at: 43))
    XCTAssertEqual(w.restUntil, 160)
    XCTAssertEqual(w.climbs, 1)
    XCTAssertEqual(w.attempts.count, 0)
    let first = try XCTUnwrap(w.question(at: 50))
    XCTAssertFalse(w.sort(first.id, as: .fall, at: 43.5))
    // Ignored, then a second climb. The older one waits.
    XCTAssertNil(w.question(at: 110))
    XCTAssertTrue(w.land(Climb(start: 170, end: 200, height: nil), origin: .estimated, at: 203))
    let second = try XCTUnwrap(w.question(at: 205))
    XCTAssertTrue(w.sort(second.id, as: .send, at: 206))
    XCTAssertNil(w.question(at: 207))
    w.ask(at: 210)
    XCTAssertEqual(w.question(at: 212)?.id, first.id)
    XCTAssertTrue(w.sort(first.id, as: .fall, at: 213))
    XCTAssertEqual(w.attempts.map(\.outcome), [.fall, .send])
    XCTAssertEqual(w.attempts[0].height, 2.8)
    XCTAssertEqual(w.attempts[0].origin, .estimated)
    w.addMissed(at: 300)
    w.transition(.reviewing, at: 400)
    w.transition(.completed, at: 401)
    XCTAssertEqual(w.waiting.count, 1)
    XCTAssertEqual(try Upload(w, owner: "a").attempts?.count, 2)
  }
  func testWrongGuessGivesTheRestBack() throws {
    var w = climbing()
    w.land(Climb(start: 10, end: 40, height: 3), origin: .estimated, at: 43)
    w.sort(try XCTUnwrap(w.question(at: 45)).id, as: .send, at: 45)
    w.land(Climb(start: 60, end: 80, height: 4), origin: .estimated, at: 83)
    XCTAssertEqual(w.restUntil, 200)
    XCTAssertTrue(w.sort(try XCTUnwrap(w.question(at: 85)).id, as: nil, at: 85))
    XCTAssertEqual(w.restUntil, 160)
    XCTAssertEqual(w.climbs, 1)
    w.land(Climb(start: 170, end: 180, height: 4), origin: .estimated, at: 183)
    w.sort(try XCTUnwrap(w.question(at: 185)).id, as: nil, at: 185)
    XCTAssertNil(w.restUntil)
  }
  func testManualStartMissedClimbAndOverlap() throws {
    var w = climbing()
    XCTAssertTrue(w.startAttempt(at: 100))
    XCTAssertFalse(w.startAttempt(at: 100.4))
    XCTAssertNil(w.question(at: 101))
    // The watch noticed it later than the tap. The tap is the real start.
    XCTAssertTrue(w.land(Climb(start: 104, end: 130, height: 3), origin: .manual, at: 133))
    XCTAssertEqual(w.waiting.last?.start, 100)
    XCTAssertNil(w.attemptStart)
    // The same climb reported again must not count twice.
    XCTAssertFalse(w.land(Climb(start: 104, end: 131, height: 3), origin: .estimated, at: 134))
    w.addMissed(at: 140)
    XCTAssertTrue(w.sort(try XCTUnwrap(w.question(at: 142)).id, as: .fall, at: 142))
    XCTAssertEqual(w.attempts.first?.origin, .manual)
    XCTAssertNil(w.attempts.first?.height)
    XCTAssertEqual(w.climbs, 2)
    w.transition(.reviewing, at: 200)
    w.addMissed(at: 500)
    XCTAssertEqual(w.waiting.last?.end, 200)
    w.transition(.paused, at: 501)
    XCTAssertFalse(w.startAttempt(at: 502))
  }
  func testUnansweredAndOpenClimbsSurviveRestart() throws {
    let disk = Store(
      root: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
    addTeardownBlock { try? FileManager.default.removeItem(at: disk.root) }
    var w = climbing()
    w.land(Climb(start: 1, end: 5, height: 2), origin: .estimated, at: 8)
    w.startAttempt(at: 10)
    w.tick(20)
    try disk.save(w)
    var back = try XCTUnwrap(disk.recover(for: w.owner))
    XCTAssertEqual(back.waiting.count, 1)
    XCTAssertEqual(back.attemptStart, 10)
    back.transition(.recording, at: 300)
    XCTAssertTrue(back.land(Climb(start: 300, end: 310, height: nil), origin: .manual, at: 310))
    XCTAssertEqual(back.waiting.last?.start, 10)
  }
  func testRecordFromBeforeThisVersionStillOpens() throws {
    let data = try JSONEncoder().encode(climbing())
    var old = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    old["unsorted"] = nil
    let w = try JSONDecoder().decode(
      Workout.self, from: JSONSerialization.data(withJSONObject: old))
    XCTAssertEqual(w.climbs, 0)
  }
  func testTypedRouteNameFitsTheSite() throws {
    var w = climbing()
    w.options.project.name = String(repeating: "很长", count: 23) + "🧗🏻‍♂️🧗🏻‍♂️"
    w.addMissed(at: 5)
    w.sort(try XCTUnwrap(w.question(at: 7)).id, as: .send, at: 7)
    w.transition(.reviewing, at: 10)
    w.transition(.completed, at: 11)
    let route = try XCTUnwrap(Upload(w, owner: "a").attempts?.first?.route)
    XCTAssertLessThan(route.name.utf16.count, 49)
    XCTAssertTrue(route.name.hasPrefix("很长很长"))
  }
}
