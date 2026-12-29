import Foundation

struct SwingFilm: Codable, Identifiable, Equatable {
  let id: UUID
  let owner: String
  let started: Double
  let duration: Double
  var adjustment = 0.0
  struct Clip: Identifiable {
    let swing: Swing
    let number: Int
    let start, hit, end: Double
    var id: UUID { swing.id }
  }

  func clips(for workout: Workout) -> [Clip] {
    guard workout.sport == .golf, !workout.options.lab, workout.phase == .completed,
      workout.owner == owner || (owner.isEmpty && workout.linkedFromGuest == true),
      duration > 0, duration.isFinite
    else { return [] }
    return workout.measuredSwings.enumerated().compactMap { index, swing in
      let hit = swing.time - started + adjustment
      guard hit >= 0, hit < duration else { return nil }
      return Clip(
        swing: swing, number: index + 1, start: max(0, hit - 2.5),
        hit: hit, end: min(duration, hit + 1.5))
    }
  }
}
