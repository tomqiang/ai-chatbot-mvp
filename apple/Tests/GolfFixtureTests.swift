import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

// The same made-up golf sessions go through this app and through the website, and both must say the
// same. The website reads this file in tests/watch-golf-fixture.test.ts. After a wanted change, run
// `BUBU_WRITE_FIXTURE=1 swift test --package-path apple --filter GolfFixtureTests` and look at the
// difference before committing it.
#if !os(iOS)
  final class GolfFixtureTests: XCTestCase {
    static let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
      .appendingPathComponent("../../tests/fixtures/watch-golf.json").standardized
    static let owner = String(repeating: "0", count: 32)
    static let start = 1_766_095_200.0

    static func id(_ n: Int) -> UUID {
      UUID(uuidString: "00000000-0000-4000-8000-" + String(format: "%012d", n))!
    }
    static func session(_ n: Int, at: Double = start, _ swings: [Swing]) -> Workout {
      var o = Options()
      o.metric = true
      var w = Workout(.golf, owner: owner, options: o, at: at)
      w.id = id(n * 1000)
      w.localDate = at == start ? "2025-12-18" : "2025-12-15"
      w.timezone = "America/Los_Angeles"
      w.swings = swings.enumerated().map { i, item in
        var s = item
        s.id = id(n * 1000 + i + 1)
        s.time = at + Double(i + 1) * 30
        return s
      }
      w.transition(.reviewing, at: at + 1800)
      w.transition(.completed, at: at + 1810)
      return w
    }
    static func swing(
      _ status: Shot, _ hand: Double?, club: String = "7号铁", rotation: Double? = 21.5
    ) -> Swing {
      var s = Swing(time: 0, club: club, status: status)
      s.hand = hand
      s.rotation = rotation
      return s
    }
    static func full(_ n: Int, _ club: String, _ hand: Double) -> [Swing] {
      (0..<n).map { i in
        var s = swing(.real, hand + Double(i % 3) * 0.25, club: club)
        s.back = 0.75 + Double(i % 2) * 0.0625
        s.down = 0.25
        s.turn = 140 + Double(i % 4)
        s.lost = 0.0625
        s.pulse = 100
        return s
      }
    }
    static var cases: [(name: String, now: Workout, old: Workout?)] {
      let review = [
        swing(.real, 4), swing(.practice, 5), swing(.real, 6), swing(.real, 7), swing(.ignored, 8),
      ]
      return [
        ("击球、试挥、击球、击球、忽略", session(1, review), nil),
        ("最后一次是试挥", session(2, [swing(.real, 6), swing(.practice, 7)]), nil),
        ("最后一次没有读数", session(3, [swing(.real, 6), swing(.real, nil)]), nil),
        ("手工补的球没有读数", session(4, [swing(.real, 6), swing(.real, nil, rotation: nil)]), nil),
        ("读数超出可信范围", session(5, [swing(.real, 0.5), swing(.real, 16)]), nil),
        ("旧版只有球杆和分类", session(6, [swing(.real, nil, rotation: nil), swing(.practice, nil, rotation: nil)]), nil),
        ("两支杆，和上次比", session(7, full(12, "7号铁", 6.5) + full(10, "1号木", 9)),
          session(8, at: start - 3 * 86400, full(11, "7号铁", 6) + full(3, "1号木", 8.5))),
      ]
    }
    static func json(_ w: Workout) throws -> [String: Any] {
      let data = try JSONEncoder().encode(Upload(w, owner: owner))
      return try JSONSerialization.jsonObject(with: data) as? [String: Any] ?? [:]
    }
    static func says(_ w: Workout, _ old: Workout?) -> [String: Any] {
      let r = Report(w, previous: old)
      return [
        "value": r.value, "unit": r.unit, "line": r.line, "bestTitle": r.bestTitle,
        "best": r.best.map { ["label": $0.label, "value": $0.value, "note": $0.note] },
        "items": r.items.map { ["label": $0.label, "value": $0.value] },
        "latest": w.latestHandSpeed ?? "",
        "readings": w.measuredSwings.compactMap(w.handSpeed).count,
        "hands": w.measuredSwings.enumerated().reversed().map { i, s in
          ["label": "\(i + 1) · \(s.club) · \(s.status.rawValue)", "value": w.handSpeed(s) ?? "未测到"]
        },
      ]
    }
    func testAppAndWebsiteAgreeOnTheSameSessions() throws {
      let made: [[String: Any]] = try Self.cases.map { item in
        var one: [String: Any] = [
          "name": item.name, "session": try Self.json(item.now), "says": Self.says(item.now, item.old),
        ]
        if let old = item.old { one["previous"] = try Self.json(old) }
        return one
      }
      if ProcessInfo.processInfo.environment["BUBU_WRITE_FIXTURE"] == "1" {
        let data = try JSONSerialization.data(
          withJSONObject: made, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        try (data + Data("\n".utf8)).write(to: Self.file)
      }
      let kept = try XCTUnwrap(
        JSONSerialization.jsonObject(with: Data(contentsOf: Self.file)) as? [[String: Any]])
      XCTAssertEqual(kept.count, made.count)
      for (a, b) in zip(made, kept) {
        XCTAssertEqual(a as NSDictionary, b as NSDictionary, a["name"] as? String ?? "")
      }
    }
    func testImperialUnitsOnlyChangeTheWords() {
      var w = Self.cases[0].now
      XCTAssertEqual(w.latestHandSpeed, "25.2 公里/时")
      w.options.metric = false
      XCTAssertEqual(w.latestHandSpeed, "15.7 英里/时")
    }
  }
#endif
