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
  func testRatingAfterSavingIsACorrectionAndNeverLosesTheRecord() throws {
    let watch = try temporary(), phone = try temporary()
    var w = Workout(.golf, owner: "a", at: t)
    w.swings = [Swing(time: t + 1, club: "7号铁", status: .real)]
    XCTAssertFalse(w.rate(6), "还没存好不能打分")
    w.transition(.reviewing, at: t + 100)
    w.transition(.completed, at: t + 101)
    try watch.save(w)
    let first = try phone.receive(w)
    XCTAssertFalse(w.rate(0))
    XCTAssertFalse(w.rate(11))
    XCTAssertTrue(w.rate(6))
    XCTAssertFalse(w.rate(6), "同一个分数不再改版本")
    XCTAssertEqual([w.revision, w.effort, w.swings.count], [2, 6, 1])
    XCTAssertEqual(w.delivery, .local)
    try watch.save(w)
    // The receipt of the unrated copy comes late and must not mark the rating as delivered.
    XCTAssertFalse(w.acceptReceipt(.synced, revision: first.revision, owner: "a", linked: false, currentAccount: "a"))
    XCTAssertEqual(w.reach, "手表 ✓ · 等手机连上")
    let second = try phone.receive(w)
    XCTAssertEqual([second.revision, second.effort], [2, 6])
    XCTAssertEqual(try phone.receive(first).effort, 6, "旧版本晚到也不盖掉分数")
    XCTAssertTrue(w.acceptReceipt(.received, revision: 2, owner: "a", linked: false, currentAccount: "a"))
    XCTAssertEqual(w.reach, "手表 ✓ · 手机 ✓")
    XCTAssertEqual(try watch.all().count, 1)
    XCTAssertEqual(try phone.all().count, 1)
    XCTAssertEqual(try Upload(second, owner: "a").effort, 6)
    w.siteDeleted = true
    XCTAssertFalse(w.rate(7), "网站删过的不再改")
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
    var recovered = try XCTUnwrap(disk.recover(for: ""))
    XCTAssertEqual(recovered.phase, .interrupted)
    recovered.transition(.recording, at: t + 7200)
    recovered.tick(t + 7210)
    XCTAssertEqual(recovered.active, 20)
    XCTAssertEqual(try disk.all().count, 3)
  }
  func open(_ owner: String, at: Double, health: Bool = false) -> Workout {
    var o = Options()
    o.health = health
    var w = Workout(.golf, owner: owner, options: o, at: at)
    w.tick(at + 50)
    return w
  }
  func testRecoveryDoesNotOfferAnotherOwnersTraining() throws {
    let disk = try temporary()
    let a = open("A", at: t)
    try disk.save(a)
    var catalog = Catalog()
    catalog.owner = "B"
    try disk.write(catalog, "catalog")
    let current = try disk.read(Catalog.self, "catalog")
    XCTAssertNil(try disk.recover(for: current.owner)?.id, "B 不应恢复 A 的训练")
    XCTAssertNil(try disk.recover(for: "")?.id, "登出后也不应出现")
    XCTAssertEqual(try disk.all().map(\.id), [a.id])
    XCTAssertEqual(try disk.all().first?.phase, .recording, "原件不改")
  }
  func testEachAccountRecoversItsOwnInAnyOrder() throws {
    for (first, second) in [("A", "B"), ("B", "A")] {
      let disk = try temporary()
      let older = open(first, at: t)
      let newer = open(second, at: t + 1000)
      try disk.save(older)
      try disk.save(newer)
      XCTAssertEqual(try disk.recover(for: first)?.id, older.id)
      XCTAssertEqual(try disk.recover(for: second)?.id, newer.id)
      XCTAssertNil(try disk.recover(for: ""))
      XCTAssertNil(try disk.recover(for: "C"))
      // Finishing one must not bring the other account's record up.
      var done = try XCTUnwrap(disk.recover(for: second))
      XCTAssertTrue(done.transition(.reviewing, at: t + 1100))
      XCTAssertTrue(done.transition(.completed, at: t + 1101))
      try disk.save(done)
      XCTAssertNil(try disk.recover(for: second))
      XCTAssertEqual(try disk.unfinished().map(\.id), [older.id])
    }
  }
  func testGuestTrainingStaysGuestAfterSignIn() throws {
    let disk = try temporary()
    let guest = open("", at: t)
    try disk.save(guest)
    for account in ["", "A", "B"] {
      let found = try XCTUnwrap(disk.recover(for: account))
      XCTAssertEqual(found.id, guest.id)
      XCTAssertEqual(found.owner, "")
      XCTAssertNil(found.linkedFromGuest)
    }
    let own = open("A", at: t + 10)
    try disk.save(own)
    XCTAssertEqual(try disk.recover(for: "A")?.id, own.id)
    XCTAssertEqual(try disk.recover(for: "B")?.id, guest.id)
    XCTAssertEqual(try disk.all().filter(\.owner.isEmpty).count, 1)
  }
  func testSetAsideTrainingKeepsActiveTimeWhenItsAccountReturns() throws {
    let disk = try temporary()
    var a = open("A", at: t)
    a.transition(.paused, at: t + 60)
    try disk.save(a)
    XCTAssertNil(try disk.recover(for: "B"))
    var back = try XCTUnwrap(disk.recover(for: "A"))
    XCTAssertEqual(back.phase, .paused)
    XCTAssertEqual(back.active, 60)
    XCTAssertTrue(back.transition(.recording, at: t + 5000))
    XCTAssertTrue(back.transition(.reviewing, at: t + 5030))
    XCTAssertEqual(back.active, 90)
    try disk.save(back)
    // Stopped on the review page: that is where it comes back.
    XCTAssertNil(try disk.recover(for: "B"))
    XCTAssertEqual(try disk.recover(for: "A")?.phase, .reviewing)
  }
  func testHealthWorkoutGoesBackToTheRecordItBeganWith() throws {
    let disk = try temporary()
    let a = open("A", at: t, health: true)
    let b = open("B", at: t + 1000, health: true)
    try disk.save(a)
    try disk.save(b)
    try disk.save(open("B", at: t + 2000))
    XCTAssertEqual(try disk.holder(ofHealthFrom: t + 4)?.id, a.id)
    XCTAssertEqual(try disk.holder(ofHealthFrom: t + 1004)?.id, b.id)
    XCTAssertEqual(try disk.holder(ofHealthFrom: t + 2500)?.id, b.id)
    XCTAssertEqual(try disk.holder(ofHealthFrom: nil)?.id, b.id)
    var closed = b
    closed.healthID = UUID()
    try disk.save(closed)
    XCTAssertEqual(try disk.holder(ofHealthFrom: t + 2500)?.id, a.id)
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
    XCTAssertEqual(try disk.recover(for: "")?.id, open.id)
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
  func testReceiptTellsSavedFromDeletedDetail() throws {
    var w = done()
    func receipt(_ extra: String, revision: Int = 1) throws -> UploadReceipt {
      try JSONDecoder().decode(
        UploadReceipt.self,
        from: Data("{\"id\":\"\(w.id)\",\"revision\":\(revision)\(extra)}".utf8))
    }
    // An older site sends no word, a newer one may send words this version does not know.
    for extra in ["", ",\"result\":\"saved\"", ",\"result\":\"repeated\"", ",\"result\":\"new\""] {
      XCTAssertTrue(try receipt(extra).matches(w))
      XCTAssertFalse(try receipt(extra).detailDeleted)
    }
    let gone = try receipt(",\"result\":\"detail-deleted\"")
    XCTAssertTrue(gone.matches(w) && gone.detailDeleted)
    XCTAssertFalse(try receipt("", revision: 2).matches(w))
    XCTAssertTrue(UploadRefusal.detailDeleted(Data("{\"error\":\"x\",\"result\":\"detail-deleted\"}".utf8)))
    for body in ["{\"error\":\"x\"}", "", "<html>"] {
      XCTAssertFalse(UploadRefusal.detailDeleted(Data(body.utf8)))
    }
    for state in [Delivery.synced, .conflict, .received] {
      w.delivery = state
      w.siteDeleted = true
      for on in [true, false] {
        XCTAssertEqual(Place(w, signedIn: true, syncing: on, online: on), .deleted)
      }
      XCTAssertEqual(w.deliveryText, "网站明细已删除")
      XCTAssertFalse(w.awaitsSite, "不再算待同步")
      w.siteDeleted = nil
      XCTAssertEqual(w.awaitsSite, state != .synced)
    }
    w.siteDeleted = true
    let sent = try JSONEncoder().encode(Upload(w, owner: "a"))
    XCTAssertFalse(String(decoding: sent, as: UTF8.self).contains("siteDeleted"))
  }
  func testRecordsFromBeforeTheDeletedMarkStillOpen() throws {
    var w = done()
    w.delivery = .synced
    var old = try XCTUnwrap(
      JSONSerialization.jsonObject(with: JSONEncoder().encode(w)) as? [String: Any])
    XCTAssertNil(old["siteDeleted"])
    var back = try JSONDecoder().decode(
      Workout.self, from: JSONSerialization.data(withJSONObject: old))
    XCTAssertNil(back.siteDeleted)
    // An older app must still open a record that has the mark: the state itself is one it knows.
    back.siteDeleted = true
    old = try XCTUnwrap(
      JSONSerialization.jsonObject(with: JSONEncoder().encode(back)) as? [String: Any])
    XCTAssertEqual(old["delivery"] as? String, "已同步")
  }
  func testDeletedMarkReachesTheWatchAndSurvivesARepeatedCopy() throws {
    var watch = done()
    let phone = try temporary()
    var copy = try phone.receive(watch)
    copy.delivery = .synced
    copy.siteDeleted = true
    try phone.save(copy)
    XCTAssertEqual(try phone.receive(watch).siteDeleted, true)
    XCTAssertTrue(
      watch.acceptReceipt(.synced, revision: 1, owner: "a", linked: false, currentAccount: "a"))
    XCTAssertNil(watch.siteDeleted)
    XCTAssertFalse(
      watch.acceptReceipt(
        .synced, revision: 1, owner: "b", linked: false, currentAccount: "b", deleted: true))
    XCTAssertNil(watch.siteDeleted)
    XCTAssertTrue(
      watch.acceptReceipt(
        .synced, revision: 1, owner: "a", linked: false, currentAccount: "a", deleted: true))
    XCTAssertEqual(watch.siteDeleted, true)
  }
  func testDeletionIsAskedOnlyForTheAccountsOwnSyncedSessions() {
    func made(_ owner: String, _ state: Delivery, deleted: Bool? = nil) -> Workout {
      var w = done()
      w.owner = owner
      w.delivery = state
      w.siteDeleted = deleted
      return w
    }
    let mine = (0..<150).map { _ in made("a", .synced) } + [made("a", .conflict)]
    let rest = [
      made("a", .received), made("a", .synced, deleted: true), made("b", .synced), made("", .synced),
    ]
    let batches = DetailCheck.batches(mine + rest, owner: "a")
    XCTAssertEqual(batches.map(\.check.count), [100, 51])
    XCTAssertEqual(batches.flatMap(\.check), mine.map(\.id))
    XCTAssertTrue(DetailCheck.batches(mine + rest, owner: "").isEmpty)
    XCTAssertTrue(DetailCheck.batches(rest, owner: "a").isEmpty)
  }
  func testPlaceMovesOnlyWithEvidence() {
    func place(
      _ owner: String, _ state: Delivery, signedIn: Bool = true, syncing: Bool = true,
      online: Bool = true
    ) -> Place {
      var w = done()
      w.owner = owner
      w.delivery = state
      return Place(w, signedIn: signedIn, syncing: syncing, online: online)
    }
    // Sync is on, yet a session recorded without an account has not left this iPhone.
    XCTAssertEqual(place("", .received), .unclaimed)
    XCTAssertEqual(place("", .received, signedIn: false), .signedOut)
    XCTAssertEqual(place("", .received, syncing: false), .off)
    XCTAssertEqual(place("a", .received, syncing: false), .off)
    XCTAssertEqual(place("a", .received), .queued)
    XCTAssertEqual(place("a", .uploading), .uploading)
    for state in [Delivery.received, .uploading, .failed] {
      XCTAssertEqual(place("a", state, online: false), .offline)
    }
    XCTAssertEqual(place("a", .failed), .failed)
    XCTAssertEqual(place("a", .conflict, syncing: false, online: false), .conflict)
    XCTAssertEqual(place("a", .synced, syncing: false, online: false), .saved)
    XCTAssertEqual(Place.allCases.filter(\.needsPerson), [.unclaimed, .failed, .conflict])
    let reached = Place.allCases.filter { $0.title.contains("网站已收到") }
    XCTAssertEqual(reached, [.saved])
    XCTAssertEqual(Set(Place.allCases.map(\.title)).count, Place.allCases.count)
  }
  func testKeepingAGuestRecordLocalCanBeUndone() throws {
    var guest = done()
    guest.owner = ""
    guest.delivery = .received
    let revision = guest.revision
    XCTAssertTrue(guest.keepLocal())
    XCTAssertEqual(guest.revision, revision)
    for (signedIn, syncing) in [(true, true), (true, false), (false, false)] {
      XCTAssertEqual(Place(guest, signedIn: signedIn, syncing: syncing, online: true), .kept)
    }
    let phone = try temporary()
    try phone.save(guest)
    var again = guest
    again.keptLocal = nil
    XCTAssertEqual(try phone.receive(again).keptLocal, true, "手表重传不改本人的决定")
    XCTAssertTrue(guest.linkGuest(to: "a"))
    XCTAssertNil(guest.keptLocal)
    XCTAssertEqual(Place(guest, signedIn: true, syncing: true, online: true), .queued)
    XCTAssertFalse(guest.keepLocal(), "已绑定的不能再改成只留本机")
    var open = Workout(.golf, at: t)
    XCTAssertFalse(open.keepLocal())
  }
  func testRoundWithoutParsSaysWhatIsMissing() {
    var o = Options()
    o.round = true
    var w = Workout(.golf, owner: "a", options: o)
    w.delivery = .failed
    XCTAssertTrue(w.missingPars)
    XCTAssertTrue(Place.failed.note(for: w).contains("标准杆"))
    for i in w.card.indices { w.card[i].par = 4 }
    XCTAssertFalse(w.missingPars)
    XCTAssertFalse(Place.failed.note(for: w).contains("标准杆"))
  }
  func testSiteRowsOfASession() {
    let id = UUID()
    func row(_ name: String, _ sessions: [UUID]) -> SiteRow {
      SiteRow(
        id: name, date: "2026-12-29", created: "2026-12-29T10:00:00Z", note: "", minutes: 10,
        version: "v", sessions: sessions, sport: .ski, title: "滑雪", details: [])
    }
    var book = SiteHistory(owner: "a")
    book.rows = [row("one", [UUID()]), row("two", [UUID(), id]), row("three", [])]
    XCTAssertEqual(book.rows(of: id).map(\.id), ["two"])
    XCTAssertTrue(book.rows(of: UUID()).isEmpty)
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
