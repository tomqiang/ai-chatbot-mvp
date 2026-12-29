import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

// Synthetic days. One leg: seconds, metres gained, speed in m/s, and whether samples stop arriving.
final class SkiTests: XCTestCase {
  struct Leg { var seconds: Int, climb: Double, speed: Double?, silent = false }
  let up = Leg(seconds: 420, climb: 240, speed: 2.3), top = Leg(seconds: 60, climb: 0, speed: 0.3)
  let down = Leg(seconds: 200, climb: -240, speed: 9)
  let line = Leg(seconds: 180, climb: 0, speed: 0.2)
  func day(_ n: Int) -> [Leg] { (0..<n).flatMap { _ in [line, up, top, down] } }

  func play(
    _ legs: [Leg], noise: Double = 1, drift: Double = 0, seed: UInt64 = 1, spikes: Bool = false,
    gps: Bool = true
  ) -> (detector: SkiDetector, runs: [Run]) {
    var d = SkiDetector()
    var runs = [Run]()
    var state = seed
    func random() -> Double {
      state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
      return Double(state >> 33) / Double(UInt32.max >> 1) * 2 - 1
    }
    var t = 0.0
    var h = 866.0
    for leg in legs {
      for _ in 0..<leg.seconds {
        t += 1
        h += leg.climb / Double(leg.seconds)
        if leg.silent { continue }
        var value = h + random() * noise + drift * t / 3600
        if spikes && Int(t) % 97 == 0 { value += 400 }
        let speed = gps ? leg.speed.map { max(0, $0 + random()) } : nil
        if let run = d.take(t, value, speed: speed) { runs.append(run) }
      }
    }
    return (d, runs)
  }
  func expect(
    _ legs: [Leg], _ count: Int, noise: Double = 1, drift: Double = 0, spikes: Bool = false,
    gps: Bool = true, line: UInt = #line
  ) {
    let found = (1...12).map { seed -> Int in
      var (d, runs) = play(
        legs, noise: noise, drift: drift, seed: UInt64(seed), spikes: spikes, gps: gps)
      if let run = d.end() { runs.append(run) }
      return runs.count
    }
    XCTAssertEqual(Set(found), [count], line: line)
  }

