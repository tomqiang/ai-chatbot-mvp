import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

final class ReportTests: XCTestCase {
  func ski(_ drops: [Double], speed: Double?) -> Workout {
    var w = Workout(.ski, at: 0)
    for (i, d) in drops.enumerated() {
      w.runs.append(
        Run(
          start: Double(i) * 600, end: Double(i) * 600 + 100, level: .blue, descent: d,
          maxSpeed: speed.map { $0 + Double(i) }, slope: speed == nil ? nil : 20 + Double(i)))
    }
    return w
  }
  func testSkiReportComparesWithLastTime() {
    var w = ski([200, 262, 240], speed: 10)
    w.runs.append(Run(start: 5000, end: 5100, level: .blue, descent: 900, confirmed: false))
    w.effort = 7
    w.recovery = Recovery(at: 9e8, resting: [], hrv: [])
    w.recovery?.resting = 58
    w.recovery?.usualResting = 52
    let r = Report(w, previous: ski([100], speed: 8))
    XCTAssertEqual(r.value + r.unit, "3趟")
    XCTAssertEqual(r.line, "落差 702 米，比上次多 2 趟")
    XCTAssertEqual(r.bestTitle, "最快的一趟：第 3 趟")
    XCTAssertEqual(r.best[0], .init(label: "最快 公里/时", value: "43", note: "上次 29"))
    XCTAssertEqual(r.tired.map(\.value), ["7 吃力", "58，平时 52"])
    XCTAssertEqual(r.items.count, 3)
    // Without speed, and without an earlier session.
    let plain = Report(ski([200, 262], speed: nil), previous: nil)
    XCTAssertEqual(plain.bestTitle, "落差最大的一趟：第 2 趟")
    XCTAssertEqual(plain.line, "落差 462 米")
    XCTAssertEqual(Report(Workout(.ski, at: 0), previous: nil).best, [])
  }
  func testClimbReportGroupsByLine() {
    var w = Workout(.climb, at: 0)
    let blue = Project(id: "", name: "蓝点", grade: "V5", holds: [])
    let red = Project(id: "", name: "红", grade: "V4", holds: [])
    for (i, (p, o)) in [(blue, Outcome.fall), (blue, .fall), (red, .send)].enumerated() {
      let t = Double(i) * 200
      w.attempts.append(
        Attempt(start: t, end: t + 20, route: p, outcome: o, height: 2 + Double(i) / 2))
    }
    let r = Report(w, previous: nil)
    XCTAssertEqual(r.line, "完攀 1 次")
    XCTAssertEqual(r.bestTitle, "试得最多的线：蓝点 V5")
    XCTAssertEqual(r.items.map(\.value), ["2 次，最高 2.5 米", "1 次，完攀"])
    XCTAssertEqual(r.tired.first, .init(label: "平均休息", value: "3:00"))
  }
  func range(_ turns: [Double], club: String = "7号铁") -> Workout {
    var w = Workout(.golf, at: 0)
    w.swings = turns.enumerated().map { i, turn in
      Swing(
        time: Double(i) * 30, club: club, status: .real, back: 0.9, down: 0.3, rotation: 25,
        turn: turn, shape: Array(repeating: 0.5, count: Template.points))
    }
    return w
  }
  func testRangeReportAndLimitFromOwnSwings() {
    var w = range([140, 144, 148, 150])
    let r = Report(w, previous: range([160]))
    XCTAssertEqual(r.line, "比上次多 3 球")
    XCTAssertEqual(r.best[0], .init(label: "上杆", value: "146°", note: "上次 160°"))
    XCTAssertTrue(r.messy.isEmpty)
    // Too few balls: no angle is invented.
    XCTAssertNil(range([140, 141]).suggestedLimit("7号铁"))
    XCTAssertNil(w.suggestedLimit("1号木"))
    XCTAssertEqual(w.suggestedLimit("7号铁"), 151)
    for s in w.swings.prefix(3) { w.praise(s) }
    XCTAssertEqual(w.options.best?["7号铁"]?.ready, true)
    XCTAssertEqual(w.suggestedLimit("7号铁"), 149)
    XCTAssertEqual(w.options.best?["7号铁"]?.gaps(w.swings[3])?.turn ?? 0, 6, accuracy: 0.01)
  }
  func testTakingABallBack() {
    var w = range([140])
    w.swings.append(Swing(time: 99, club: "推杆", status: .real))
    w.takeBall()
    XCTAssertEqual(w.swings.count, 1)
    w.takeBall()
    XCTAssertEqual(w.balls, 0)
    XCTAssertEqual(w.swings.map(\.status), [.ignored])
    w.takeBall()
    XCTAssertEqual(w.swings.count, 1)
  }
  func testLineKeepsPeaks() {
    var points = (0..<18000).map { Curve.Point(t: Double($0), kind: .height, a: 0) }
    points[7000].a = 250
    points.insert(Curve.Point(t: 5, kind: .motion), at: 5)
    let line = Curve.line(points, sport: .climb)
    XCTAssertTrue(line.count <= 402)
    XCTAssertEqual(line.map(\.h).max() ?? 0, 250, accuracy: 0.01)
    XCTAssertEqual(line.map(\.t), line.map(\.t).sorted())
    XCTAssertEqual(Curve.line([], sport: .ski), [])
  }
}
