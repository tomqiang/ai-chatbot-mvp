import XCTest

#if SWIFT_PACKAGE
  @testable import SportsCore
#endif

final class PhoneIntegrationTests: XCTestCase {
  private var row: SiteRow {
    SiteRow(
      id: "entry", date: "2026-12-28", created: "2026-12-28T10:00:00Z", note: "初始",
      minutes: 15, version: "v1", sessions: [], sport: .strength, title: "卧推", details: [])
  }
  func testMobileHistoryFormatAndNullableFields() throws {
    let page = #"""
      {"owner":"me","snapshot":"v","next":null,"rows":[{"id":"a","date":"2026-12-28","created":"2026-12-28T10:00:00Z","version":"v","note":"","sport":"strength","title":"引体向上","details":[],"sets":[{"reps":8,"weight":null}],"weightUnit":"kg","sessions":[]}]}
      """#
    let result = try JSONDecoder().decode(SitePage.self, from: Data(page.utf8))
    var item = try XCTUnwrap(result.rows.first)
    XCTAssertEqual(item.displayDetails, ["第 1 组 · 自重 · 8 次"])
    let body = try XCTUnwrap(
      JSONSerialization.jsonObject(with: item.editPayload(for: "me")) as? [String: Any])
    XCTAssertEqual(Set(body.keys), ["id", "version", "owner", "note", "minutes", "sets"])
    XCTAssertTrue(body["minutes"] is NSNull)
    let sets = try XCTUnwrap(body["sets"] as? [[String: Any]])
    XCTAssertTrue(sets[0]["weight"] is NSNull)
    XCTAssertEqual(sets[0]["reps"] as? Int, 8)
    item.sessions = [UUID()]
    XCTAssertThrowsError(try item.editPayload(for: "me"))
  }
  func testTimelineShowsEachLinkedWorkoutOnlyOnce() {
    let w = Workout(.strength, at: 100)
    var linked = row
    linked.sessions = [w.id]
    linked.id = "linked"
    let timeline = TimelineEntry.combine([w], [linked, row])
    XCTAssertEqual(timeline.map(\.id), ["site-entry", "watch-" + w.id.uuidString])
    XCTAssertEqual(TimelineEntry.combine([], [linked]).map(\.id), ["site-linked"])
  }
  func testOnlyChangedHistoryIsAskedForAndKeptRowsStay() throws {
    var second = row
    second.id = "second"
    second.version = "0123456789abcdef"
    let asked = try XCTUnwrap(
      JSONSerialization.jsonObject(with: SiteChanges.ask([row, second], owner: "me"))
        as? [String: Any])
    XCTAssertEqual(asked["owner"] as? String, "me")
    XCTAssertEqual(asked["have"] as? [String], ["entry:v1", "second:0123456789ab"])
    let same = #"{"owner":"me","rows":[],"gone":[],"more":false}"#
    var answer = try JSONDecoder().decode(SiteChanges.self, from: Data(same.utf8))
    XCTAssertEqual(answer.applied(to: [row, second]), [row, second])
    var edited = row
    edited.version = "v2"
    edited.note = "网页改过"
    answer = SiteChanges(owner: "me", rows: [edited], gone: ["second", "never seen"], more: true)
    let rows = answer.applied(to: [row, second])
    XCTAssertEqual(rows, [edited])
    // What the phone changed meanwhile is still compared with the website's new version.
    var book = SiteHistory(owner: "me")
    try book.merge([row, second], owner: "me")
    var draft = row
    draft.note = "手机改过"
    try book.edit(draft)
    try book.merge(rows, owner: "me")
    XCTAssertTrue(book.conflicts.contains("entry"))
    XCTAssertEqual(book.visible.map(\.note), ["手机改过"])
  }
  func testHistoryRequiresCorrectAccountAndNoDuplicates() throws {
    var book = SiteHistory(owner: "me")
    try book.merge([row], owner: "me")
    XCTAssertThrowsError(try book.merge([], owner: "other"))
    XCTAssertThrowsError(try book.merge([row, row], owner: "me"))
    XCTAssertEqual(book.visible, [row])
    var linked = row
    linked.sessions = [UUID()]
    XCTAssertThrowsError(try book.edit(linked))
    var invalid = row
    invalid.minutes = -1
    XCTAssertThrowsError(try book.edit(invalid))
    invalid.minutes = 20
    invalid.note = String(repeating: "🧗", count: 151)
    XCTAssertThrowsError(try book.edit(invalid))
  }
  func testOfflineDraftSurvivesReloadAndWebsiteConflict() throws {
    var book = SiteHistory(owner: "me")
    try book.merge([row], owner: "me")
    var draft = row
    draft.note = "手机"
    try book.edit(draft)
    book = try JSONDecoder().decode(SiteHistory.self, from: JSONEncoder().encode(book))
    var web = row
    web.version = "v2"
    web.note = "网页"
    try book.merge([web], owner: "me")
    XCTAssertEqual(book.visible.first?.note, "手机")
    XCTAssertEqual(book.rows.first?.note, "网页")
    XCTAssertTrue(book.conflicts.contains(row.id))
    XCTAssertThrowsError(try book.edit(draft))
    try book.merge([], owner: "me")
    XCTAssertEqual(book.visible, [draft])
    XCTAssertTrue(book.conflicts.contains(row.id))
    web.note = draft.note
    try book.merge([web], owner: "me")
    XCTAssertTrue(book.drafts.isEmpty)
    XCTAssertTrue(book.conflicts.isEmpty)
    try book.merge([], owner: "me")
    XCTAssertTrue(book.visible.isEmpty)
  }
  func testLiveRestPauseAndClose() throws {
    var w = Workout(.strength, owner: "me", at: 100)
    w.options.rest = 60
    w.addSet(110)
    let signal = try XCTUnwrap(TrainingSignal(w, at: 115))
    XCTAssertEqual(signal.start, 100)
    XCTAssertEqual(signal.rest, 170)
    XCTAssertTrue(signal.detail.contains("1 组"))
    XCTAssertFalse(signal.visible(to: "other", at: 116))
    XCTAssertFalse(signal.visible(to: "me", at: 208))
    XCTAssertTrue(signal.visible(to: "me", at: 116))
    w.transition(.paused, at: 120)
    XCTAssertNil(TrainingSignal(w, at: 130)?.rest)
    w.transition(.recording, at: 150)
    XCTAssertEqual(TrainingSignal(w, at: 151)?.start, 130)
    XCTAssertEqual(TrainingSignal(w, at: 171)?.rest, nil)
    XCTAssertTrue(TrainingSignal(w, at: 175, closing: true)?.ended == true)
    w.transition(.paused, at: 176)
    w.transition(.reviewing, at: 177)
    XCTAssertTrue(TrainingSignal(w, at: 180)?.ended == true)
    w.options.lab = true
    XCTAssertNil(TrainingSignal(w, at: 180))
  }
  func testLivePayloadExcludesHealthAndLocation() throws {
    var w = Workout(.golf, at: 10)
    w.pulse = 170
    w.kcal = 99
    w.swings = [Swing(time: 12, club: "7号铁", status: .practice, rotation: 23, hand: 7)]
    let v = try XCTUnwrap(TrainingSignal(w, at: 13))
    XCTAssertTrue(v.detail.contains("试挥"))
    XCTAssertTrue(v.detail.contains("25.2"))
    let json = try XCTUnwrap(
      JSONSerialization.jsonObject(with: JSONEncoder().encode(v)) as? [String: Any])
    XCTAssertTrue(
      Set(json.keys).isSubset(of: [
        "id", "owner", "sport", "time", "start", "paused", "ended", "rest", "title", "detail",
      ]))
  }
  func testSleepMergesSourcesClipsAndSkipsGaps() {
    func interval(_ a: Double, _ b: Double) -> DateInterval {
      DateInterval(start: Date(timeIntervalSince1970: a), end: Date(timeIntervalSince1970: b))
    }
    let intervals = [interval(30, 40), interval(20, 24), interval(0, 23), interval(16, 21)]
    XCTAssertEqual(TimeWindows.covered(intervals, inside: interval(10, 35)), 19)
    XCTAssertNil(TimeWindows.covered(intervals, inside: interval(25, 29)))
  }
  func testSwingFilmTimeAlignmentAndBoundaries() throws {
    var film = SwingFilm(id: UUID(), owner: "me", started: 100, duration: 10)
    var w = Workout(.golf, owner: "me", at: 90)
    w.swings = [
      Swing(time: 99, club: "A", status: .real, rotation: 20),
      Swing(time: 100, club: "A", status: .real, rotation: 20),
      Swing(time: 101, club: "A", status: .real),
      Swing(time: 102, club: "A", status: .ignored, rotation: 21),
      Swing(time: 109.5, club: "A", status: .practice, hand: 7),
      Swing(time: 110, club: "A", status: .real, rotation: 20),
    ]
    XCTAssertTrue(film.clips(for: w).isEmpty)
    w.phase = .completed
    let clips = film.clips(for: w)
    XCTAssertEqual(clips.map(\.number), [2, 3])
    XCTAssertEqual(clips.map(\.hit), [0, 9.5])
    XCTAssertEqual(clips.first?.start, 0)
    XCTAssertEqual(clips.last?.end, 10)
    film.adjustment = 1
    XCTAssertEqual(film.clips(for: w).map(\.hit), [0, 1])
    w.owner = "other"
    XCTAssertTrue(film.clips(for: w).isEmpty)
    w.owner = "me"
    w.options.lab = true
    XCTAssertTrue(film.clips(for: w).isEmpty)
  }
}