  func testOrdinaryDayWithNoiseAndWeather() {
    expect(day(9), 9)
    expect(day(9), 9, gps: false)
    expect(day(9), 9, noise: 5)
    expect(day(9), 9, drift: 30)
    expect(day(9), 9, drift: -30)
    expect(day(5), 5, spikes: true)
    let lunch = Leg(seconds: 7200, climb: 0, speed: 0)
    expect(day(2) + [lunch] + day(2), 4, drift: -30)
  }
  func testGentleGreenRuns() {
    let green = [Leg(seconds: 240, climb: 60, speed: 2), Leg(seconds: 120, climb: -60, speed: 4)]
    expect((0..<6).flatMap { _ in green }, 6)
    let slow = [Leg(seconds: 240, climb: 60, speed: 2), Leg(seconds: 240, climb: -60, speed: 2)]
    expect((0..<6).flatMap { _ in slow }, 6, gps: false)
  }
  func testRestOrBumpDoesNotSplitRun() {
    let half = Leg(seconds: 90, climb: -120, speed: 8)
    expect([up, half, Leg(seconds: 300, climb: 0, speed: 0), half, up, down], 2)
    expect([up, half, Leg(seconds: 40, climb: 12, speed: 3), half, line], 1)
    expect([up, half, Leg(seconds: 20, climb: -20, speed: nil, silent: true), half, line], 1)
  }
  func testStoppedLiftIsNotARun() {
    let half = Leg(seconds: 200, climb: 120, speed: 2.3)
    expect([line, half, Leg(seconds: 300, climb: 0, speed: 0), half, top, down], 1)
    expect([Leg(seconds: 1800, climb: 6, speed: 1)], 0, noise: 3)
  }
  func testSamplesMissingOnLiftOrAtLunch() {
    let silent = Leg(seconds: 420, climb: 240, speed: nil, silent: true)
    expect((0..<5).flatMap { _ in [line, silent, top, down] }, 5)
    let lunch = Leg(seconds: 3600, climb: 0, speed: nil, silent: true)
    expect(day(2) + [lunch] + day(1), 3, drift: -30)
  }
  func testDrivingIsNotSkiing() {
    expect(day(3) + [line, Leg(seconds: 1800, climb: -750, speed: 29)], 3)
    let arrive = [Leg(seconds: 2700, climb: 800, speed: 29), Leg(seconds: 600, climb: 0, speed: 1)]
    expect(arrive + day(3), 3)
    // Without GPS the drive is a separate suggestion. It must not grow the last real run.
    let rest = Leg(seconds: 900, climb: 0, speed: 0)
    var (d, runs) = play(
      day(2) + [rest, Leg(seconds: 1800, climb: -750, speed: 29)], gps: false)
    XCTAssertEqual(runs.map(\.confirmed), [true, true])
    XCTAssertEqual(runs.last?.descent ?? 0, 240, accuracy: 6)
    // Nor may it count by itself.
    XCTAssertEqual(d.end()?.confirmed, false)
  }
  func testLiveValuesAndRunBounds() throws {
    var d = play([up, top, Leg(seconds: 100, climb: -120, speed: 9)]).detector
    XCTAssertEqual(d.state, "下滑中")
    XCTAssertEqual(d.drop ?? 0, 120, accuracy: 5)
    XCTAssertEqual(d.open?.confirmed, false)
    let run = try XCTUnwrap(d.end())
    XCTAssertEqual(run.start, 481, accuracy: 6)
    XCTAssertEqual(run.end, 580, accuracy: 5)
    XCTAssertNil(d.drop)
    let day = play([up, top, down, Leg(seconds: 90, climb: 50, speed: 2)])
    XCTAssertEqual(day.runs.count, 1)
    XCTAssertEqual(day.detector.state, "疑似缆车")
    XCTAssertEqual(day.detector.downhill, 200, accuracy: 20)
    XCTAssertEqual(day.detector.lift, 510, accuracy: 30)
    XCTAssertEqual(day.detector.ascent, 290, accuracy: 15)
  }
  func testWaitingAtTheTopIsNotPartOfTheRun() {
    for minutes in [1, 3, 10] {
      for seed in 1...8 {
        let wait = Leg(seconds: minutes * 60, climb: 0, speed: 0.2)
        var d = play([up, wait, down], drift: 20, seed: UInt64(seed)).detector
        XCTAssertEqual(d.end()?.start ?? 0, Double(420 + minutes * 60), accuracy: 8)
      }
    }
  }
  func testPressureIsPreferredOverResettingRelativeHeight() {
    var a = Analysis()
    for i in 0...300 {
      let height = 1500 - Double(i)
      let pressure = 101.325 * pow(1 - height / 44330, 5.255)
      // Relative height restarts from zero halfway, pressure does not.
      a.feed(
        Sample(Double(i), .altitude, [i < 150 ? -Double(i) : 150 - Double(i), pressure]),
        sport: .ski, club: "")
    }
    XCTAssertEqual(a.ski.drop ?? 0, 300, accuracy: 6)
  }

