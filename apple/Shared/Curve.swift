import Foundation

// What the counting saw, kept beside each ski or climbing record so that a wrong count can be
// explained and counted again. No coordinates and no heart rate. It stays on the watch and iPhone.
struct Curve {
  // `finish` is a tap that closed the open run or climb. `restart` is a start or resume.
  enum Kind: Int { case height, motion, begin, finish, restart }
  struct Point {
    var t: Double, kind: Kind
    // For heights: relative metres, pressure in kPa and GPS speed. Missing ones are not a number.
    var a = Double.nan, b = Double.nan, c = Double.nan
  }
  static let header = 12, size = 20

  static func read(_ url: URL) throws -> [Point] {
    let data = try Data(contentsOf: url)
    guard data.count >= header, data.prefix(4) == Data("BQH1".utf8) else {
      throw CocoaError(.fileReadCorruptFile)
    }
    return data.withUnsafeBytes { raw in
      let start = Double(
        bitPattern: raw.loadUnaligned(fromByteOffset: 4, as: UInt64.self).littleEndian)
      // A last point cut off by a crash is left out.
      return (0..<(data.count - header) / size).compactMap { i in
        let v = (0..<5).map { j in
          let bits = raw.loadUnaligned(fromByteOffset: header + i * size + j * 4, as: UInt32.self)
          return Double(Float(bitPattern: bits.littleEndian))
        }
        guard v[0].isFinite, let kind = Kind(rawValue: Int(exactly: v[1]) ?? -1) else { return nil }
        return Point(t: start + v[0], kind: kind, a: v[2], b: v[3], c: v[4])
      }
    }
  }
  // Runs the counting of this version over an old record.
  static func recount(_ points: [Point], sport: Sport) -> (runs: [Run], climbs: [Climb]) {
    var a = Analysis()
    var climbs = [Climb]()
    for p in points {
      switch p.kind {
      case .height:
        let values = p.b.isFinite ? [p.a, p.b] : [p.a]
        a.height(Sample(p.t, .altitude, values), sport: sport, speed: p.c.isFinite ? p.c : nil)
      case .motion: a.climb.motion(p.t, 1)
      case .begin: a.climb.begin(p.t)
      case .finish:
        a.closeRun()
        if let climb = a.climb.finish(p.t) { a.climbs.append(climb) }
      case .restart:
        a.closeRun()
        climbs = a.climbs
        let runs = a.suggestions
        a = Analysis()
        a.suggestions = runs
        a.climbs = climbs
      }
    }
    a.closeRun()
    return (a.suggestions, a.climbs)
  }
}

final class CurveWriter {
  private let file: FileHandle, start: Double
  private var pending = [Curve.Point]()
  // A record that was interrupted goes on in the same file.
  init(_ url: URL, at now: Double) throws {
    let bytes = (try? FileHandle(forReadingFrom: url).read(upToCount: Curve.header)) ?? Data()
    if bytes.count == Curve.header {
      start = bytes.withUnsafeBytes {
        Double(bitPattern: $0.loadUnaligned(fromByteOffset: 4, as: UInt64.self).littleEndian)
      }
    } else {
      start = now
      var head = Data("BQH1".utf8)
      withUnsafeBytes(of: now.bitPattern.littleEndian) { head.append(contentsOf: $0) }
      try head.write(to: url)
    }
    file = try FileHandle(forWritingTo: url)
    let length = Int(try file.seekToEnd())
    let whole = length - (length - Curve.header) % Curve.size
    try file.truncate(atOffset: UInt64(whole))
    try file.seek(toOffset: UInt64(whole))
  }
  func append(_ points: [Curve.Point]) throws {
    pending += points
    if pending.count >= 30 { try flush() }
  }
  func flush() throws {
    guard !pending.isEmpty else { return }
    var data = Data(capacity: pending.count * Curve.size)
    for p in pending {
      for v in [p.t - start, Double(p.kind.rawValue), p.a, p.b, p.c] {
        withUnsafeBytes(of: Float(v).bitPattern.littleEndian) { data.append(contentsOf: $0) }
      }
    }
    try file.write(contentsOf: data)
    pending.removeAll(keepingCapacity: true)
  }
  func close() throws {
    try flush()
    try file.close()
  }
}
