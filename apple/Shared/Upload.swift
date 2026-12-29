import Foundation

// Explicit allowlist. Never serialize a Workout directly into an HTTP request.
struct Upload: Encodable {
  var id: UUID, schemaVersion: Int, revision: Int, owner: String, sport: Sport
  var started: Double, ended: Double, active: Double, localDate: String, timezone: String
  var distance: Double?, fastest: Double?, downhill: Double?, lift: Double?
  var area: String?, board: Bool?, runs: [Run]?, attempts: [Attempt]?, sets: [Lift]?,
    swings: [Swing]?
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
    switch sport {
    case .ski:
      runs = w.confirmedRuns.map { item in
        var run = item
        run.averageSpeed = nil
        run.maxSpeed = nil
        run.slope = nil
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
        swing.turn = nil
        swing.hand = nil
        swing.lost = nil
        swing.shape = nil
        swing.pulse = nil
        return swing
      }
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
