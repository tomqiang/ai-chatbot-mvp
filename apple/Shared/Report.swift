import Foundation

let speedScale = (metric: 3.6, imperial: 2.23694)
extension Workout {
  func pace(_ metresPerSecond: Double?) -> String? {
    metresPerSecond.map {
      String(format: "%.0f", $0 * (options.metric ? speedScale.metric : speedScale.imperial))
    }
  }
  // A single estimate may be available long before a reliable same-club average.
  var measuredSwings: [Swing] {
    swings.filter { $0.status != .ignored && ($0.rotation != nil || $0.hand != nil) }
  }
  func handSpeedValue(_ swing: Swing) -> String? {
    guard swing.status != .ignored, let v = swing.hand, v.isFinite, (1...15).contains(v) else { return nil }
    return String(format: "%.1f", v * (options.metric ? speedScale.metric : speedScale.imperial))
  }
  func handSpeed(_ swing: Swing) -> String? {
    handSpeedValue(swing).map { $0 + " " + paceUnit }
  }
  var latestHandSpeed: String? {
    measuredSwings.reversed().lazy.compactMap { handSpeed($0) }.first
  }
  func whole(_ m: Double?) -> String {
    guard let m else { return "—" }
    return options.metric ? String(format: "%.0f 米", m) : String(format: "%.0f 英尺", m / 0.3048)
  }
  var paceUnit: String { options.metric ? "公里/时" : "英里/时" }
  var previousKey: String { sport.rawValue + (options.round ? "round" : "") }
  // The person's word for the number, in the four groups that Apple uses.
  static func effortWord(_ n: Int) -> String {
    n <= 3 ? "轻松" : n <= 6 ? "适中" : n <= 8 ? "吃力" : "拼尽全力"
  }
  // The club with the most balls.
  var mainClub: String? {
    let clubs = Dictionary(grouping: swings.filter { $0.status == .real }, by: \.club)
    return clubs.max { ($0.value.count, $1.key) < ($1.value.count, $0.key) }?.key
  }
  // One ball too many. A ball that was added by hand goes, a measured one is only set aside.
  mutating func takeBall() {
    guard let i = swings.lastIndex(where: { $0.status == .real }) else { return }
    if swings[i].rotation == nil { swings.remove(at: i) } else { swings[i].status = .ignored }
  }
  // Picks a swing as one of the best three with its club.
  mutating func praise(_ swing: Swing) {
    var best = options.best?[swing.club] ?? Template(club: swing.club, swings: [])
    best.add(swing)
    options.best = (options.best ?? [:]).merging([swing.club: best]) { _, new in new }
  }
  // A first limit for the backswing: a little above the person's own usual, never a made-up angle.
  func suggestedLimit(_ club: String) -> Double? {
    let best = options.best?[club]?.swings.compactMap(\.turn) ?? []
    let recent = swings.filter { $0.club == club && $0.status == .real }.compactMap(\.turn)
      .suffix(10)
    guard let mean = best.count == 3 ? best.mean : recent.count >= 3 ? Array(recent).mean : nil
    else { return nil }
    return (mean + 5).rounded()
  }
}

// What the detail page says about one session, in words. The phone only draws it.
struct Report {
  struct Fact: Equatable { var label: String, value: String, note: String }
  struct Row: Equatable { var label: String, value: String }
  var value = "", unit = "", line = ""
  var bestTitle = "", best = [Fact]()
  var tired = [Row](), items = [Row](), itemsTitle = "", messy = [Row]()

