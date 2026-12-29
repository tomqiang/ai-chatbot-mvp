import Foundation

// Ephemeral watch-to-phone status. Never carry health, location or sensor samples here.
struct TrainingSignal: Codable, Equatable {
  let id: UUID
  let owner: String
  let sport: Sport
  let time: Double
  let start: Double
  let paused: Bool
  let ended: Bool
  let rest: Double?
  let title: String
  let detail: String

  init?(_ w: Workout, at now: Double, closing: Bool = false) {
    guard !w.options.lab else { return nil }
    id = w.id
    owner = w.owner
    sport = w.sport
    time = now
    start = now - w.duration(now)
    paused = w.phase != .recording
    ended = closing || w.phase == .completed || w.phase == .reviewing
    rest = paused || closing ? nil : w.restUntil.flatMap { $0 > now ? $0 : nil }
    let o = w.options
    if w.sport == .strength {
      title = o.exercise
      let weight = o.bodyweight ? "自重" : String(format: "%g %@", o.weight, o.unit)
      detail = "已完成 \(w.sets.count) 组 · 下一组 \(weight) × \(o.reps)"
    } else if w.sport == .golf && !o.round {
      title = "\(o.club) · \(w.balls) 球"
      detail =
        w.measuredSwings.last.map {
          ($0.status == .practice ? "试挥" : "击球") + " · "
            + (w.handSpeed($0).map { "手速约 " + $0 } ?? "手速未测到")
        } ?? "等待挥杆"
    } else {
      title = w.sport.title
      detail = w.headline
    }
  }

  func visible(to account: String, at now: Double) -> Bool {
    !ended && owner == account && (-10...90).contains(now - time)
  }
}
