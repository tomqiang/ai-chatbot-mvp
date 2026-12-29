import Foundation

// Counts runs from height alone. A run opens after `minDrop` below the highest point and closes
// after `minRise` above the lowest point, so a rest or a bump on the way down stays in one run.
// Slow pressure changes while standing still are treated as weather, not as movement.
struct SkiDetector {
  struct Thresholds {
    var minDrop = 25.0, minRise = 20.0, slope = 0.3, window = 8.0
    var stillWindow = 60.0, stillRange = 3.0, gap = 30.0, blindGap = 60.0, driftRate = 0.03
    var maxRest = 600.0, maxVerticalSpeed = 30.0
    var carSpeed = 25.0, carSeconds = 60.0, parkedSeconds = 120.0
    var longest = 1500.0, deepest = 800.0
  }
  private typealias Point = (t: Double, h: Double)
  var limits = Thresholds()
  private var last: Point?, recent = [Double](), points = [Point](), offset = 0.0
  // `edge` is the last moment still near the top, so waiting up there is not part of the run.
  private var peak: Point?, bottom: Point?, height: Point?, edge: Point?
  private var fastSince: Double?, slowSince: Double?, beforeFast: Run?
  private(set) var driving = false
  var fast: Bool { fastSince != nil }
  private(set) var open: Run?
  private var speeds = [Double]()
  private var lastBottom: Double?, climbed: Double?
  var state = "信号不足", downhill = 0.0, lift = 0.0, rest = 0.0, ascent = 0.0
  var drop: Double? { open?.descent }
  var time: Double? { open.map { $0.end - $0.start } }

  mutating func end() -> Run? {
    defer {
      open = nil
      peak = nil
      bottom = nil
      height = nil
      last = nil
      recent.removeAll()
      points.removeAll()
      state = "信号不足"
    }
    guard let run = open else { return nil }
    return closing(run)
  }
  // A run counts by itself. It stays open for a yes when it looks more like a road: no lift since
  // the last run, or far longer or deeper than a run. Without GPS a drive home looks like this.
  private mutating func closing(_ run: Run) -> Run {
    var run = paced(run)
    let descent = run.descent ?? 0
    let lifted = climbed.map { $0 >= descent / 2 } ?? true
    run.confirmed = lifted && descent <= limits.deepest && run.end - run.start <= limits.longest
    lastBottom = bottom?.h
    climbed = nil
    return run
  }
  // Speed and slope from GPS, for when the system reports none. Slope needs most of the run.
  private func paced(_ run: Run) -> Run {
    guard let average = speeds.mean, let descent = run.descent else { return run }
    var run = run
    run.averageSpeed = average
    run.maxSpeed = speeds.max()
    let seconds = run.end - run.start
    let length = average * seconds
    if Double(speeds.count) > seconds / 2, length > descent * 1.05 {
      run.slope = 100 * descent / sqrt(length * length - descent * descent)
    }
    return run
  }
  mutating func take(_ t: Double, _ value: Double, speed: Double?) -> Run? {
    guard t.isFinite, value.isFinite else { return nil }
    if let last {
      guard t > last.t, abs(value - last.h) <= limits.maxVerticalSpeed * max(t - last.t, 1)
      else { return nil }
    }
    let dt = last.map { t - $0.t } ?? 0
    last = (t, value)
    let closed = driver(t, speed)
    if dt > limits.gap {
      recent.removeAll()
      points.removeAll()
    }
    recent = (recent + [value]).suffix(3)
    let raw = recent.sorted()[recent.count / 2]
    points.append((t, raw))
    points.removeAll { t - $0.t > limits.stillWindow }
    let previous = height
    // Weather: a whole still window, or a gap whose average change is slower than any lift.
    if let previous {
      let change = raw - offset - previous.h
      if dt > limits.gap ? abs(change) / dt < limits.driftRate : still(t) { offset += change }
    }
    let now = Point(t, raw - offset)
    height = now
    classify(t, dt, speed)
    guard !driving else { return closed }
    guard let top = peak, let low = bottom, let previous else {
      peak = now
      bottom = now
      return closed
    }
    if var run = open {
      if now.h < low.h {
        bottom = now
        run.end = t
        run.descent = top.h - now.h
        open = run
        if let speed { speeds.append(speed) }
      } else if now.h - low.h >= limits.minRise || t - low.t > limits.maxRest {
        open = nil
        let done = closing(run)
        peak = now
        bottom = now
        return done
      }
      return closed
    }
    // Nothing is known about a descent that happened entirely without samples.
    if now.h >= top.h || (dt > limits.blindGap && now.h < previous.h) {
      peak = now
      bottom = now
      edge = now
    } else {
      if now.h < low.h { bottom = now }
      if now.h >= top.h - 3 { edge = now }
      if top.h - now.h >= limits.minDrop {
        speeds.removeAll()
        climbed = lastBottom.map { top.h - $0 }
        open = Run(
          start: max(top.t, edge?.t ?? top.t), end: t, level: .unknown, descent: top.h - now.h,
          origin: .estimated, confirmed: false)
      }
    }
    return closed
  }
  private func still(_ t: Double) -> Bool {
    guard let first = points.first, t - first.t >= limits.stillWindow * 0.9 else { return false }
    let h = points.map(\.h)
    return (h.max() ?? 0) - (h.min() ?? 0) < limits.stillRange
  }
  // Forgetting to stop before driving home must not add a run. Needs GPS speed.
  private mutating func driver(_ t: Double, _ speed: Double?) -> Run? {
    guard let speed else { return nil }
    if speed >= limits.carSpeed {
      if fastSince == nil { beforeFast = open }
      let since = fastSince ?? t
      fastSince = since
      slowSince = nil
      guard !driving, t - since >= limits.carSeconds else { return nil }
      driving = true
      open = nil
      guard let run = beforeFast else { return nil }
      return closing(run)
    }
    fastSince = nil
    guard driving else { return nil }
    let since = slowSince ?? t
    slowSince = since
    if t - since >= limits.parkedSeconds {
      driving = false
      slowSince = nil
      peak = nil
      bottom = nil
    }
    return nil
  }
  // Only for the live label and the time totals. It never opens or closes a run.
  private mutating func classify(_ t: Double, _ dt: Double, _ speed: Double?) {
    guard !driving else {
      state = "移动中"
      return
    }
    guard dt <= limits.gap, let base = points.first(where: { t - $0.t <= limits.window }),
      let now = points.last, t - base.t >= 4
    else {
      state = "信号不足"
      return
    }
    let velocity = (now.h - base.h) / (t - base.t)
    if velocity < -limits.slope {
      state = "下滑中"
      downhill += dt
    } else if velocity > limits.slope {
      state = "疑似缆车"
      lift += dt
      ascent += velocity * dt
    } else if (speed ?? 0) > 1 {
      state = "移动中"
    } else {
      state = "停留"
      rest += dt
    }
  }
}