  init(_ w: Workout, previous: Workout?) {
    // The other person's or another mode's session is not "last time".
    let old = previous?.previousKey == w.previousKey ? previous : nil
    switch w.sport {
    case .ski: ski(w, old)
    case .climb: climb(w, old)
    case .golf: golf(w, old)
    case .strength:
      value = "\(w.sets.count)"
      unit = "组"
      line = Self.more(w.sets.count, old?.sets.count, "组")
    }
    if let n = w.effort { tired.append(Row(label: "你打的分", value: "\(n) \(Workout.effortWord(n))")) }
    if let a = w.average { tired.append(Row(label: "平均心率", value: Self.usual(a, old?.average, "上次"))) }
    if let r = w.recovery {
      if let v = r.resting {
        tired.append(Row(label: "静息心率", value: Self.usual(v, r.usualResting, "平时")))
      }
      if let v = r.hrv { tired.append(Row(label: "心率变异", value: Self.usual(v, r.usualHRV, "平时"))) }
    }
  }
  private mutating func ski(_ w: Workout, _ old: Workout?) {
    let runs = w.confirmedRuns
    value = "\(runs.count)"
    unit = "趟"
    line = [
      w.vertical.map { "落差 " + w.whole($0) }, Self.more(runs.count, old?.confirmedRuns.count, "趟"),
    ].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: "，")
    func top(_ key: (Run) -> Double?) -> (Int, Double)? {
      runs.enumerated().compactMap { i, r in key(r).map { (i, $0) } }.max { $0.1 < $1.1 }
    }
    // The fastest run, or the longest when there was no speed.
    if let (i, _) = top(\.maxSpeed) ?? top(\.descent) {
      let run = runs[i]
      bestTitle = (run.maxSpeed == nil ? "落差最大" : "最快") + "的一趟：第 \(i + 1) 趟"
      func last(_ key: (Run) -> Double?, _ show: (Double) -> String) -> String {
        old?.confirmedRuns.compactMap(key).max().map { "上次 " + show($0) } ?? ""
      }
      if let v = w.pace(run.maxSpeed) {
        best.append(
          Fact(label: "最快 " + w.paceUnit, value: v, note: last(\.maxSpeed) { w.pace($0) ?? "" }))
      }
      if let v = run.slope {
        best.append(
          Fact(label: "坡度", value: Self.whole(v) + "%", note: last(\.slope) { Self.whole($0) + "%" }))
      }
      if let v = run.descent {
        best.append(Fact(label: "落差", value: w.whole(v), note: last(\.descent) { w.whole($0) }))
      }
      if let p = w.pulses?[run.id.uuidString] {
        best.append(Fact(label: "最高心率", value: Self.whole(p.maximum), note: ""))
      }
    }
    itemsTitle = "每趟"
    items = runs.enumerated().map { i, r in
      Row(
        label: "第 \(i + 1) 趟",
        value: [
          r.descent.map(w.whole), w.pace(r.maxSpeed).map { $0 + " " + w.paceUnit },
          r.slope.map { Self.whole($0) + "%" },
        ].compactMap { $0 }.joined(separator: " · ").ifEmpty("手动记的"))
    }
  }
  private mutating func climb(_ w: Workout, _ old: Workout?) {
    let all = w.attempts
    func sent(_ list: [Attempt]) -> Int { list.filter { $0.outcome == .send }.count }
    value = "\(all.count)"
    unit = "次"
    line = ["完攀 \(sent(all)) 次", Self.more(sent(all), old.map { sent($0.attempts) }, "次")]
      .filter { !$0.isEmpty }.joined(separator: "，")
    func name(_ p: Project) -> String { p.name + (p.grade.map { " " + $0 } ?? "") }
    var order = [String]()
    var lines = [String: [Attempt]]()
    for a in all {
      let key = name(a.route)
      if lines[key] == nil { order.append(key) }
      lines[key, default: []].append(a)
    }
    if let key = order.max(by: { lines[$0]!.count < lines[$1]!.count }), let tries = lines[key] {
      bestTitle = "试得最多的线：" + key
      best.append(Fact(label: "试了", value: "\(tries.count) 次", note: ""))
      let before = old?.attempts.filter { name($0.route) == key } ?? []
      if let h = tries.compactMap(\.height).max() {
        best.append(
          Fact(
            label: "最高到", value: w.altitude(h),
            note: before.compactMap(\.height).max().map { "上次 " + w.altitude($0) } ?? ""))
      }
      if let p = tries.compactMap({ w.pulses?[$0.id.uuidString]?.maximum }).max() {
        best.append(Fact(label: "最高心率", value: Self.whole(p), note: ""))
      }
    }
    itemsTitle = "每条线"
    items = order.map { key in
      let tries = lines[key]!
      let top = tries.compactMap(\.height).max().map { "最高 " + w.altitude($0) }
      return Row(
        label: key,
        value: ["\(tries.count) 次", sent(tries) > 0 ? "完攀" : top].compactMap { $0 }
          .joined(separator: "，"))
    }
    let rests = zip(all, all.dropFirst()).map { $1.start - $0.end }.filter { $0 > 0 }
    if let rest = rests.mean {
      tired.append(
        Row(label: "平均休息", value: String(format: "%d:%02d", Int(rest) / 60, Int(rest) % 60)))
    }
  }
  private mutating func golf(_ w: Workout, _ old: Workout?) {
    guard !w.options.round else {
      value = w.score.map(String.init) ?? "—"
      unit = "杆"
      line = "\(w.card.compactMap(\.score).count) 洞"
      return
    }
    value = "\(w.balls)"
    unit = "球"
    let practice = w.swings.filter { $0.status == .practice }.count
    line = [practice > 0 ? "试挥 \(practice) 次，没算" : "", Self.more(w.balls, old?.balls, "球")]
      .filter { !$0.isEmpty }.joined(separator: "，")
    if let club = w.mainClub {
      let now = w.rhythm(club)
      let then = old?.rhythm(club)
      bestTitle = club + "：平均"
      func add(_ label: String, _ v: Double?, _ o: Double?, _ show: (Double) -> String) {
        guard let v else { return }
        best.append(Fact(label: label, value: show(v), note: o.map { "上次 " + show($0) } ?? ""))
      }
      add("上杆", now.turn, then?.turn) { Self.whole($0) + "°" }
      add("节奏", now.tempo, then?.tempo) { String(format: "%.1f", $0) }
      add("手速 " + w.paceUnit, now.hand, then?.hand) { w.pace($0) ?? "" }
      add("下杆掉速", now.lost, then?.lost) { Self.whole($0 * 100) + "%" }
    }
    itemsTitle = "每支杆"
    let clubs = Dictionary(grouping: w.swings.filter { $0.status == .real }, by: \.club)
    items = clubs.sorted { ($1.value.count, $0.key) < ($0.value.count, $1.key) }.map { club, list in
      let r = Rhythm(list)
      return Row(
        label: club,
        value: [
          "\(list.count) 球", r.turn.map { "上杆 " + Self.whole($0) + "°" },
          r.tempo.map { String(format: "节奏 %.1f", $0) },
        ].compactMap { $0 }.joined(separator: " · "))
    }
    if let t = Trend(w.swings), t.messy {
      if let v = t.turn { messy.append(Row(label: "上杆离散", value: String(format: "%.1f 倍", v))) }
      if let v = t.tempo { messy.append(Row(label: "节奏离散", value: String(format: "%.1f 倍", v))) }
      if let v = t.pace { messy.append(Row(label: "两球间隔", value: "开始时的 " + Self.whole(v * 100) + "%")) }
      if let v = t.pulse {
        messy.append(Row(label: "心率", value: (v < 0 ? "低了 " : "高了 ") + Self.whole(abs(v))))
      }
    }
  }
  private static func whole(_ v: Double) -> String { String(format: "%.0f", v) }
  private static func usual(_ v: Double, _ o: Double?, _ word: String) -> String {
    whole(v) + (o.map { "，\(word) " + whole($0) } ?? "")
  }
  private static func more(_ now: Int, _ then: Int?, _ unit: String) -> String {
    guard let then else { return "" }
    return now == then ? "和上次一样多" : "比上次\(now > then ? "多" : "少") \(abs(now - then)) \(unit)"
  }
}
extension String {
  func ifEmpty(_ other: String) -> String { isEmpty ? other : self }
}

