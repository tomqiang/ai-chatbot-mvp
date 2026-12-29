import Foundation

// Numbers from Apple Health. They stay on the watch and the phone: Upload never includes them.
struct Beat {
  var t: Double, bpm: Double
}
struct Zone: Codable, Equatable {
  var low: Double?, high: Double?
  var seconds: Double
}
struct Pulse: Codable, Equatable {
  var average: Double, maximum: Double
  // Seconds in the two highest zones. Nil when the system gave no zones.
  var hard: Double?
}
// One downhill run as the system measured it. Slope in percent, 100 is 45 degrees.
struct Segment: Codable, Equatable {
  var start: Double, end: Double
  var drop: Double?, average: Double?, maximum: Double?, slope: Double?
}

enum Beats {
  // A reading holds until the next one, but not across a gap.
  static let hold = 15.0
  static func spans(_ beats: [Beat]) -> [(start: Double, end: Double, bpm: Double)] {
    let sorted = beats.filter { $0.bpm > 20 && $0.bpm < 260 }.sorted { $0.t < $1.t }
    return sorted.enumerated().map { i, b in
      (b.t, min(b.t + hold, i + 1 < sorted.count ? sorted[i + 1].t : b.t + 5), b.bpm)
    }
  }
  static func zones(_ beats: [Beat], bounds: [Double]) -> [Zone] {
    let edges = bounds.sorted()
    var zones = (0...edges.count).map { i in
      Zone(
        low: i == 0 ? nil : edges[i - 1], high: i == edges.count ? nil : edges[i], seconds: 0)
    }
    for s in spans(beats) {
      zones[edges.filter { s.bpm >= $0 }.count].seconds += s.end - s.start
    }
    return zones
  }
  static func pulse(_ beats: [Beat], from: Double, to: Double, zones: [Zone]?) -> Pulse? {
    let parts = spans(beats).compactMap { s -> (seconds: Double, bpm: Double)? in
      let seconds = min(s.end, to) - max(s.start, from)
      return seconds > 0 ? (seconds, s.bpm) : nil
    }
    let total = parts.reduce(0) { $0 + $1.seconds }
    guard total > 0, let top = parts.map(\.bpm).max() else { return nil }
    let limit = (zones?.count ?? 0) >= 3 ? zones?.suffix(2).first?.low : nil
    return Pulse(
      average: parts.reduce(0) { $0 + $1.seconds * $1.bpm } / total, maximum: top,
      hard: limit.map { low in parts.filter { $0.bpm >= low }.reduce(0) { $0 + $1.seconds } })
  }
}

// Last night next to the person's own usual. No score and no advice.
struct Recovery: Codable, Equatable {
  var sleep: Double?, usualSleep: Double?
  var resting: Double?, usualResting: Double?
  var hrv: Double?, usualHRV: Double?
  var isEmpty: Bool { sleep == nil && resting == nil && hrv == nil }

  init(
    at now: Double, asleep: [(start: Double, end: Double)], resting: [(t: Double, v: Double)],
    hrv: [(t: Double, v: Double)], calendar: Calendar = .current
  ) {
    // A night runs from noon to noon and belongs to the day the person wakes up.
    func night(_ t: Double) -> Int {
      let day = calendar.startOfDay(for: Date(timeIntervalSince1970: t + 43200))
      return calendar.dateComponents([.day], from: .distantPast, to: day).day ?? 0
    }
    func day(_ t: Double) -> Int { night(t - 43200) }
    let today = day(now)
    var nights = [Int: Double]()
    for s in Self.merged(asleep.filter { $0.end <= now }) {
      nights[night(s.start), default: 0] += s.end - s.start
    }
    sleep = nights[today]
    usualSleep = Self.usual(nights, before: today)
    var rest = [Int: Double]()
    for r in resting.sorted(by: { $0.t < $1.t }) where r.t <= now { rest[day(r.t)] = r.v }
    // The watch writes today's value late in the day, so yesterday's still counts.
    let latest = rest[today] == nil ? today - 1 : today
    self.resting = rest[latest]
    usualResting = Self.usual(rest, before: latest)
    var groups = [Int: [Double]]()
    for r in hrv where r.t <= now { groups[night(r.t), default: []].append(r.v) }
    let means = groups.compactMapValues(\.mean)
    self.hrv = means[today]
    usualHRV = Self.usual(means, before: today)
  }
  // Several sources can report the same hours.
  static func merged(_ parts: [(start: Double, end: Double)]) -> [(start: Double, end: Double)] {
    var out = [(start: Double, end: Double)]()
    for p in parts.filter({ $0.end > $0.start }).sorted(by: { $0.start < $1.start }) {
      if let last = out.last, p.start <= last.end {
        out[out.count - 1].end = max(last.end, p.end)
      } else {
        out.append(p)
      }
    }
    return out
  }
  // The middle of at least three earlier days. The watch itself keeps about a week.
  static func usual(_ days: [Int: Double], before today: Int) -> Double? {
    let old = days.filter { $0.key < today }.values.sorted()
    guard old.count >= 3 else { return nil }
    return (old[(old.count - 1) / 2] + old[old.count / 2]) / 2
  }
}

extension Workout {
  // The system reports speed and slope per run. They go to the run at the same time.
  mutating func matchSegments() {
    guard let segments, !segments.isEmpty else { return }
    for i in runs.indices {
      let run = runs[i]
      let hits = segments.compactMap { s -> (part: Segment, seconds: Double)? in
        let shared = min(run.end, s.end) - max(run.start, s.start)
        let shorter = min(run.end - run.start, s.end - s.start)
        return shorter > 0 && shared >= shorter / 2 ? (s, shared) : nil
      }
      guard !hits.isEmpty else { continue }
      func weighted(_ key: KeyPath<Segment, Double?>) -> Double? {
        let known = hits.compactMap { h in h.part[keyPath: key].map { ($0, h.seconds) } }
        let total = known.reduce(0) { $0 + $1.1 }
        return total > 0 ? known.reduce(0) { $0 + $1.0 * $1.1 } / total : nil
      }
      runs[i].averageSpeed = weighted(\.average) ?? run.averageSpeed
      runs[i].maxSpeed = hits.compactMap(\.part.maximum).max() ?? run.maxSpeed
      runs[i].slope = weighted(\.slope) ?? run.slope
    }
  }
  // Heart rate keeps rising after a short climb, so a climb includes the seconds after it.
  mutating func measure(_ beats: [Beat]) {
    guard !beats.isEmpty else { return }
    var found = [String: Pulse]()
    for run in runs where run.end > run.start {
      found[run.id.uuidString] = Beats.pulse(beats, from: run.start, to: run.end, zones: zones)
    }
    for a in attempts where a.end > a.start {
      found[a.id.uuidString] = Beats.pulse(beats, from: a.start, to: a.end + 15, zones: zones)
    }
    if !found.isEmpty { pulses = found }
  }
}
