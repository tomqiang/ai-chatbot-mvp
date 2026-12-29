import Foundation

// The person's own three best swings with one club, and how far a later swing is from them.
struct Template: Codable {
  static let points = 24
  var club: String, swings: [Swing]
  var ready: Bool { swings.count == 3 }
  enum Part: String { case turn = "上杆幅度", tempo = "节奏", force = "发力" }
  // How this swing compares, for showing beside the three. Nil when it was not measured.
  func gaps(_ swing: Swing) -> (turn: Double, tempo: Double)? {
    guard let turn = swing.turn, let tempo = swing.tempo, let t = swings.compactMap(\.turn).mean,
      let r = swings.compactMap(\.tempo).mean
    else { return nil }
    return (turn - t, tempo - r)
  }
  // Keeps the latest three. Only a swing that was measured whole can be one of them.
  mutating func add(_ swing: Swing) {
    guard swing.shape?.count == Self.points, swing.turn != nil, swing.tempo != nil,
      !swings.contains(where: { $0.id == swing.id })
    else { return }
    swings = (swings + [swing]).suffix(3)
  }
  // Nothing while the swing is about as close as the three are to each other. Otherwise the part
  // that is furthest off. The limits are first guesses.
  func drift(_ swing: Swing) -> Part? {
    guard ready, swing.club == club, swing.status == .real else { return nil }
    func off(_ value: Double?, _ key: (Swing) -> Double?, least: Double) -> Double {
      let mine = swings.compactMap(key)
      guard let value, let mean = mine.mean, mean > 0, let low = mine.min(), let high = mine.max()
      else { return 0 }
      return abs(value - mean) / max(mean * least, (high - low) * 1.5)
    }
    let scores: [(Part, Double)] = [
      (.turn, off(swing.turn, \.turn, least: 0.1)), (.tempo, off(swing.tempo, \.tempo, least: 0.2)),
      (.force, shape(swing)),
    ]
    guard let worst = scores.max(by: { $0.1 < $1.1 }), worst.1 > 1 else { return nil }
    return worst.0
  }
  private func shape(_ swing: Swing) -> Double {
    let mine = swings.compactMap(\.shape)
    guard mine.count == 3, let new = swing.shape, new.count == Self.points else { return 0 }
    let mean = (0..<Self.points).map { i in mine.map { $0[i] }.reduce(0, +) / 3 }
    func away(_ x: [Double]) -> Double {
      sqrt(zip(x, mean).reduce(0) { $0 + pow($1.0 - $1.1, 2) } / Double(x.count))
    }
    return away(new) / max(0.12, 2 * (mine.map(away).max() ?? 0))
  }
}

// Whether the swings get less even as the session goes on: the last 15 balls against the first 20.
struct Trend: Codable {
  static let first = 20, last = 15, worse = 1.8
  var tempo: Double?, turn: Double?, pace: Double?, pulse: Double?
  // Usual difference between two backswings in degrees, at the end and at the start.
  var turnEnd: Double? = nil, turnStart: Double? = nil
  var messy: Bool { max(tempo ?? 0, turn ?? 0) >= Self.worse }
  init?(_ swings: [Swing]) {
    let balls = swings.filter { $0.status == .real && $0.rotation != nil }
    guard balls.count >= Self.first + Self.last else { return nil }
    let start = Array(balls.prefix(Self.first))
    let end = Array(balls.suffix(Self.last))
    // Each club has its own usual value, so a change of club is not taken for a change of swing.
    func spread(_ part: [Swing], _ key: (Swing) -> Double?) -> Double? {
      let rest = Dictionary(grouping: part, by: \.club).values.flatMap { group -> [Double] in
        let values = group.compactMap(key)
        guard values.count >= 3, let mean = values.mean, mean > 0 else { return [] }
        let share = sqrt(Double(values.count) / Double(values.count - 1))
        return values.map { ($0 / mean - 1) * share }
      }
      return rest.count >= 10 ? sqrt(rest.reduce(0) { $0 + $1 * $1 } / Double(rest.count)) : nil
    }
    func ratio(_ key: (Swing) -> Double?) -> Double? {
      guard let a = spread(start, key), let b = spread(end, key), a > 0 else { return nil }
      return b / a
    }
    func gap(_ part: [Swing]) -> Double {
      let gaps = zip(part, part.dropFirst()).map { $1.time - $0.time }.sorted()
      return gaps[gaps.count / 2]
    }
    tempo = ratio(\.tempo)
    turn = ratio(\.turn)
    if let a = spread(start, \.turn), let b = spread(end, \.turn),
      let first = start.compactMap(\.turn).mean, let last = end.compactMap(\.turn).mean
    {
      turnStart = a * first
      turnEnd = b * last
    }
    pace = gap(start) > 0 ? gap(end) / gap(start) : nil
    if let a = start.compactMap(\.pulse).mean, let b = end.compactMap(\.pulse).mean {
      pulse = b - a
    }
  }
}
