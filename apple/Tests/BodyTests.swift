import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

final class BodyTests: XCTestCase {
  func testZonesHoldReadingsButNotGaps() {
    let beats = [Beat(t: 0, bpm: 100), Beat(t: 5, bpm: 150), Beat(t: 10, bpm: 150), Beat(t: 100, bpm: 170)]
    let zones = Beats.zones(beats, bounds: [114, 136, 158])
    XCTAssertEqual(zones.map(\.seconds), [5, 0, 20, 5])
    XCTAssertEqual(zones[1], Zone(low: 114, high: 136, seconds: 0))
    XCTAssertNil(zones[0].low)
    XCTAssertNil(zones[3].high)
    XCTAssertEqual(Beats.zones([Beat(t: 0, bpm: 0)], bounds: [100]).map(\.seconds), [0, 0])
  }
  func testPulsePerRunAndClimb() {
    var w = Workout(.climb, at: 0)
    w.attempts = [
      Attempt(start: 0, end: 20, route: w.options.project, outcome: .send),
      Attempt(start: 100, end: 100, route: w.options.project, outcome: .fall),
    ]
    let beats = stride(from: 0.0, to: 60, by: 5).map { Beat(t: $0, bpm: 120 + $0) }
    w.measure(beats)
    let id = w.attempts[0].id.uuidString
    // 0 to 35 seconds: the climb and the 15 seconds after it.
    XCTAssertEqual(w.pulses?[id]?.maximum, 150)
    XCTAssertEqual(w.pulses?[id]?.average ?? 0, 135, accuracy: 0.1)
    XCTAssertNil(w.pulses?[id]?.hard)
    XCTAssertEqual(w.pulses?.count, 1)
    w.zones = Beats.zones(beats, bounds: [110, 130, 140, 160])
    w.measure(beats)
    XCTAssertEqual(w.pulses?[id]?.hard, 15)
    var none = Workout(.climb, at: 0)
    none.measure([])
    XCTAssertNil(none.pulses)
  }
  func testSystemSegmentsGiveRunsSpeedAndSlope() {
    var w = Workout(.ski, at: 0)
    func run(_ a: Double, _ b: Double) -> Run {
      Run(start: a, end: b, level: .blue, descent: 200, origin: .estimated, confirmed: false)
    }
    w.runs = [run(100, 300), run(1000, 1200), run(2000, 2100), run(3000, 3000)]
    w.runs[2].averageSpeed = 7
    w.segments = [
      Segment(start: 105, end: 200, drop: 90, average: 8, maximum: 12, slope: 20),
      Segment(start: 205, end: 300, drop: 100, average: 10, maximum: 15, slope: 30),
      Segment(start: 990, end: 1210, drop: 200, average: nil, maximum: 18, slope: nil),
      Segment(start: 1950, end: 2005, drop: 20, average: 3, maximum: 4, slope: 5),
    ]
    w.matchSegments()
    XCTAssertEqual(w.runs[0].averageSpeed ?? 0, 9, accuracy: 0.01)
    XCTAssertEqual(w.runs[0].maxSpeed, 15)
    XCTAssertEqual(w.runs[0].slope ?? 0, 25, accuracy: 0.01)
    XCTAssertEqual(w.runs[1].maxSpeed, 18)
    XCTAssertNil(w.runs[1].averageSpeed)
    XCTAssertEqual(w.runs[2].averageSpeed, 7)
    XCTAssertNil(w.runs[3].maxSpeed)
  }
  func testSpeedAndSlopeFromGPSWhenThereAreNoSegments() throws {
    for gps in [true, false] {
      var d = SkiDetector()
      for i in 0...200 { _ = d.take(Double(i), 1000 - Double(i) * 2, speed: gps ? 10 : nil) }
      let run = try XCTUnwrap(d.end())
      XCTAssertEqual(run.averageSpeed, gps ? 10 : nil)
      if gps {
        // 2 m down for every 10 m along the slope.
        XCTAssertEqual(run.slope ?? 0, 20.4, accuracy: 0.5)
      } else {
        XCTAssertNil(run.slope)
      }
    }
  }
  func testNothingFromHealthIsUploaded() throws {
    var w = Workout(.ski, owner: "a", at: 0)
    w.runs = [
      Run(
        start: 1, end: 50, level: .blue, descent: 100, averageSpeed: 8, maxSpeed: 12, slope: 20)
    ]
    w.segments = [Segment(start: 1, end: 50)]
    w.zones = [Zone(low: nil, high: 120, seconds: 9)]
    w.pulses = ["x": Pulse(average: 100, maximum: 120, hard: 3)]
    w.recovery = Recovery(at: 0, asleep: [], resting: [], hrv: [])
    w.effort = 7
    w.transition(.reviewing, at: 60)
    w.transition(.completed, at: 61)
    let text = String(decoding: try JSONEncoder().encode(Upload(w, owner: "a")), as: UTF8.self)
    for key in ["Speed", "slope", "segments", "zones", "pulses", "recovery", "effort", "hard"] {
      XCTAssertFalse(text.contains(key), key)
    }
    XCTAssertTrue(text.contains("\"descent\":100"))
    // Kept in the local record.
    let back = try JSONDecoder().decode(Workout.self, from: JSONEncoder().encode(w))
    XCTAssertEqual(back.effort, 7)
    XCTAssertEqual(back.runs[0].slope, 20)
  }
  func testRecordWithoutTheseFieldsStillOpens() throws {
    var w = Workout(.ski, at: 0)
    w.runs = [Run(start: 1, end: 2, level: .blue, descent: 30)]
    var old = try XCTUnwrap(
      JSONSerialization.jsonObject(with: JSONEncoder().encode(w)) as? [String: Any])
    for key in ["segments", "zones", "pulses", "recovery", "effort"] { old[key] = nil }
    let back = try JSONDecoder().decode(
      Workout.self, from: JSONSerialization.data(withJSONObject: old))
    XCTAssertEqual(back.runs.count, 1)
    XCTAssertNil(back.effort)
  }
  func testRecoveryComparesLastNightWithUsual() throws {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "America/Los_Angeles"))
    let morning = try XCTUnwrap(
      calendar.date(from: DateComponents(year: 2026, month: 12, day: 29, hour: 9))
    ).seconds
    let day = 86400.0
    var asleep = [(start: Double, end: Double)](), resting = [(t: Double, v: Double)]()
    var hrv = [(t: Double, v: Double)]()
    for n in 0..<6 {
      let wake = morning - 2 * 3600 - Double(n) * day
      let hours = n == 0 ? 5.0 : 7.5
      asleep.append((wake - hours * 3600, wake))
      // The phone reports an overlapping part of the same night.
      asleep.append((wake - 3 * 3600, wake - 3600))
      hrv += [(wake - 3600, n == 0 ? 40 : 60), (wake - 7200, n == 0 ? 44 : 62)]
      if n > 0 { resting.append((morning - Double(n) * day + 8 * 3600, n == 1 ? 58 : 52)) }
    }
    // A nap this afternoon has not happened yet; yesterday's nap belongs to last night.
    let r = Recovery(at: morning, asleep: asleep, resting: resting, hrv: hrv, calendar: calendar)
    XCTAssertEqual(r.sleep ?? 0, 5 * 3600, accuracy: 1)
    XCTAssertEqual(r.usualSleep ?? 0, 7.5 * 3600, accuracy: 1)
    XCTAssertEqual(r.resting, 58)
    XCTAssertEqual(r.usualResting, 52)
    XCTAssertEqual(r.hrv, 42)
    XCTAssertEqual(r.usualHRV, 61)
  }
  func testRecoveryWithLittleOrNothing() {
    let empty = Recovery(at: 1_700_000_000, asleep: [], resting: [], hrv: [])
    XCTAssertTrue(empty.isEmpty)
    let now = 1_700_000_000.0
    let one = Recovery(
      at: now, asleep: [], resting: [(now - 3600, 55), (now - 90000, 54)], hrv: [])
    XCTAssertFalse(one.isEmpty)
    XCTAssertNil(one.usualResting)
    let stale = Recovery(at: now, asleep: [], resting: [(now - 5 * 86400, 55)], hrv: [])
    XCTAssertTrue(stale.isEmpty)
  }
}