struct Climb {
  var start: Double, end: Double, height: Double?
}

// Watches wrist height for one climb at a time. A climb starts by hand, or by itself once the wrist
// is higher than an arm can reach from the floor. It lands when the wrist is back near the floor.
struct ClimbDetector {
  struct Thresholds {
    var rise = 1.6, shown = 1.2, floor = 0.8, landing = 3, gap = 5.0, longest = 240.0
    var memory = 40, sameFloor = 60.0, sameRange = 0.9
  }
  private typealias Point = (t: Double, h: Double)
  var limits = Thresholds()
  var auto = true
  private var recent = [Double](), floor = [Point](), high = [Point](), motions = [Bool]()
  private var base: Double?, peak: Double?, last: Double?, landed: Double?
  private var rising = 0, moving = 0, manual = false, valid = true
  private(set) var motionTime = -Double.infinity
  private(set) var start: Double?
  var active: Bool { start != nil }
  var height: Double? {
    guard valid, let peak, let base, peak - base >= limits.shown, rising >= 3, moving >= 2 else {
      return nil
    }
    return peak - base
  }
  mutating func motion(_ t: Double, _ a: Double) { if a > 0.12 { motionTime = t } }
  mutating func begin(_ t: Double) {
    clear()
    start = t
    manual = true
    // Raising the wrist to tap moves it by over half a metre, so only the latest two count.
    let now = recent.suffix(2)
    base = recent.count >= 3 && (now.max()! - now.min()!) < 0.3 ? Array(now).mean : nil
    peak = base
  }
  // The person says it is over. Whatever was measured so far goes with it.
  mutating func finish(_ t: Double) -> Climb? {
    defer { clear() }
    return start.map { Climb(start: $0, end: max($0, landed ?? t), height: height) }
  }
  private mutating func clear() {
    start = nil
    base = nil
    peak = nil
    landed = nil
    rising = 0
    moving = 0
    manual = false
    valid = true
    floor.removeAll()
    high.removeAll()
  }
  mutating func take(_ t: Double, _ h: Double) -> Climb? {
    guard h.isFinite, t > (last ?? -Double.infinity) else { return nil }
    if let last, t - last > limits.gap {
      valid = false
      recent.removeAll()
      floor.removeAll()
      motions.removeAll()
      if start == nil { valid = true }
      if !manual && t - last > limits.sameFloor { clear() }
    }
    last = t
    recent = (recent + [h]).suffix(4)
    let busy = abs(t - motionTime) < 1.5
    motions = (motions + [busy]).suffix(6)
    let now = recent.suffix(2).reduce(0, +) / Double(min(2, recent.count))
    guard let start else {
      idle(t, now)
      return nil
    }
    guard let base, let top = peak else { return nil }
    // Too long for a steady baseline. Keep what was measured, a late tap must not erase it.
    guard t - start < limits.longest else {
      if !manual { clear() }
      return nil
    }
    if now > top + 0.08 {
      rising += 1
      peak = now
    }
    if busy { moving += 1 }
    if now - base > 9 { valid = false }
    guard auto else { return nil }
    if (peak ?? now) - base >= limits.rise && now - base < limits.floor {
      landed = landed ?? t
      high.removeAll()
      if t - (landed ?? t) >= Double(limits.landing - 1) { return finish(t) }
      return nil
    }
    landed = nil
    // A minute at one height is another floor of the building, not a climb.
    high.append((t, now))
    high.removeAll { t - $0.t > limits.sameFloor }
    if !manual, let first = high.first, t - first.t >= limits.sameFloor * 0.95 {
      let h = high.map(\.h)
      if (h.max() ?? 0) - (h.min() ?? 0) < limits.sameRange { clear() }
    }
    return nil
  }
  private mutating func idle(_ t: Double, _ now: Double) {
    guard auto else { return }
    floor = (floor + [(t, now)]).suffix(limits.memory)
    let sorted = floor.map(\.h).sorted()
    let low = sorted[sorted.count / 4]
    guard now - low >= limits.rise, motions.filter({ $0 }).count >= 3 else { return }
    let left = floor.last { $0.h < low + 0.4 }?.t ?? t
    clear()
    start = left
    base = low
    peak = now
    rising = 3
    moving = 2
  }
}

