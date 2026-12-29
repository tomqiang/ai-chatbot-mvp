import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

final class CoreTests: XCTestCase {
  let t = 1_700_000_000.0
  func temporary() throws -> Store {
    let store = Store(
      root: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
    try store.prepare()
    addTeardownBlock { try? FileManager.default.removeItem(at: store.root) }
    return store
  }
  func done() -> Workout {
    var w = Workout(.ski, owner: "a", at: t)
    w.transition(.reviewing, at: t + 100)
    w.transition(.completed, at: t + 120)
    return w
  }
  func testStateAndPause() {
    var w = Workout(.strength, at: t)
    XCTAssertFalse(w.transition(.recording, at: t))
    w.addSet(t + 1)
    w.addSet(t + 1.3)
    XCTAssertEqual(w.sets.count, 1)
    XCTAssertEqual(w.restUntil, t + 91)
    w.transition(.paused, at: t + 5)
    XCTAssertFalse(w.transition(.paused, at: t + 10))
    XCTAssertEqual(w.duration(t + 100), 5)
    w.transition(.recording, at: t + 100)
    w.transition(.reviewing, at: t + 115)
    XCTAssertEqual(w.active, 20)
    XCTAssertEqual(w.elapsed, 115)
    XCTAssertFalse(w.transition(.recording, at: t + 120))
  }
  func testRecoveryPreservesCheckpointAndMultipleSessions() throws {
    let disk = try temporary()
    try disk.save(done())
    try disk.save(done())
    var w = Workout(.climb, at: t)
    w.tick(t + 10)
    try disk.save(w)
    var recovered = try XCTUnwrap(disk.recover())
    XCTAssertEqual(recovered.phase, .interrupted)
    recovered.transition(.recording, at: t + 7200)
    recovered.tick(t + 7210)
    XCTAssertEqual(recovered.active, 20)
    XCTAssertEqual(try disk.all().count, 3)
  }
  func testUnreadableFileNeverHidesOtherRecords() throws {
    let disk = try temporary()
    var open = Workout(.ski, at: t)
    open.tick(t + 10)
    try disk.save(open)
    try disk.save(done())
    let broken = disk.file(UUID().uuidString + ".workout")
    try Data("{".utf8).write(to: broken)
    XCTAssertEqual(try disk.all().count, 2)
    XCTAssertEqual(try disk.scan().damaged, [broken.lastPathComponent])
    XCTAssertEqual(try disk.recover()?.id, open.id)
    XCTAssertTrue(FileManager.default.fileExists(atPath: broken.path))
  }
  func testRevisionAndIsolation() throws {
    let disk = try temporary()
    let first = done()
    var newer = first
    newer.revision = 2
    try disk.receive(newer)
    XCTAssertEqual(try disk.receive(first).revision, 2)
    newer.owner = "b"
    XCTAssertThrowsError(try disk.receive(newer))
    XCTAssertEqual(try disk.all().count, 1)
  }
  func testGuestRequiresExplicitLinkAndStaleTransferCannotUndoIt() throws {
    let store = try temporary()
    var guest = Workout(.golf, at: t)
    XCTAssertFalse(guest.linkGuest(to: "a"))
    guest.transition(.reviewing, at: t + 10)
    guest.transition(.completed, at: t + 11)
    var phone = try store.receive(guest)
    XCTAssertThrowsError(try Upload(phone, owner: "a"))
    XCTAssertFalse(phone.linkGuest(to: ""))
    XCTAssertTrue(phone.linkGuest(to: "a"))
    XCTAssertFalse(phone.linkGuest(to: "b"))
    XCTAssertEqual(phone.id, guest.id)
    XCTAssertEqual(phone.revision, 2)
    XCTAssertEqual(try Upload(phone, owner: "a").owner, "a")
    XCTAssertThrowsError(try Upload(phone, owner: "b"))
    try store.save(phone)
    XCTAssertEqual(try store.receive(guest).owner, "a")
    XCTAssertEqual(try store.all().count, 1)
    XCTAssertFalse(guest.acceptReceipt(.synced, revision: 2, owner: "a", linked: false, currentAccount: "a"))
    XCTAssertFalse(guest.acceptReceipt(.synced, revision: 2, owner: "a", linked: true, currentAccount: "b"))
    XCTAssertFalse(guest.acceptReceipt(.synced, revision: 1, owner: "a", linked: true, currentAccount: "a"))
    XCTAssertTrue(guest.owner.isEmpty)
    XCTAssertTrue(guest.acceptReceipt(.synced, revision: 2, owner: "a", linked: true, currentAccount: "a"))
    XCTAssertEqual(guest.owner, "a")
    XCTAssertFalse(guest.acceptReceipt(.failed, revision: 3, owner: "b", linked: true, currentAccount: "b"))
    XCTAssertFalse(guest.acceptReceipt(.received, revision: 1, owner: "a", linked: false, currentAccount: "a"))
    XCTAssertEqual(guest.delivery, .synced)
    var lab = done()
    lab.owner = ""
    lab.options.lab = true
    XCTAssertFalse(lab.linkGuest(to: "a"))
  }
  func testSingleSwingSpeedAndMissingSamples() {
    var w = Workout(.golf, at: t)
    let sample = Swing(time: t, club: "7号铁", status: .practice, rotation: 25, hand: 7)
    w.swings = [sample, Swing(time: t+1, club: "7号铁", status: .real, rotation: 20),
      Swing(time: t+2, club: "7号铁", status: .ignored, rotation: 25, hand: 12),
      Swing(time: t+3, club: "7号铁", status: .real)]
    XCTAssertEqual(w.measuredSwings.count, 2)
    XCTAssertEqual(w.latestHandSpeed, "25.2 公里/时")
    XCTAssertNil(w.handSpeed(w.swings[1]))
    XCTAssertNil(w.rhythm("7号铁").hand)
    XCTAssertEqual(w.balls, 2)
    w.options.metric = false
    XCTAssertEqual(w.latestHandSpeed, "15.7 英里/时")
    w.swings[0].status = .ignored
    XCTAssertNil(w.latestHandSpeed)
  }
  func testLateAcknowledgementAndNewCorrection() {
    var w = done()
    w.acknowledge(.synced, revision: 2)
    w.acknowledge(.received, revision: 2)
    w.acknowledge(.failed, revision: 1)
    XCTAssertEqual(w.delivery, .synced)
    w.acknowledge(.conflict, revision: 3)
    w.acknowledge(.synced, revision: 2)
    XCTAssertEqual(w.delivery, .conflict)
  }
  func testPartialScorecardRelativeToKnownPars() {
    var o = Options()
    o.round = true
    var w = Workout(.golf, options: o)
    XCTAssertNil(w.relativeScore)
    w.card[0].score = 4
    XCTAssertNil(w.relativeScore)
    w.card[0].par = 5
    XCTAssertEqual(w.relativeScore, -1)
    w.card[1].par = 4
    XCTAssertEqual(w.relativeScore, -1)
  }
  func testStartDayIsFixed() {
    let d = ISO8601DateFormatter().date(from: "2026-01-03T07:59:58Z")!
    var w = Workout(.ski, at: d.seconds)
    w.tick(d.seconds + 3600)
    XCTAssertEqual(w.localDate, "2026-01-02")
  }
  func testPrivateFieldsNeverUploaded() throws {
    var w = done()
    w.pulse = 123
    w.kcal = 85
    w.healthID = UUID()
    let data = try JSONEncoder().encode(Upload(w, owner: "a"))
    let obj = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    for key in ["healthID", "pulse", "kcal", "options", "gps", "average", "maximum"] {
      XCTAssertNil(obj[key])
    }
    XCTAssertThrowsError(try Upload(w, owner: "b"))
    w.options.lab = true
    XCTAssertThrowsError(try Upload(w, owner: "a"))
  }
  func testNoiseDriftAndMissingSamples() {
    var d = SkiDetector()
    for i in 0...600 {
      XCTAssertNil(d.take(Double(i), 100 + Double(i % 2) * 0.3 - Double(i) * 0.01, speed: nil))
    }
    XCTAssertNil(d.take(800, 0, speed: nil))
    XCTAssertNil(d.end())
  }
  func testTwoRunsShortStopAndLift() {
    var d = SkiDetector()
    var runs = [Run]()
    var heights: [Double] = (0...150).map { 1500 - Double($0) * 2 }
    heights += Array(repeating: 1200.0, count: 12)
    heights += (0...125).map { 1200 + Double($0) * 2 }
    heights += (0...125).map { 1450 - Double($0) * 2 }
    for (i, h) in heights.enumerated() {
      if let r = d.take(Double(i), h, speed: nil) { runs.append(r) }
    }
    if let r = d.end() { runs.append(r) }
    XCTAssertEqual(runs.count, 2)
    XCTAssertEqual(runs.compactMap(\.descent).reduce(0, +), 550, accuracy: 5)
    XCTAssertTrue(runs.allSatisfy(\.confirmed))
    XCTAssertGreaterThan(d.lift, 80)
  }
  func testShortStopAndManualOverlap() throws {
    var d = SkiDetector()
    for i in 0...100 {
      let h = i < 40 ? -i : i < 60 ? -40 : 20 - i
      XCTAssertNil(d.take(Double(i), Double(h), speed: 5))
    }
    let run = try XCTUnwrap(d.end())
    var w = Workout(.ski)
    w.addRun(Run(start: 95, end: 95, level: .green, descent: nil))
    w.addRun(run)
    XCTAssertEqual(w.runs.count, 1)
  }
  func testGPSOutlier() {
    var a = Analysis()
    for (i, x) in [1.0, 34.0, 1.0001].enumerated() {
      a.feed(Sample(Double(i), .gps, [x, 1, 5, 5, 100, 1]), sport: .ski, club: "")
    }
    XCTAssertNil(a.distance)
    XCTAssertNil(a.fastest)
  }
  func testSwingSequenceBothOrientationsAndGaps() {
    for sign in [-1.0, 1.0] {
      for gap in [true, false] {
        var detector = SwingDetector()
        var found = [Swing]()
        for i in 0...150 where !gap || !(65...90).contains(i) {
          let v = i < 20 ? 0.0 : i < 90 ? -2.0 : i < 115 ? Double(i - 89) * 0.45 : 0.0
          if let s = detector.take(
            Sample(Double(i) / 100, .motion, [0.3, 0, 0, v * sign, 0, 0]), club: "7号铁")
          {
            found.append(s)
          }
        }
        XCTAssertEqual(found.count, gap ? 0 : 1)
        if !gap {
          XCTAssertEqual(found.first?.status, .pending)
          XCTAssertNotNil(found.first?.tempo)
        }
      }
    }
  }
  func testUnconfirmedScoreAndWalking() {
    var o = Options()
    o.round = true
    o.section = "后九洞"
    var w = Workout(.golf, options: o)
    XCTAssertEqual(w.card.first?.number, 10)
    XCTAssertNil(w.score)
    w.swings.append(Swing(time: t, club: "推杆", status: .pending))
    XCTAssertNil(w.score)
    XCTAssertEqual(w.balls, 0)
    var d = SwingDetector()
    for i in 0...300 {
      XCTAssertNil(
        d.take(Sample(Double(i) / 100, .motion, [0, 0, 0, sin(Double(i) * 0.2), 0, 0]), club: ""))
    }
  }
  func testChunkIntegrityExportAndReplay() throws {
    let store = try temporary()
    let url = store.file("session.bqs")
    let file = try LabWriter(url)
    for i in 0..<610 { try file.append(Sample(Double(i), .altitude, [2000 - Double(i)])) }
    try file.append(Sample(611, .marker, [], "记录,事件"))
    try file.close()
    let a = try Analysis.replay(url, sport: .ski)
    XCTAssertEqual(a.suggestions.count, 1)
    XCTAssertEqual(a.rates[.altitude]?.count, 610)
    for csv in [true, false] {
      let out = try Lab.export(url, csv: csv)
      XCTAssertTrue(try String(contentsOf: out, encoding: .utf8).contains("记录,事件"))
      try FileManager.default.removeItem(at: out)
    }
    var data = try Data(contentsOf: url)
    data[data.count - 1] ^= 1
    try data.write(to: url)
    XCTAssertThrowsError(try Lab.scan(url) { _ in })
  }
  func testTimestampRates() {
    var rate = Rate()
    for i in 0...100 where i != 50 { rate.take(Double(i) / 100) }
    XCTAssertEqual(rate.missing, 1)
    XCTAssertEqual(rate.hz, 99)
  }
}