  func testRunsCountByThemselvesUnlessTheyLookLikeARoad() {
    for gps in [true, false] {
      XCTAssertEqual(play(day(6), gps: gps).runs.map(\.confirmed), Array(repeating: true, count: 5))
    }
    // Recording started at the top: the first run has no lift before it.
    var (d, runs) = play([top, down, up, down])
    XCTAssertEqual(runs.map(\.confirmed), [true])
    XCTAssertEqual(d.end()?.confirmed, true)
    // Rolling road: small rises do not turn the pieces into runs.
    let road = [Leg(seconds: 500, climb: -200, speed: 25), Leg(seconds: 60, climb: 30, speed: 25)]
    (d, runs) = play(
      day(2) + [Leg(seconds: 900, climb: 0, speed: 0)] + road + road + road, gps: false)
    XCTAssertEqual(runs.filter(\.confirmed).count, 2)
    XCTAssertEqual(runs.filter { !$0.confirmed }.count, 3)
  }
  func testTapCountsTheRunInProgressOnce() {
    func run(_ a: Double, _ b: Double, counted: Bool = true) -> Run {
      Run(start: a, end: b, level: .unknown, descent: 200, origin: .estimated, confirmed: counted)
    }
    var w = Workout(.ski, at: 0)
    w.options.level = .black
    w.tapRun(measured: run(10, 200, counted: false), at: 205)
    XCTAssertEqual(w.confirmedRuns.count, 1)
    XCTAssertEqual(w.runs[0].level, .black)
    XCTAssertEqual(w.vertical, 200)
    // Tapped again on the lift, on purpose: one more, without a drop.
    w.tapRun(measured: nil, at: 400)
    XCTAssertEqual(w.confirmedRuns.count, 2)
    // Taken off, put back, and never asked about again.
    let id = w.runs[0].id
    w.setCounted(id, false)
    XCTAssertEqual(w.confirmedRuns.count, 1)
    XCTAssertFalse(w.runs[0].undecided)
    w.count(at: 500)
    XCTAssertFalse(w.runs[0].confirmed)
    XCTAssertEqual(w.confirmedRuns.count, 2)
    w.setCounted(id, true)
    XCTAssertEqual(w.confirmedRuns.count, 3)
    // A doubtful one is settled by a tap.
    w.addRun(run(600, 900, counted: false))
    XCTAssertTrue(w.runs.last!.undecided)
    w.count(at: 950)
    XCTAssertEqual(w.confirmedRuns.count, 4)
  }
  func testManualRunTakesMeasuredDrop() {
    var w = Workout(.ski, at: 0)
    w.addRun(Run(start: 95, end: 95, level: .green, descent: nil))
    let id = w.runs[0].id
    w.addRun(
      Run(start: 10, end: 100, level: .blue, descent: 80, origin: .estimated, confirmed: false))
    XCTAssertEqual(w.runs.count, 1)
    XCTAssertEqual(w.runs[0].id, id)
    XCTAssertEqual(w.runs[0].level, .green)
    XCTAssertTrue(w.runs[0].confirmed)
    XCTAssertEqual(w.vertical, 80)
    XCTAssertEqual(w.runs[0].origin, .estimated)
  }
  func testSeveralRunsCanBeAddedAfterTheEnd() {
    var w = Workout(.ski, at: 0)
    w.count(at: 10)
    w.count(at: 10.4)
    XCTAssertEqual(w.runs.count, 1)
    w.transition(.reviewing, at: 100)
    w.count(at: 100)
    w.count(at: 100)
    XCTAssertEqual(w.confirmedRuns.count, 3)
    w.runs[2].confirmed = false
    w.count(at: 100)
    XCTAssertEqual(w.runs.count, 3)
    XCTAssertEqual(w.confirmedRuns.count, 3)
  }
  func testSystemRunsOnlyFillHoles() {
    var w = Workout(.ski, at: 0)
    func run(_ a: Double, _ b: Double, _ drop: Double = 200) -> Run {
      Run(start: a, end: b, level: .blue, descent: drop, origin: .estimated, confirmed: false)
    }
    w.addRun(run(100, 300))
    w.addRun(run(2000, 2200))
    w.openRun = run(3000, 3100)
    w.supplement(run(110, 290))
    w.supplement(run(290, 320))
    w.supplement(run(3050, 3200))
    w.supplement(run(900, 1000, 5))
    XCTAssertEqual(w.runs.count, 2)
    w.supplement(run(1000, 1200))
    XCTAssertEqual(w.runs.map(\.start), [100, 1000, 2000])
    XCTAssertTrue(w.confirmedRuns.isEmpty)
  }
}