// Finds a swing from wrist rotation, then looks for the jolt of the ball at the fastest moment.
// On the range (`counting`) a swing is a ball by itself. All limits are first guesses.
struct SwingDetector {
  struct Thresholds {
    // Radians a second. A full swing peaks near 28 at the wrist, a chip far lower.
    var least = 6.0, sure = 12.0
    // g. Below `contact` a small movement is not a ball. A full swing whose jolt is under
    // `light` of the usual one is taken for a practice swing, once enough balls are known.
    var contact = 1.5, light = 0.35, lightOther = 0.2, known = 5
    var wait = 2.5
  }
  private struct Point {
    let t: Double, x: Double, y: Double, z: Double, a: Double
    var v = [Double]()
    var speed: Double { sqrt(x * x + y * y + z * z) }
    func dot(_ p: Self) -> Double { x * p.x + y * p.y + z * p.z }
  }
  var limits = Thresholds()
  var counting = false
  private var buffer = [Point](), lastEvent = -Double.infinity
  // Acceleration around each swing: from the fast sensor when it runs, else from device motion.
  private var fast = [(t: Double, a: Double)](), slow = [(t: Double, a: Double)]()
  private var held: Swing?, usual = [String: [Double]]()
  mutating func take(_ s: Sample, club: String) -> Swing? {
    if s.kind == .acceleration, s.values.count >= 3 {
      if counting { Self.keep(&fast, s) }
      return settle(s.t)
    }
    guard s.kind == .motion, s.values.count >= 6 else { return nil }
    if counting { Self.keep(&slow, s) }
    let found = swing(s, club: club)
    guard counting else { return found }
    let done = settle(s.t)
    if let found {
      // Two swings are never this close, so the held one is settled first.
      let earlier = done ?? end()
      held = found
      return earlier
    }
    return done
  }
  // The end of a session must not lose the last ball.
  mutating func end() -> Swing? {
    guard let swing = held else { return nil }
    held = nil
    return judge(swing)
  }
  private static func keep(_ list: inout [(t: Double, a: Double)], _ s: Sample) {
    let v = s.values
    list.append((s.t, sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])))
    // Trimmed in blocks: at 800 readings a second a trim on every one would cost too much.
    if let first = list.first, s.t - first.t > 8 { list.removeAll { s.t - $0.t > 5 } }
  }
  private mutating func settle(_ t: Double) -> Swing? {
    guard let swing = held else { return nil }
    // Fast readings come in batches of a second, so give them time to arrive.
    guard (fast.last?.t ?? 0) > swing.time + 0.15 || t > swing.time + limits.wait else {
      return nil
    }
    held = nil
    return judge(swing)
  }
  // How far one reading stands out from its neighbours within 15 ms. The swing itself is smooth.
  private static func jolt(_ list: [(t: Double, a: Double)], at t: Double) -> Double? {
    let near = list.filter { abs($0.t - t) < 0.12 }
    guard near.count >= 8 else { return nil }
    var best = 0.0
    for (i, p) in near.enumerated() where abs(p.t - t) < 0.09 {
      var sum = 0.0
      var n = 0.0
      var j = i - 1
      while j >= 0, p.t - near[j].t <= 0.0155 {
        sum += near[j].a
        n += 1
        j -= 1
      }
      j = i + 1
      while j < near.count, near[j].t - p.t <= 0.0155 {
        sum += near[j].a
        n += 1
        j += 1
      }
      if n >= 2 { best = max(best, abs(p.a - sum / n)) }
    }
    return best
  }
  private mutating func judge(_ swing: Swing) -> Swing {
    var swing = swing
    let sharp = Self.jolt(fast, at: swing.time)
    guard let jolt = sharp ?? Self.jolt(slow, at: swing.time) else {
      swing.status = (swing.rotation ?? 0) >= limits.sure ? .real : .practice
      return swing
    }
    // A driver off a tee is felt less than an iron, so each club is compared with itself first.
    let source = sharp != nil ? "fast " : "slow "
    let same = usual[source + swing.club] ?? []
    let every = usual.filter { $0.key.hasPrefix(source) }.flatMap(\.value)
    func middle(_ list: [Double]) -> Double { list.sorted()[list.count / 2] }
    let floor =
      same.count >= limits.known
      ? middle(same) * limits.light
      : every.count >= limits.known ? middle(every) * limits.lightOther : 0
    if (swing.rotation ?? 0) < limits.sure {
      swing.status = jolt >= limits.contact ? .real : .practice
    } else {
      swing.status = jolt < floor ? .practice : .real
      if jolt >= floor { usual[source + swing.club] = (same + [jolt]).suffix(30) }
    }
    return swing
  }
  private mutating func swing(_ s: Sample, club: String) -> Swing? {
    let v = s.values
    let p = Point(
      t: s.t, x: v[3], y: v[4], z: v[5], a: sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]), v: v)
    if let last = buffer.last {
      guard p.t > last.t else { return nil }
      if p.t - last.t > 0.09 { buffer.removeAll() }
    }
    buffer.append(p)
    buffer.removeAll { p.t - $0.t > 3.2 }
    guard p.t - lastEvent > 1.4, buffer.count >= 15,
      let hit = buffer.max(by: { $0.speed < $1.speed }), hit.speed >= limits.least,
      // A full swing is still turning well after the ball, so the end is relative to its peak.
      p.speed < max(3, hit.speed * 0.25), (0.12...1.2).contains(p.t - hit.t),
      let reverse = buffer.last(where: { $0.t < hit.t && $0.dot(hit) < -0.4 * hit.speed }),
      let begin = Self.takeaway(buffer, hit: hit, top: reverse),
      reverse.t - begin.t > 0.18, hit.t - reverse.t < 0.65
    else { return nil }
    let back = reverse.t - begin.t
    let down = hit.t - reverse.t
    let credible = (0.32...1.6).contains(back) && (0.09...0.55).contains(down)
    lastEvent = hit.t
    let peak = buffer.map(\.a).max()
    var swing = Swing(
      time: hit.t, club: club, status: .pending, back: credible ? back : nil,
      down: credible ? down : nil, rotation: hit.speed, acceleration: peak)
    if credible {
      swing.turn = Self.turn(buffer.filter { $0.t >= begin.t - 0.2 && $0.t <= reverse.t })
      let way = buffer.filter { $0.t >= reverse.t && $0.t <= hit.t }
      swing.hand = Self.hand(way)
      swing.lost = Self.lost(way)
      swing.shape = Self.shape(buffer.filter { $0.t >= begin.t && $0.t <= hit.t }, hit)
    }
    buffer.removeAll()
    return swing
  }
  // Back from the top while the wrist keeps turning the same way, so a waggle is not included.
  private static func takeaway(_ list: [Point], hit: Point, top: Point) -> Point? {
    var first: Point?
    for p in list.reversed() where p.t < top.t {
      if p.dot(hit) < -1.2 * hit.speed { first = p }
      if top.t - p.t > 0.1, let first, first.t - p.t > 0.12 { break }
    }
    return first
  }
  // How far the wrist turned on the way back, in degrees. It is not the angle of the club.
  private static func turn(_ list: [Point]) -> Double? {
    var sum = 0.0
    for (a, b) in zip(list, list.dropFirst()) {
      guard b.t - a.t < 0.06 else { return nil }
      if b.speed > 0.6 { sum += (a.speed + b.speed) / 2 * (b.t - a.t) }
    }
    return sum > 0 ? sum * 180 / .pi : nil
  }
  // Speed of the wrist on the way down, metres a second, from standing still at the top. An
  // estimate: nothing when a sensor hit its limit or readings are missing.
  private static func hand(_ list: [Point]) -> Double? {
    guard list.count >= 8, list.allSatisfy({ $0.v.count >= 13 }) else { return nil }
    var v = [0.0, 0, 0]
    var best = 0.0
    var before: (t: Double, a: [Double])?
    for p in list {
      let raw = p.v
      guard (0..<3).allSatisfy({ abs(raw[$0] + raw[$0 + 6]) < 15.5 && abs(raw[$0 + 3]) < 34.5 })
      else { return nil }
      let a = level(Array(raw[0..<3]), raw).map { $0 * 9.80665 }
      if let before {
        let dt = p.t - before.t
        guard dt < 0.03 else { return nil }
        for i in 0..<3 { v[i] += (before.a[i] + a[i]) / 2 * dt }
        best = max(best, sqrt(v.reduce(0) { $0 + $1 * $1 }))
      }
      before = (p.t, a)
    }
    return (1...15).contains(best) ? best : nil
  }
  private static func lost(_ list: [Point]) -> Double? {
    guard list.count >= 10 else { return nil }
    // Thirty milliseconds of smoothing, so that sensor noise is not taken for a broken push.
    let smooth = list.map { p in list.filter { abs($0.t - p.t) <= 0.0155 }.map(\.speed).mean ?? 0 }
    let steps = zip(smooth, smooth.dropFirst()).map { $1 - $0 }
    let up = steps.filter { $0 > 0 }.reduce(0, +)
    let down = steps.filter { $0 < 0 }.reduce(0, -)
    return up > 0 ? min(1, down / up) : nil
  }
  // Turning speed at equal steps of time, as a share of the fastest. Going back is negative.
  private static func shape(_ list: [Point], _ hit: Point) -> [Double]? {
    guard let first = list.first, list.count >= 40 else { return nil }
    return (0..<Template.points).map { i in
      let t = first.t + (hit.t - first.t) * Double(i) / Double(Template.points - 1)
      let p = list.min { abs($0.t - t) < abs($1.t - t) } ?? first
      return (p.dot(hit) / (hit.speed * hit.speed) * 1000).rounded() / 1000
    }
  }
  // From the axes of the watch to axes that stay put. Gravity shows which way the turn goes.
  private static func level(_ a: [Double], _ raw: [Double]) -> [Double] {
    func rotate(_ v: [Double], _ sign: Double) -> [Double] {
      let x = raw[9] * sign
      let y = raw[10] * sign
      let z = raw[11] * sign
      let w = raw[12]
      let u = [
        2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0]),
      ]
      return [
        v[0] + w * u[0] + y * u[2] - z * u[1], v[1] + w * u[1] + z * u[0] - x * u[2],
        v[2] + w * u[2] + x * u[1] - y * u[0],
      ]
    }
    let down = Array(raw[6..<9])
    return rotate(a, rotate(down, 1)[2] <= rotate(down, -1)[2] ? 1 : -1)
  }
}

