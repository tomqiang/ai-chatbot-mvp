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
    mutating func swing(_ peak: Double, jolt: Double, sign: Double = 1) {
      let start = t
      let hit = 1.15
      let end = 1.8
      var accelerations = [Sample]()
      for i in 0..<Int(end * 100) {
        let x = Double(i) / 100
        let speed: Double =
          x < 0.8 ? -peak * 0.22 * sin(x / 0.8 * .pi)
          : x < hit ? peak * (x - 0.8) / (hit - 0.8) : peak * max(0, 1 - (x - hit) / 0.4)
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
    mutating func feed(_ s: Sample) { if let x = d.take(s, club: "7号铁") { found.append(x) } }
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
