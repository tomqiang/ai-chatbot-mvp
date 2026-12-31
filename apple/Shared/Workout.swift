import Foundation

enum Sport: String, Codable, CaseIterable {
  case ski, climb, golf, strength
  var title: String {
    switch self {
    case .ski: "滑雪"
    case .climb: "抱石"
    case .golf: "高尔夫"
    case .strength: "健身"
    }
  }
}
enum Phase: String, Codable { case recording, paused, interrupted, reviewing, completed }
enum Delivery: String, Codable {
  case local = "已保存在手表"
  case queued = "等待连接手机"
  case received = "已传到手机"
  case uploading = "正在同步网站"
  case synced = "已同步"
  case failed = "同步失败，请重试"
  case conflict = "需要确认"
}
enum Level: String, Codable, CaseIterable {
  case unknown, green, blue, black, double
  var title: String {
    ["unknown": "未分类", "green": "绿道", "blue": "蓝道", "black": "黑道", "double": "双黑道"][rawValue]!
  }
}
enum Origin: String, Codable { case manual, estimated, corrected, measured }
struct Run: Identifiable, Codable {
  var id = UUID()
  var start: Double, end: Double, level: Level, descent: Double?
  var origin: Origin = .manual
  var confirmed = true
  // Metres a second and percent.
  var averageSpeed: Double? = nil, maxSpeed: Double? = nil, slope: Double? = nil
  // Taken off by the person. It stays in the record so that it can be put back.
  var dismissed: Bool? = nil
  var undecided: Bool { !confirmed && dismissed != true }
}
struct Project: Codable, Identifiable {
  var id: String, name: String, gym: String? = nil, grade: String? = nil, color: String? = nil,
    holds: [String]
}
enum Outcome: String, Codable {
  case send = "完攀"
  case fall = "掉落"
  case down = "主动下来"
}
struct Attempt: Identifiable, Codable {
  var id = UUID()
  var start: Double, end: Double, route: Project, outcome: Outcome
  var height: Double? = nil, hold: String? = nil, reason: String? = nil, origin: Origin = .estimated
}
// A climb that still needs its result. It counts only after the person picks one.
struct Unsorted: Identifiable, Codable {
  var id = UUID()
  var start: Double, end: Double, route: Project, height: Double?, origin: Origin
  var asked: Double, restBefore: Double?
}
struct Course: Codable, Identifiable {
  var id: String, name: String, pars: String?, tees: [String], lat: Double?, lon: Double?
}
struct Hole: Codable, Identifiable {
  var number: Int, par: Int?, score: Int? = nil, putts: Int? = nil, penalty: Int? = nil,
    fairway: Bool? = nil
  var id: Int { number }
}
enum Shot: String, Codable {
  case pending = "待确认"
  case real = "已击球"
  case practice = "试挥"
  case ignored = "忽略"
}
struct Swing: Codable, Identifiable {
  var id = UUID()
  var time: Double, club: String, status: Shot
  var back: Double? = nil, down: Double? = nil, rotation: Double? = nil, acceleration: Double? = nil
  // Degrees the wrist turned going back, and its speed coming down. `lost` is the share of speed
  // that was gained and lost again on the way down: 0 is one smooth push. `shape` is the turning
  // speed over the swing, for comparing with a template. All only for comparing with oneself.
  var turn: Double? = nil, hand: Double? = nil, lost: Double? = nil, shape: [Double]? = nil
  // Heart rate at the ball, and what the watch said about the swing.
  var pulse: Double? = nil, note: String? = nil
  var tempo: Double? {
    guard let back, let down, down > 0 else { return nil }
    return back / down
  }
}
// One club on the range. A single swing is measured too roughly, so spread and hand speed wait
// for enough balls.
struct Rhythm {
  static let enough = 10
  var tempo: Double?, tempoSpread: Double?, turn: Double?, turnSpread: Double?, hand: Double?, lost: Double?
  init(_ swings: [Swing]) {
    let tempos = swings.compactMap(\.tempo)
    let turns = swings.compactMap(\.turn)
    let hands = swings.compactMap(\.hand)
    tempo = tempos.mean
    turn = turns.mean
    tempoSpread = tempos.count >= Self.enough ? tempos.spread : nil
    turnSpread = turns.count >= Self.enough ? turns.spread : nil
    let losses = swings.compactMap(\.lost)
    lost = losses.count >= Self.enough ? losses.mean : nil
    hand = hands.count >= Self.enough ? hands.mean : nil
  }
}
struct Lift: Codable, Identifiable {
  var id = UUID()
  var time: Double, exercise: String, weight: Double?, unit: String, reps: Int, rest: Int
}
struct Routine: Codable, Identifiable {
  struct Move: Codable {
    struct Target: Codable { var weight: Double?, reps: Int? }
    var name: String, targets: [Target]
  }
  var id: String, name: String, unit: String, rest: Int, moves: [Move]
}
struct Catalog: Codable {
  var owner = "", plans = [String](), gyms = [String](), projects = [Project](),
    courses = [Course]()
  var exercises = [String](), routines = [Routine](), recent = [Lift](), clubs = [String](),
    unit = "kg"
}
struct Options: Codable {
  var area = "west", board = false, level = Level.blue, detect = true, gps = false, saver = false,
    metric = true
  var project = Project(id: "", name: "自由线路", holds: [])
  var club = "7号铁", course: Course?, round = false, tee = "", section = "全场", goal = ""
  var exercise = "杠铃卧推", unit = "kg", weight = 20.0, reps = 8, rest = 90, bodyweight = false
  var routine: Routine?
  var saveRoute: Bool?
  // Lock the screen by itself while skiing. On unless switched off.
  var lock: Bool?
  // The longest backswing wanted with each club, in degrees of wrist turn.
  var longest: [String: Double]?
  // The person's best three swings, per club.
  var best: [String: Template]?
  var health = false, highRate = false, lab = false
  // Set once `health` was switched on for settings saved before that was the default.
  var background: Bool?
}
extension Date { var seconds: Double { timeIntervalSince1970 } }
struct Workout: Identifiable, Codable {
  var id = UUID()
  var schemaVersion = 1, revision = 1, owner: String
  var sport: Sport, options: Options, started: Double, localDate: String, timezone: String
  var phase = Phase.recording, delivery = Delivery.local
  var checkpoint: Double, active = 0.0, ended: Double?, restUntil: Double?, attemptStart: Double?
  var runs = [Run](), attempts = [Attempt](), swings = [Swing](), sets = [Lift](), card = [Hole]()
  var pulse: Double?, average: Double?, maximum: Double?, kcal: Double?, healthID: UUID?
  var distance: Double?, fastest: Double?, downhill = 0.0, lift = 0.0, stationary = 0.0,
    ascent = 0.0
  var batteryStart: Double?, batteryEnd: Double?, healthNote: String?
  var acknowledgedRevision: Int?
  // Set only by explicit confirmation on this phone. Old guest copies can arrive after linking.
  var linkedFromGuest: Bool?
  // The person deleted this session's detail on the website. It is never sent back there. A field
  // beside `delivery`, because an older app could not read a record with an unknown state.
  var siteDeleted: Bool?
  // Set on the iPhone when the person decides that a guest record stays there.
  var keptLocal: Bool?
  // Records made without an account belong to this device and show beside anyone's own.
  func belongs(to account: String) -> Bool { owner.isEmpty || owner == account }
  mutating func linkGuest(to account: String) -> Bool {
    guard !account.isEmpty, owner.isEmpty, phase == .completed, !options.lab,
      linkedFromGuest != true, revision < Int.max else { return false }
    owner = account
    linkedFromGuest = true
    keptLocal = nil
    revision += 1
    delivery = .received
    return true
  }
  // Only an explicit newer receipt from the paired phone can bind the matching watch original.
  mutating func acceptReceipt(_ state: Delivery, revision rev: Int, owner account: String,
    linked: Bool, currentAccount: String, deleted: Bool = false) -> Bool {
    guard phase == .completed, !options.lab, rev >= revision,
      rev >= (acknowledgedRevision ?? revision) else { return false }
    if owner != account {
      guard linked, owner.isEmpty, !account.isEmpty, account == currentAccount,
        rev > revision else { return false }
      owner = account
      linkedFromGuest = true
    }
    acknowledge(state, revision: rev)
    if deleted { siteDeleted = true }
    return true
  }
  // Still has to reach the website, or needs the person to look at it.
  var awaitsSite: Bool { !owner.isEmpty && delivery != .synced && siteDeleted != true }
  var deliveryText: String { siteDeleted == true ? "网站明细已删除" : delivery.rawValue }
  // Optional so that records saved before this existed can still be read.
  var unsorted: [Unsorted]?
  // From Apple Health or the person's own rating (1 to 10).
  var segments: [Segment]?, zones: [Zone]?, pulses: [String: Pulse]?, recovery: Recovery?
  var effort: Int?
  // Seconds in which nothing could be counted because the watch had put the app to sleep.
  var missed: Double?
  // What kept the watch from counting with the wrist down, in the words shown at the time.
  var lapse: String?
  // Health workouts stored earlier for this record, when it went on after an interruption.
  var healthParts: [UUID]?
  // How hard it was, said after the record was stored. A new revision, so that the iPhone and the
  // website take it as a correction of the one they may already have.
  mutating func rate(_ n: Int) -> Bool {
    guard phase == .completed, !options.lab, (1...10).contains(n), n != effort, siteDeleted != true,
      revision < Int.max else { return false }
    effort = n
    revision += 1
    delivery = .local
    return true
  }
  // Where a finished record is, as the watch knows it.
  var reach: String {
    switch delivery {
    case .local: "手表 ✓ · 等手机连上"
    case .queued: "手表 ✓ · 手机传送中"
    case .synced: "手表 ✓ · 手机 ✓ · 网站 ✓"
    default: "手表 ✓ · 手机 ✓"
    }
  }
  mutating func acknowledge(_ state: Delivery, revision accepted: Int) {
    let floor = acknowledgedRevision ?? revision
    guard accepted >= floor else { return }
    if accepted == floor {
      if delivery == .synced { return }
      if state == .received && [.conflict, .failed, .uploading].contains(delivery) { return }
    }
    acknowledgedRevision = accepted
    delivery = state
  }
  var relativeScore: Int? {
    let scored = card.filter { $0.score != nil }
    guard !scored.isEmpty, scored.allSatisfy({ $0.par != nil }) else { return nil }
    return scored.reduce(0) { $0 + ($1.score ?? 0) - ($1.par ?? 0) }
  }
  var openRun: Run?
  var holeIndex = 0
  init(
    _ sport: Sport, owner: String = "", options: Options = Options(), at: Double = Date().seconds
  ) {
    self.sport = sport
    self.owner = owner
    self.options = options
    checkpoint = at
    started = at
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.timeZone = sport == .ski ? TimeZone(identifier: "America/Los_Angeles")! : .current
    f.dateFormat = "yyyy-MM-dd"
    localDate = f.string(from: Date(timeIntervalSince1970: at))
    timezone = f.timeZone.identifier
    if sport == .golf && options.round {
      let pars = (options.course?.pars ?? "").map { $0.wholeNumberValue }
      let first = options.section == "后九洞" ? 10 : 1
      let last = options.section == "前九洞" || pars.count == 9 ? 9 : 18
      card = (min(first, last == 9 ? 1 : 10)...last).map {
        Hole(number: $0, par: pars.indices.contains($0 - 1) ? pars[$0 - 1] : nil)
      }
    }
  }
  var elapsed: Double { max(0, (ended ?? checkpoint) - started) }
  func duration(_ now: Double) -> Double {
    active + (phase == .recording ? max(0, now - checkpoint) : 0)
  }
  mutating func tick(_ now: Double) {
    guard ended == nil else { return }
    active = duration(now)
    checkpoint = max(checkpoint, now)
  }
  @discardableResult mutating func transition(_ next: Phase, at now: Double) -> Bool {
    switch (phase, next) {
    case (.recording, .paused), (.recording, .interrupted), (.paused, .recording),
      (.interrupted, .recording),
      (.paused, .reviewing), (.interrupted, .reviewing), (.recording, .reviewing),
      (.reviewing, .completed):
      tick(now)
      if next == .reviewing { ended = checkpoint }
      phase = next
      return true
    default: return false
    }
  }
  var confirmedRuns: [Run] { runs.filter(\.confirmed) }
  var vertical: Double? { confirmedRuns.compactMap(\.descent).sumOrNil }
  var balls: Int { swings.filter { $0.status == .real }.count }
  func tooLong(_ swing: Swing) -> Bool {
    guard swing.status == .real, let turn = swing.turn, let limit = options.longest?[swing.club]
    else { return false }
    return turn > limit
  }
  // What to say after a ball, if anything. The person's own limit comes before the template.
  func remark(_ swing: Swing) -> String? {
    if tooLong(swing) { return "上杆长了" }
    return options.best?[swing.club]?.drift(swing).map { $0.rawValue + "变了" }
  }
  func rhythm(_ club: String) -> Rhythm {
    Rhythm(swings.filter { $0.club == club && $0.status == .real })
  }
  var score: Int? {
    let a = card.compactMap(\.score)
    return a.isEmpty ? nil : a.reduce(0, +)
  }
  var headline: String {
    switch sport {
    case .ski: return "\(confirmedRuns.count) 趟 · " + altitude(vertical)
    case .climb: return "\(attempts.count) 次 · 完攀 \(attempts.filter { $0.outcome == .send }.count)"
    case .golf:
      return options.round
        ? "\(card.compactMap(\.score).count) 洞 · \(score.map(String.init) ?? "—") 杆"
        : "\(balls) 球 · \(swings.filter { $0.status == .practice }.count) 次试挥"
    case .strength: return "\(sets.count) 组 · \(sets.reduce(0) { $0 + $1.reps }) 次"
    }
  }
  func altitude(_ m: Double?) -> String {
    guard let m else { return "—" }
    return options.metric ? String(format: "%.1f 米", m) : String(format: "%.0f 英尺", m / 0.3048)
  }
  mutating func addSet(_ now: Double) {
    guard phase == .recording, now - (sets.last?.time ?? 0) > 1 else { return }
    sets.append(
      Lift(
        time: now, exercise: options.exercise, weight: options.bodyweight ? nil : options.weight,
        unit: options.unit, reps: options.reps, rest: options.rest))
    restUntil = now + Double(options.rest)
  }
  var waiting: [Unsorted] { unsorted ?? [] }
  var climbs: Int { attempts.count + waiting.count }
  // The latest climb is asked about for a minute. After that the rest timer matters more.
  func question(at now: Double) -> Unsorted? {
    waiting.last.flatMap { now - $0.asked < 60 && attemptStart == nil ? $0 : nil }
  }
  @discardableResult mutating func startAttempt(at now: Double) -> Bool {
    guard phase == .recording, attemptStart == nil else { return false }
    attemptStart = now
    return true
  }
  // Back on the floor, noticed by the watch or tapped. The rest starts here, not at the answer.
  @discardableResult mutating func land(_ climb: Climb, origin: Origin, at now: Double) -> Bool {
    let start = attemptStart ?? climb.start
    guard ended == nil, climb.end >= start, climb.end >= started,
      !attempts.contains(where: { $0.end > start && $0.start < climb.end }),
      !waiting.contains(where: { $0.end > start && $0.start < climb.end })
    else { return false }
    unsorted = waiting + [
      Unsorted(
        start: max(start, started), end: climb.end, route: options.project, height: climb.height,
        origin: origin, asked: now, restBefore: restUntil)
    ]
    attemptStart = nil
    restUntil = climb.end + Double(options.rest)
    return true
  }
  // A climb the watch did not see. The question follows at once.
  mutating func addMissed(at now: Double) {
    let t = ended ?? now
    unsorted = waiting + [
      Unsorted(
        start: t, end: t, route: options.project, height: nil, origin: .manual, asked: now,
        restBefore: restUntil)
    ]
    if ended == nil { restUntil = now + Double(options.rest) }
  }
  // The buttons appear under the finger that just tapped, so the first second does not count.
  @discardableResult mutating func sort(_ id: UUID, as outcome: Outcome?, at now: Double) -> Bool {
    guard let i = waiting.firstIndex(where: { $0.id == id }), abs(now - waiting[i].asked) > 1 else {
      return false
    }
    let item = waiting[i]
    unsorted?.remove(at: i)
    if let outcome {
      let new = Attempt(
        id: item.id, start: item.start, end: item.end, route: item.route, outcome: outcome,
        height: item.height, origin: item.origin)
      attempts.insert(new, at: attempts.firstIndex { $0.start > new.start } ?? attempts.count)
    } else if ended == nil, restUntil == item.end + Double(options.rest) {
      // Not a climb after all, so the rest that was running goes on.
      restUntil = item.restBefore.flatMap { $0 > now ? $0 : nil }
    }
    return true
  }
  mutating func ask(at now: Double) {
    var all = waiting
    guard !all.isEmpty else { return }
    all[all.count - 1].asked = now
    unsorted = all
  }
  // One tap on the count button while the detector may be in the middle of the same run.
  mutating func tapRun(measured: Run?, at now: Double) {
    guard var run = measured else { return count(at: now) }
    run.confirmed = true
    run.level = options.level
    let known = runs.count
    addRun(run)
    if runs.count == known, let i = runs.lastIndex(where: { $0.start < run.end }) {
      runs[i].confirmed = true
      runs[i].dismissed = nil
    }
  }
  mutating func setCounted(_ id: UUID, _ yes: Bool) {
    guard let i = runs.firstIndex(where: { $0.id == id }) else { return }
    runs[i].confirmed = yes
    runs[i].dismissed = yes ? nil : true
  }
  // It settles the latest open question first. After the end several runs can be added.
  mutating func count(at now: Double) {
    if let i = runs.lastIndex(where: \.undecided) {
      runs[i].confirmed = true
      runs[i].level = options.level
    } else {
      let run = Run(start: now, end: now, level: options.level, descent: nil)
      if ended == nil { addRun(run) } else { runs.append(run) }
    }
  }
  // A run seen by the system workout. It only fills a hole that the detector left.
  mutating func supplement(_ run: Run) {
    let known = runs + [openRun].compactMap { $0 }
    guard phase != .completed, run.end > run.start, (run.descent ?? 0) >= 12,
      !known.contains(where: { $0.start <= run.end && run.start <= $0.end })
    else { return }
    let i = runs.firstIndex { $0.start > run.start } ?? runs.count
    runs.insert(run, at: i)
  }
  mutating func addRun(_ run: Run) {
    if let last = runs.last, last.origin == .manual, last.descent == nil, run.descent != nil,
      run.start <= last.end
    {
      // Tapped before the detector finished: keep the tap, take over the measured part.
      runs[runs.count - 1].start = min(last.start, run.start)
      runs[runs.count - 1].end = max(last.end, run.end)
      runs[runs.count - 1].descent = run.descent
      runs[runs.count - 1].origin = run.origin
      runs[runs.count - 1].averageSpeed = run.averageSpeed
      runs[runs.count - 1].maxSpeed = run.maxSpeed
      runs[runs.count - 1].slope = run.slope
      return
    }
    if let last = runs.last,
      run.end - last.end < 1.5 || (run.start < last.end && run.origin == .estimated)
    {
      if run.confirmed && last.undecided { runs[runs.count - 1].confirmed = true }
      return
    }
    runs.append(run)
  }
}
extension Array where Element == Double {
  var sumOrNil: Double? { isEmpty ? nil : reduce(0, +) }
  var mean: Double? { sumOrNil.map { $0 / Double(count) } }
  // Standard deviation.
  var spread: Double? {
    guard count > 1, let mean else { return nil }
    return sqrt(reduce(0) { $0 + ($1 - mean) * ($1 - mean) } / Double(count - 1))
  }
}
func clock(_ seconds: Double) -> String {
  let s = Int(max(0, seconds))
  return String(format: "%02d:%02d:%02d", s / 3600, s / 60 % 60, s % 60)
}