extension Curve {
  struct Dot: Identifiable, Equatable { var id: Int, t: Double, h: Double }
  // Height above the lowest point, thinned to what a phone screen can show. Peaks survive.
  static func line(_ points: [Point], sport: Sport, most: Int = 400) -> [Dot] {
    let raw = points.filter { $0.kind == .height && $0.a.isFinite }.map { p -> (t: Double, h: Double) in
      let s = Sample(p.t, .altitude, p.b.isFinite ? [p.a, p.b] : [p.a])
      return (p.t, sport == .ski ? Analysis.height(s) : p.a)
    }
    guard let low = raw.map(\.h).min(), let first = raw.first, let last = raw.last, last.t > first.t
    else { return [] }
    let step = (last.t - first.t) / Double(most / 2)
    var out = [Dot]()
    var i = 0
    while i < raw.count {
      // The lowest and the highest reading of each step, in the order they came.
      var lo = i
      var hi = i
      let end = raw[i].t + step
      while i < raw.count, raw[i].t <= end {
        if raw[i].h < raw[lo].h { lo = i }
        if raw[i].h > raw[hi].h { hi = i }
        i += 1
      }
      for k in Set([lo, hi]).sorted() { out.append(Dot(id: k, t: raw[k].t, h: raw[k].h - low)) }
    }
    return out
  }
}
