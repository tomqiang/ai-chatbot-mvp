import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

final class CurveTests: XCTestCase {
  func place() -> URL {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    addTeardownBlock { try? FileManager.default.removeItem(at: url) }
    return url
  }
  // Lift up, wait, ski down, three times, with noise and a car speed reading here and there.
  func day(_ a: inout Analysis, from t0: Double) -> Double {
    var t = t0
    var h = 900.0
    var noise = Noise(seed: 4)
    for _ in 0..<3 {
      for (seconds, climb) in [(300, 200.0), (120, 0.0), (150, -200.0), (60, 0.0)] {
        for _ in 0..<seconds {
          t += 1
          h += climb / Double(seconds)
          let pressure = 101.325 * pow(1 - (h + noise.next() * 0.4) / 44330, 5.255)
          a.feed(Sample(t, .gps, [47, -121, 5, 5, climb < 0 ? 8 : 1, h]), sport: .ski, club: "")
          a.feed(Sample(t, .altitude, [h - 900, pressure]), sport: .ski, club: "")
        }
      }
    }
    return t
  }
  struct Noise {
    var state: UInt64
    init(seed: UInt64) { state = seed }
    mutating func next() -> Double {
      state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
      return Double(state >> 40) / Double(1 << 24) * 2 - 1
    }
  }
  func testOldRecordGivesTheSameRuns() throws {
    var a = Analysis()
    a.trace.append(Curve.Point(t: 1.7e9, kind: .restart))
    _ = day(&a, from: 1.7e9)
    a.closeRun()
    XCTAssertEqual(a.suggestions.count, 3)
    let url = place()
    let writer = try CurveWriter(url, at: 1.7e9)
    try writer.append(a.trace)
    try writer.close()
    let again = Curve.recount(try Curve.read(url), sport: .ski).runs
    XCTAssertEqual(again.count, 3)
    for (x, y) in zip(a.suggestions, again) {
      XCTAssertEqual(x.start, y.start, accuracy: 0.01)
      XCTAssertEqual(x.end, y.end, accuracy: 0.01)
      XCTAssertEqual(x.descent ?? 0, y.descent ?? -1, accuracy: 0.05)
      XCTAssertEqual(x.confirmed, y.confirmed)
      XCTAssertEqual(x.averageSpeed ?? 0, y.averageSpeed ?? -1, accuracy: 0.01)
    }
  }
  func testFiveHoursAreSmall() throws {
    let url = place()
    let writer = try CurveWriter(url, at: 0)
    try writer.append((0..<18000).map { Curve.Point(t: Double($0), kind: .height, a: 1, b: 90) })
    try writer.close()
    XCTAssertTrue(try Data(contentsOf: url).count < 400_000)
    let last = try Curve.read(url).last
    XCTAssertEqual(last?.t ?? 0, 17999, accuracy: 0.01)
    XCTAssertTrue(last?.c.isNaN == true)
  }
  func testRecordGoesOnAfterACrash() throws {
    let url = place()
    var writer = try CurveWriter(url, at: 1000)
    try writer.append([Curve.Point(t: 1001, kind: .height, a: 5)])
    try writer.close()
    // Half a point was written when the watch stopped.
    let file = try FileHandle(forWritingTo: url)
    try file.seekToEnd()
    try file.write(contentsOf: Data([1, 2, 3, 4, 5, 6, 7]))
    try file.close()
    XCTAssertEqual(try Curve.read(url).count, 1)
    writer = try CurveWriter(url, at: 5000)
    try writer.append([Curve.Point(t: 5000, kind: .restart), Curve.Point(t: 5001, kind: .height, a: 7)])
    try writer.close()
    let points = try Curve.read(url)
    XCTAssertEqual(points.map(\.kind), [.height, .restart, .height])
    XCTAssertEqual(points[2].t, 5001, accuracy: 0.001)
    XCTAssertEqual(points[2].a, 7, accuracy: 0.001)
  }
  func testOldClimbsAreFoundAgain() {
    var a = Analysis()
    var t = 0.0
    func hold(_ h: Double, _ seconds: Int, moving: Bool) {
      for _ in 0..<seconds {
        t += 1
        if moving {
          a.feed(Sample(t - 0.3, .motion, [0.5, 0, 0, 0, 0, 0]), sport: .climb, club: "")
        }
        a.feed(Sample(t, .altitude, [h, 100]), sport: .climb, club: "")
      }
    }
    for _ in 0..<3 {
      hold(0, 20, moving: false)
      for h in 1...6 { hold(Double(h) * 0.5, 3, moving: true) }
      hold(0, 10, moving: false)
    }
    XCTAssertEqual(a.climbs.count, 3)
    let again = Curve.recount(a.trace, sport: .climb).climbs
    XCTAssertEqual(again.map(\.start), a.climbs.map(\.start))
    XCTAssertEqual(again.map(\.end), a.climbs.map(\.end))
    XCTAssertEqual(again.compactMap(\.height), a.climbs.compactMap(\.height))
  }
  func testDeletingARecordDeletesItsCurve() throws {
    let root = place()
    let store = Store(root: root)
    let w = Workout(.ski, at: 0)
    try store.save(w)
    try CurveWriter(store.curve(w.id), at: 0).close()
    XCTAssertTrue(FileManager.default.fileExists(atPath: store.curve(w.id).path))
    XCTAssertEqual(try store.all().count, 1)
    try store.remove(w.id)
    XCTAssertFalse(FileManager.default.fileExists(atPath: store.curve(w.id).path))
  }
  func testCarSpeedIsNotTheFastestRun() {
    var a = Analysis()
    var t = 0.0
    func move(_ speed: Double, _ seconds: Int) {
      for _ in 0..<seconds {
        t += 1
        a.feed(Sample(t, .gps, [47 + t * 1e-6, -121, 5, 5, speed, 0]), sport: .ski, club: "")
        a.feed(Sample(t, .altitude, [0, 90]), sport: .ski, club: "")
      }
    }
    move(12, 30)
    move(30, 90)
    move(10, 30)
    XCTAssertEqual(a.fastest ?? 0, 12, accuracy: 0.01)
    XCTAssertTrue(a.ski.driving)
    // A short burst was real skiing.
    a = Analysis()
    move(12, 30)
    move(26, 5)
    move(10, 30)
    XCTAssertEqual(a.fastest ?? 0, 26, accuracy: 0.01)
  }
}
