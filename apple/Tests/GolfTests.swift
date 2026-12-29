import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

// Invented swings. Whether a real ball leaves such a jolt at the wrist only a real watch can show.
final class GolfTests: XCTestCase {
  struct Range {
    var fast: Bool
    var t = 0.0
    var d = SwingDetector(), found = [Swing]()
    init(fast: Bool) {
      self.fast = fast
      d.counting = true
    }
    // Back, down with the fastest moment at 1.15 s, then follow through. `jolt` in g, `peak` in rad/s.
    mutating func swing(_ peak: Double, jolt: Double, sign: Double = 1, follow: Double = 0.4) {
      let start = t
      let hit = 1.15
      let end = 1.4 + follow
      var accelerations = [Sample]()
      for i in 0..<Int(end * 100) {
        let x = Double(i) / 100
        let speed: Double =
          x < 0.8 ? -peak * 0.22 * sin(x / 0.8 * .pi)
          : x < hit ? peak * (x - 0.8) / (hit - 0.8) : peak * max(0, 1 - (x - hit) / follow)
        let pull = pow(max(0, speed) / 28, 2) * 9
        let bump = !fast && abs(x - hit) < 0.006 ? jolt : 0
        feed(Sample(start + x, .motion, [pull + bump, 0.1, 0, speed * sign, 0.2, 0]))
        if fast {
          for k in 0..<8 {
            let y = x + Double(k) / 800
            let sharp = abs(y - hit) < 0.0026 ? jolt : 0
            accelerations.append(Sample(start + y, .acceleration, [pull + sharp, 0, 1]))
          }
        }
      }
      t = start + end
      // The fast sensor hands over its readings late and all at once.
      accelerations.forEach { feed($0) }
    }
    mutating func wait(_ seconds: Double) {
      for _ in 0..<Int(seconds * 100) {
        t += 0.01
        feed(Sample(t, .motion, [0.05, 0, 0, 0.3, 0, 0]))
      }
    }
    var club = "7号铁"
    mutating func feed(_ s: Sample) { if let x = d.take(s, club: club) { found.append(x) } }
    var balls: Int { found.filter { $0.status == .real }.count }
  }
  func testEveryBallCountsByItself() {
    for fast in [true, false] {
      var r = Range(fast: fast)
      for i in 0..<20 {
        r.swing(24 + Double(i % 5), jolt: 6 + Double(i % 4), sign: i % 2 == 0 ? 1 : -1)
        r.wait(4)
      }
      XCTAssertEqual(r.balls, 20)
      XCTAssertEqual(r.found.count, 20)
      XCTAssertNotNil(r.found[0].tempo)
    }
  }
  func testPracticeSwingsAreLeftOutOnceBallsAreKnown() {
    for fast in [true, false] {
      var r = Range(fast: fast)
      for _ in 0..<6 {
        r.swing(26, jolt: 6)
        r.wait(4)
      }
      for _ in 0..<5 {
        r.swing(25, jolt: 0.2)
        r.wait(3)
        r.swing(26, jolt: 5)
        r.wait(4)
      }
      XCTAssertEqual(r.balls, 11)
      XCTAssertEqual(r.found.filter { $0.status == .practice }.count, 5)
    }
  }
  func testFirstPracticeSwingIsCountedByMistake() {
    // Known limit: before five balls there is nothing to compare with.
    var r = Range(fast: true)
    r.swing(25, jolt: 0.1)
    r.wait(4)
    XCTAssertEqual(r.balls, 1)
  }
  func testLongFollowThroughIsNotMissed() {
    var r = Range(fast: true)
    for _ in 0..<5 {
      r.swing(35, jolt: 12, follow: 1)
      r.wait(5)
    }
    XCTAssertEqual(r.balls, 5)
  }
  func testDriverIsFeltLessButStillCounts() {
    var r = Range(fast: true)
    for _ in 0..<8 {
      r.swing(26, jolt: 10)
      r.wait(4)
    }
    r.club = "1号木"
    for _ in 0..<8 {
      r.swing(30, jolt: 2.8)
      r.wait(4)
    }
    XCTAssertEqual(r.balls, 16)
    r.swing(30, jolt: 0.3)
    r.wait(4)
    XCTAssertEqual(r.balls, 16)
    XCTAssertEqual(r.found.last?.club, "1号木")
  }
  // The wrist turns back 170 degrees about one axis and comes down along a circle.
  func arc(degrees: Double, radius: Double = 0.5, waggle: Bool = false, clip: Bool = false,
    hitch: Bool = false, down: Double = 0.28
  ) -> Swing?
  {
    var d = SwingDetector()
    var t = 0.0
    var angle = 0.0
    var old = 0.0
    var result: Swing?
    let total = degrees * .pi / 180
    let back = 0.85
    func step(_ w: Double) {
      t += 0.01
      let rate = (w - old) / 0.01
      angle += (w + old) / 2 * 0.01
      old = w
      // World: circle in the x-z plane. The watch is fixed to the arm and turns with it about y.
      let ax = radius * (rate * cos(angle) - w * w * sin(angle)) / 9.80665
      let az = radius * (-rate * sin(angle) - w * w * cos(angle)) / 9.80665
      func watch(_ x: Double, _ z: Double) -> (Double, Double) {
        (x * cos(angle) - z * sin(angle), x * sin(angle) + z * cos(angle))
      }
      let a = watch(ax, az)
      let g = watch(0, -1)
      let pull = clip && w > 8 ? 20 : a.0
      let s = Sample(
        t, .motion,
        [pull, 0, a.1, 0, w, 0, g.0, 0, g.1, 0, sin(angle / 2), 0, cos(angle / 2)])
      if let x = d.take(s, club: "7号铁") { result = x }
    }
    for _ in 0..<60 { step(0) }
    if waggle {
      for i in 0..<40 { step(-2 * sin(Double(i) / 40 * .pi)) }
      for i in 0..<40 { step(2 * sin(Double(i) / 40 * .pi)) }
      for _ in 0..<40 { step(0) }
    }
    for i in 1...85 { step(-total / back * .pi / 2 * sin(Double(i) / 85 * .pi)) }
    let steps = Int(down * 100)
    for i in 1...steps {
      let x = Double(i) / Double(steps)
      step(2 * total / down * (hitch && (0.4...0.65).contains(x) ? 0.25 : x))
    }
    let top = old
    for i in 1...40 { step(top * (1 - Double(i) / 40)) }
    for _ in 0..<30 { step(0) }
    return result
  }
  func testBackswingLengthFollowsTheWrist() {
    let short = arc(degrees: 120)?.turn ?? 0
    let long = arc(degrees: 180)?.turn ?? 0
    XCTAssertEqual(short, 120, accuracy: 8)
    XCTAssertEqual(long, 180, accuracy: 8)
  }
  func testWaggleIsNotPartOfTheBackswing() {
    let swing = arc(degrees: 150, waggle: true)
    XCTAssertEqual(swing?.turn ?? 0, 150, accuracy: 8)
    XCTAssertEqual(swing?.back ?? 0, 0.85, accuracy: 0.12)
  }
  func testHandSpeedOnACircle() {
    // Speed at the ball is the radius times the turning speed.
    let expected = 0.5 * 2 * (120 * Double.pi / 180) / 0.28
    XCTAssertEqual(arc(degrees: 120)?.hand ?? 0, expected, accuracy: expected * 0.08)
    XCTAssertNil(arc(degrees: 120, clip: true)?.hand)
    XCTAssertNotNil(arc(degrees: 120, clip: true)?.turn)
  }
  func testBrokenPushIsMeasured() {
    XCTAssertEqual(arc(degrees: 130)?.lost ?? 1, 0, accuracy: 0.02)
    let broken = arc(degrees: 130, hitch: true)
    XCTAssertTrue((broken?.lost ?? 0) > 0.1)
  }
  func testTemplateSaysWhatIsOff() {
    var best = Template(club: "7号铁", swings: [])
    for degrees in [128.0, 130, 133] {
      var swing = arc(degrees: degrees)!
      swing.status = .real
      best.add(swing)
      best.add(swing)
    }
    XCTAssertTrue(best.ready)
    func drift(_ swing: Swing?) -> Template.Part? {
      var swing = swing!
      swing.status = .real
      return best.drift(swing)
    }
    XCTAssertNil(drift(arc(degrees: 131)))
    XCTAssertEqual(drift(arc(degrees: 175)), .turn)
    XCTAssertEqual(drift(arc(degrees: 130, down: 0.4)), .tempo)
    XCTAssertEqual(best.swings.first?.shape?.count, Template.points)
    var other = best.swings[0]
    other.club = "1号木"
    XCTAssertNil(best.drift(other))
  }
  struct Dice {
    var state: UInt64
    mutating func next() -> Double {
      // Roughly normal, from twelve even numbers.
      (0..<12).reduce(-6.0) { sum, _ in
        state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
        return sum + Double(state >> 40) / Double(1 << 24)
      }
    }
  }
  func session(_ seed: UInt64, late: Double) -> [Swing] {
    var dice = Dice(state: seed)
    return (0..<80).map { i in
      let wide = i >= 60 ? late : 1
      return Swing(
        time: Double(i) * (i >= 60 ? 20 : 30), club: i % 20 < 10 ? "7号铁" : "1号木", status: .real,
        back: 0.9 * (1 + 0.08 * wide * dice.next()), down: 0.27, rotation: 25,
        turn: (i % 20 < 10 ? 140 : 180) * (1 + 0.04 * wide * dice.next()),
        pulse: i >= 60 ? 120 : 105)
    }
  }
  func testMessyEndIsNoticedAndAnEvenOneIsNot() {
    var seen = 0
    var wrong = 0
    for seed in 1...200 {
      if Trend(session(UInt64(seed), late: 2.5))?.messy == true { seen += 1 }
      if Trend(session(UInt64(seed), late: 1))?.messy == true { wrong += 1 }
    }
    print("    messy seen \(seen)/200, wrong \(wrong)/200")
    XCTAssertTrue(seen >= 170)
    XCTAssertTrue(wrong <= 10)
    let trend = Trend(session(3, late: 2.5))
    XCTAssertEqual(trend?.pace ?? 0, 20.0 / 30, accuracy: 0.01)
    XCTAssertEqual(trend?.pulse ?? 0, 15, accuracy: 0.01)
    XCTAssertNil(Trend(Array(session(1, late: 1).prefix(30))))
  }
  func testSwingIsUploadedWithoutItsShape() throws {
    var w = Workout(.golf, owner: "me", at: 0)
    var swing = arc(degrees: 130)!
    swing.status = .real
    swing.pulse = 111
    w.swings = [swing]
    w.transition(.reviewing, at: 10)
    w.transition(.completed, at: 11)
    let text = String(
      decoding: try JSONEncoder().encode(Upload(w, owner: "me")), as: UTF8.self)
    for key in ["turn", "hand", "lost", "pulse"] { XCTAssertTrue(text.contains("\"\(key)\""), key) }
    XCTAssertFalse(text.contains("shape"))
  }
  func testNumbersPerClubWaitForEnoughBalls() {
    var w = Workout(.golf, at: 0)
    for i in 0..<9 {
      w.swings.append(
        Swing(
          time: Double(i), club: "7号铁", status: .real, back: 0.9, down: i % 2 == 0 ? 0.3 : 0.25,
          turn: 150, hand: 7))
    }
    w.swings.append(Swing(time: 20, club: "1号木", status: .real, back: 1, down: 0.25, turn: 200))
    w.swings.append(Swing(time: 21, club: "7号铁", status: .practice, back: 2, down: 0.2, turn: 90))
    XCTAssertEqual(w.rhythm("7号铁").turn ?? 0, 150, accuracy: 0.01)
    XCTAssertNil(w.rhythm("7号铁").hand)
    XCTAssertNil(w.rhythm("7号铁").tempoSpread)
    w.swings.append(
      Swing(time: 22, club: "7号铁", status: .real, back: 0.9, down: 0.25, turn: 150, hand: 7))
    XCTAssertEqual(w.rhythm("7号铁").hand ?? 0, 7, accuracy: 0.01)
    XCTAssertEqual(w.rhythm("7号铁").tempoSpread ?? 0, 0.316, accuracy: 0.01)
    w.options.longest = ["7号铁": 145]
    XCTAssertTrue(w.tooLong(w.swings[0]))
    XCTAssertFalse(w.tooLong(w.swings[9]))
    XCTAssertFalse(w.tooLong(w.swings[10]))
  }
  func testChipsNeedContactAndPuttsAreNotSeen() {
    var r = Range(fast: true)
    r.swing(8, jolt: 2.5)
    r.wait(4)
    r.swing(8, jolt: 0.3)
    r.wait(4)
    r.swing(3, jolt: 1)
    r.wait(4)
    XCTAssertEqual(r.found.map(\.status), [.real, .practice])
  }
  func testMovingAboutIsNotCounted() {
    var r = Range(fast: false)
    for i in 0..<6000 {
      r.t += 0.01
      let wave = sin(Double(i) * 0.06) * 5
      r.feed(Sample(r.t, .motion, [0.4, 0.2, 0, wave, wave / 2, 0]))
    }
    XCTAssertEqual(r.balls, 0)
  }
  func testLastBallIsNotLostAtTheEnd() {
    var r = Range(fast: false)
    r.swing(26, jolt: 6)
    XCTAssertEqual(r.found.count, 0)
    XCTAssertEqual(r.d.end()?.status, .real)
    XCTAssertNil(r.d.end())
  }
  func testRoundStillAsks() {
    var r = Range(fast: false)
    r.d.counting = false
    r.swing(26, jolt: 6)
    XCTAssertEqual(r.found.map(\.status), [.pending])
  }
}