struct Analysis {
  var ski = SkiDetector(), climb = ClimbDetector(), golf = SwingDetector()
  var latest = [Sample.Kind: Sample](), rates = [Sample.Kind: Rate]()
  var suggestions = [Run](), candidates = [Swing](), climbs = [Climb]()
  var distance: Double?, fastest: Double?, speed: Double?
  // For the height curve. Emptied every second.
  var trace = [Curve.Point]()
  private var held = (distance: 0.0, speed: 0.0), noted = -Double.infinity
  mutating func feed(_ s: Sample, sport: Sport, club: String) {
    defer { latest[s.kind] = s }
    rates[s.kind, default: Rate()].take(s.t)
    switch s.kind {
    case .gps where s.values.count >= 6:
      let v = s.values
      guard (0...30).contains(v[2]) else {
        speed = nil
        return
      }
      speed = (0...50).contains(v[4]) ? v[4] : nil
      // Car speed is held back until it is clear that it was not a car.
      let doubt = sport == .ski && (ski.driving || (speed ?? 0) >= ski.limits.carSpeed)
      if ski.driving { held = (0, 0) }
      if !doubt, held.speed > 0, !ski.fast {
        fastest = max(fastest ?? 0, held.speed)
        distance = (distance ?? 0) + held.distance
        held = (0, 0)
      }
      if let speed {
        if doubt { held.speed = max(held.speed, speed) } else { fastest = max(fastest ?? 0, speed) }
      }
      if let old = latest[.gps], old.values.count >= 6, (0...30).contains(old.values[2]) {
        let dt = s.t - old.t
        let delta =
          hypot(v[0] - old.values[0], (v[1] - old.values[1]) * cos(v[0] * Double.pi / 180)) * 111195
        if dt > 0 && dt < 30 && delta / dt < 50 && delta > 2 {
          if doubt { held.distance += delta } else { distance = (distance ?? 0) + delta }
        }
      }
    case .altitude where !s.values.isEmpty:
      height(s, sport: sport, speed: abs(s.t - (latest[.gps]?.t ?? -.infinity)) < 5 ? speed : nil)
    case .acceleration where s.values.count >= 3:
      if sport == .golf, let swing = golf.take(s, club: club) { candidates.append(swing) }
    case .motion where s.values.count >= 6:
      if sport == .climb { climb.motion(s.t, sqrt(s.values.prefix(3).reduce(0) { $0 + $1 * $1 })) }
      if sport == .golf, let swing = golf.take(s, club: club) { candidates.append(swing) }
    default: break
    }
  }
  mutating func height(_ s: Sample, sport: Sport, speed: Double?) {
    if sport == .climb, climb.motionTime != noted {
      noted = climb.motionTime
      trace.append(Curve.Point(t: noted, kind: .motion))
    }
    trace.append(
      Curve.Point(
        t: s.t, kind: .height, a: s.values[0], b: s.values.count > 1 ? s.values[1] : .nan,
        c: speed ?? .nan))
    if sport == .ski, let run = ski.take(s.t, Self.height(s), speed: speed) {
      suggestions.append(run)
    }
    if sport == .climb, let done = climb.take(s.t, s.values[0]) { climbs.append(done) }
  }
  mutating func closeRun() { if let run = ski.end() { suggestions.append(run) } }
  // Relative height can restart during a workout. Pressure in kPa, when recorded, does not.
  static func height(_ s: Sample) -> Double {
    guard s.values.count > 1, (30...120).contains(s.values[1]) else { return s.values[0] }
    return 44330 * (1 - pow(s.values[1] / 101.325, 1 / 5.255))
  }
  static func replay(_ url: URL, sport: Sport) throws -> Analysis {
    var a = Analysis()
    a.golf.counting = true
    try Lab.scan(url) { s in
      if s.kind == .marker && s.label == "开始尝试" { a.climb.begin(s.t) }
      a.feed(s, sport: sport, club: "未知球杆")
    }
    if let run = a.ski.end() { a.suggestions.append(run) }
    if let swing = a.golf.end() { a.candidates.append(swing) }
    return a
  }
}
