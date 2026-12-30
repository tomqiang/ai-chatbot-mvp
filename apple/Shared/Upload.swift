import Foundation

// Explicit allowlist. Never serialize a Workout directly into an HTTP request.
struct Upload: Encodable {
  var id: UUID, schemaVersion: Int, revision: Int, owner: String, sport: Sport
  var started: Double, ended: Double, active: Double, localDate: String, timezone: String
  var distance: Double?, fastest: Double?, downhill: Double?, lift: Double?
  var area: String?, board: Bool?, runs: [Run]?, attempts: [Attempt]?, sets: [Lift]?,
    swings: [Swing]?
  // From Apple Health and the person's own rating. Summaries only.
  var pulse: Rate?, zones: [Zone]?, pulses: [String: Pulse]?, recovery: Recovery?
  var effort: Int?, trend: Trend?
  struct Rate: Encodable { var average: Double?, maximum: Double? }
  var round: Bool?, course: String?, tee: String?, card: [Score]?
  struct Score: Encodable {
    var hole: Int, par: Int, score: Int?, putts: Int?, fairway: Bool?, penalty: Int?
  }
  init(_ w: Workout, owner: String) throws {
    guard w.owner == owner, !owner.isEmpty, !w.options.lab, w.phase == .completed, let end = w.ended
    else {
      throw CocoaError(.fileReadNoPermission)
    }
    id = w.id
    revision = w.revision
    schemaVersion = w.schemaVersion
    self.owner = owner
    sport = w.sport
    started = w.started
    ended = end
    active = w.active
    localDate = w.localDate
    timezone = w.timezone
    distance = w.distance
    fastest = w.fastest
    if w.average != nil || w.maximum != nil { pulse = Rate(average: w.average, maximum: w.maximum) }
    zones = w.zones
    recovery = w.recovery
    effort = w.effort
    let sent = Set((w.confirmedRuns.map(\.id) + w.attempts.map(\.id)).map(\.uuidString))
    let known = w.pulses?.filter { sent.contains($0.key) } ?? [:]
    pulses = known.isEmpty ? nil : known
    switch sport {
    case .ski:
      runs = w.confirmedRuns.map { item in
        var run = item
        run.dismissed = nil
        return run
      }
      area = w.options.area
      board = w.options.board
      downhill = w.downhill
      lift = w.lift
    case .climb:
      attempts = w.attempts.map { item in
        var a = item
        a.route.holds = []
        // Typed on the watch. The site refuses longer text and the record would never sync.
        a.route.name = a.route.name.cut(48)
        a.route.color = a.route.color?.cut(12)
        return a
      }
    case .strength: sets = w.sets
    case .golf:
      round = w.options.round
      swings = w.swings.filter { $0.status != .ignored }.map { item in
        var swing = item
        swing.shape = nil
        return swing
      }
      if !w.options.round { trend = Trend(w.swings) }
      if w.options.round {
        course = w.options.course?.id
        tee = w.options.tee
        card = try w.card.map { h in
          guard let par = h.par else { throw CocoaError(.coderInvalidValue) }
          return Score(
            hole: h.number, par: par, score: h.score, putts: h.putts, fairway: h.fairway,
            penalty: h.penalty)
        }
      }
    }
  }
}
extension String {
  // The site counts UTF-16 units.
  func cut(_ limit: Int) -> String {
    var s = self
    while s.utf16.count > limit { s.removeLast() }
    return s
  }
}

// What the website says about an upload. `result` is missing in answers from before it existed, and
// a word this version does not know counts as an ordinary answer.
struct UploadReceipt: Decodable {
  var id: UUID, revision: Int, result: String?
  var detailDeleted: Bool { result == Self.deleted }
  static let deleted = "detail-deleted"
  func matches(_ w: Workout) -> Bool { id == w.id && revision == w.revision }
}
// The same word also explains a refusal, when the record was changed after its detail was deleted.
struct UploadRefusal: Decodable {
  var result: String?
  static func detailDeleted(_ body: Data) -> Bool {
    (try? JSONDecoder().decode(Self.self, from: body))?.result == UploadReceipt.deleted
  }
}
// Asks which sessions that were synced earlier have lost their detail since.
struct DetailCheck: Codable {
  var owner: String, check: [UUID]
  static let most = 100
  struct Answer: Decodable { var owner: String, deleted: [UUID] }
  static func batches(_ all: [Workout], owner: String) -> [DetailCheck] {
    let ids = all.filter {
      !owner.isEmpty && $0.owner == owner && !$0.options.lab && $0.siteDeleted != true
        && ($0.delivery == .synced || $0.delivery == .conflict)
    }.map(\.id)
    return stride(from: 0, to: ids.count, by: most).map {
      DetailCheck(owner: owner, check: Array(ids[$0..<min($0 + most, ids.count)]))
    }
  }
}
