import HealthKit
import SwiftUI
import WatchKit

@MainActor final class Recorder: ObservableObject {
  let health = Health(), sensors = Sensors(), link = LinkManager.shared, reminder = Reminder()
  @Published var current: Workout?
  // The account can change on the iPhone at any time. A record of another account stays off the
  // screen even while it is still being saved.
  var shown: Workout? { current.flatMap { $0.belongs(to: link.catalog.owner) ? $0 : nil } }
  @Published var live = Analysis()
  @Published var notice = ""
  @Published var busy = false
  @Published var blocked = false
  // The run counted a moment ago, so that one tap can take it off again.
  @Published var latest: (id: UUID, time: Double)?
  // The swings got less even. Shown until it is read, and not again for a while.
  @Published var messy: Trend?
  // A record saved a moment ago whose heart rate zones are still on the screen.
  @Published var finished: Workout?
  // A range session that was just stored. Rating it is optional and never holds up the saving.
  @Published var saved: Workout?
  private var messyAt = 0
  private var segment = Workout(.ski)
  private var timer: Timer?
  private var lastSave = 0.0, lockAt: Double?, quiet = Quiet(at: 0)
  init() {
    sensors.routeHandler = { [weak self] points in self?.health.locations(points) }
    health.metrics = { [weak self] now, avg, high, kcal in
      guard let self, self.current?.phase == .recording else { return }
      self.current?.pulse = now
      self.current?.average = avg
      self.current?.maximum = high
      self.current?.kcal = kcal
      if let now { self.sensors.heart(now) }
    }
    health.failed = { [weak self] in self?.interrupt() }
    health.found = { [weak self] segments in
      guard let self, self.current?.sport == .ski else { return }
      self.refresh()
      guard var w = self.current else { return }
      let known = Set(w.runs.map(\.id))
      w.segments = (w.segments ?? []) + segments
      for s in segments where w.options.detect {
        w.supplement(
          Run(
            start: s.start, end: s.end, level: w.options.level, descent: s.drop,
            origin: .estimated, confirmed: true))
      }
      w.matchSegments()
      self.current = w
      self.announce(known)
      self.persist()
    }
    health.changed = { [weak self] state in
      guard let self, !self.busy else { return }
      if state == .ended { self.interrupt() }
      if state == .paused && self.current?.phase == .recording { self.pause() }
      if state == .running && self.current?.phase == .paused { self.resume() }
    }
    link.onAccount = { [weak self] in self?.follow() }
    restore()
    recoverHealth()
    timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      Task { @MainActor in
        guard let self else { return }
        // Saving it failed the last time.
        if self.current != nil && self.shown == nil { self.follow() }
        self.refresh()
      }
    }
  }
  private func restore() {
    do {
      guard let w = try link.store.recover(for: link.catalog.owner) else { return }
      current = w
      // Totals saved so far are the base for anything measured later.
      segment = w
      notice = "已恢复上次记录，请确认后继续"
    } catch {
      blocked = true
      notice = "历史文件读取失败，无法安全开始新训练"
    }
  }
  // After a crash the system may still hold a health workout. It goes back only to its own record,
  // and is closed there when that belongs to another account.
  private func recoverHealth() {
    guard let open = try? link.store.unfinished(), open.contains(where: { $0.options.health }) else {
      return
    }
    busy = true
    Task {
      let found = await health.recover()
      let holder = found ? try? link.store.holder(ofHealthFrom: health.began) : nil
      if let holder, holder.id == current?.id {
        if holder.wantsRoute { health.reopenRoute() }
      } else {
        if current?.options.health == true { notice = "健康训练未恢复，仍可手动记录" }
        if let holder { await closeHealth(of: holder) }
      }
      busy = false
      follow()
    }
  }
  // Brings the screen in line with the signed-in account. It waits while something is being saved,
  // and everything that sets `busy` calls it again at the end.
  private func follow() {
    guard !busy else { return }
    if current == nil { return restore() }
    guard shown == nil else { return }
    let counting = current?.phase == .recording
    if counting {
      pause()
      // Counting has stopped, so say it.
      WKInterfaceDevice.current().play(.failure)
    }
    guard let w = current else { return }
    do { try link.store.save(w) } catch {
      notice = "上一场还没存好，请检查存储空间"
      return
    }
    link.broadcast(w, closing: true)
    current = nil
    latest = nil
    messy = nil
    live = Analysis()
    watchOver()
    link.reload()
    notice = "账号已切换，刚才的训练已存在手表，切回原账号后可以继续"
    guard health.attached else { return restore() }
    busy = true
    Task {
      await closeHealth(of: w)
      busy = false
      follow()
    }
  }
  // The next account needs the one health session the watch allows. What was collected so far is
  // stored and stays linked to its record, which its own account can still continue.
  private func closeHealth(of record: Workout) async {
    var w = record
    if w.options.lab { return health.discard() }
    do {
      w.healthID = try await health.finish(w.ended ?? w.checkpoint)
      w.healthNote = w.healthID == nil ? "未确认健康写入" : "健康只保存到中断前，完整记录在本机"
      w = await health.details(for: w)
    } catch { w.healthNote = "健康写入未确认，请在健康中核对" }
    do { try link.store.save(w) } catch { notice = "保存失败，请检查存储空间" }
  }
  func options(_ sport: Sport) -> Options {
    let catalog = link.catalog
    var o =
      (try? link.store.read(Options.self, catalog.owner + sport.rawValue + ".prefs")) ?? Options()
    if !catalog.projects.contains(where: { $0.id == o.project.id }) && !o.project.id.isEmpty {
      o.project = Options().project
    }
    if let fresh = catalog.projects.first(where: { $0.id == o.project.id }) { o.project = fresh }
    return o
  }
  func start(_ sport: Sport, _ o: Options) {
    guard current == nil, !busy, !blocked else { return }
    busy = true
    notice = ""
    var w = Workout(sport, owner: link.catalog.owner, options: o)
    w.batteryStart = sensors.battery
    w.rehearse()
    do {
      try link.store.save(w)
      if !o.lab { try? link.store.write(o, w.owner + sport.rawValue + ".prefs") }
    } catch {
      notice = "无法保存，请检查存储空间"
      busy = false
      blocked = true
      return
    }
    current = w
    messy = nil
    messyAt = 0
    finished = nil
    saved = nil
    Task {
      if o.health {
        do {
          try await health.start(w)
          // Read beside the workout: a slow answer must not hold up the start.
          if !o.lab {
            Task {
              guard let recovery = await health.recovery(), current?.id == w.id else { return }
              current?.recovery = recovery
            }
          }
        } catch { notice = "健康不可用，已切换手动记录，后台计时可能中断" }
      }
      current?.checkpoint = Date().seconds
      beginSensors()
      persist()
      busy = false
      WKInterfaceDevice.current().play(.start)
      if !o.lab && (sport == .ski || sport == .climb) { await reminder.ask() }
      watchOver(lock: true)
      follow()
    }
  }
  private func beginSensors() {
    guard let w = current else { return }
    segment = w
    live = Analysis()
    sensors.start(w, healthRunning: health.running)
    if w.attemptStart != nil { sensors.attempt() }
    if w.options.highRate && w.options.health && !health.running {
      notice = "当前使用常规采样，请核对实测频率"
    }
  }
  // Reminders for a record that was left running, and the lock against snow and gloves.
  private func watchOver(lock: Bool = false) {
    guard let w = current else { return reminder.clear() }
    let now = Date().seconds
    if w.phase == .recording {
      quiet = Quiet(at: now)
      _ = quiet.active(now)
      if lock && w.sport == .ski && !w.options.lab && w.options.lock != false { lockAt = now + 10 }
    } else {
      lockAt = nil
    }
    reminder.set(quiet.alarms(w))
  }
  private func watchOver(_ a: Analysis, _ now: Double) {
    guard let w = current else { return }
    let sporting =
      w.sport == .ski
      ? ["下滑中", "疑似缆车"].contains(a.ski.state) : a.climb.active || !a.climbs.isEmpty
    if sporting && quiet.active(now) { reminder.set(quiet.alarms(w)) }
    if quiet.driving(a.ski.driving) { reminder.now("像是在开车，滑雪还在记录。要结束吗？") }
    // The system locks only with the app in front during a workout or location session.
    guard let due = lockAt, now >= due, sensors.settled, health.running || sensors.locating,
      WKApplication.shared().applicationState == .active
    else { return }
    lockAt = nil
    WKInterfaceDevice.current().enableWaterLock()
  }
  private func announce(_ known: Set<UUID>) {
    guard let run = current?.runs.last(where: { !known.contains($0.id) }) else { return }
    if run.confirmed { latest = (run.id, Date().seconds) }
    WKInterfaceDevice.current().play(.notification)
  }
  private func apply(_ a: Analysis, tapped: Bool = false) {
    guard var w = current else { return }
    let known = Set(w.runs.map(\.id))
    live = a
    w.distance = [segment.distance, a.distance].compactMap { $0 }.sumOrNil
    w.fastest = [segment.fastest, a.fastest].compactMap { $0 }.max()
    w.downhill = segment.downhill + a.ski.downhill
    w.lift = segment.lift + a.ski.lift
    w.stationary = segment.stationary + a.ski.rest
    w.ascent = segment.ascent + a.ski.ascent
    if w.options.detect {
      for var run in a.suggestions where !tapped {
        run.level = w.options.level
        w.addRun(run)
      }
      if !a.suggestions.isEmpty { w.matchSegments() }
      for var swing in a.candidates {
        swing.pulse = w.pulse
        swing.note = w.remark(swing)
        w.swings.append(swing)
        // Only now that the ball is decided: a buzz during the swing would be measured too.
        if swing.note != nil { WKInterfaceDevice.current().play(.retry) }
      }
      if !a.candidates.isEmpty && w.sport == .golf && !w.options.round && messy == nil
        && w.balls >= messyAt + (messyAt == 0 ? 0 : 30), let t = Trend(w.swings), t.messy
      {
        messy = t
        messyAt = w.balls
        WKInterfaceDevice.current().play(.notification)
      }
      for climb in a.climbs where !w.options.lab {
        let origin: Origin = w.attemptStart == nil ? .estimated : .manual
        if w.land(climb, origin: origin, at: Date().seconds) {
          WKInterfaceDevice.current().play(.notification)
        }
      }
    }
    if !sensors.issue.isEmpty { notice = sensors.issue }
    w.openRun = w.sport == .ski ? a.ski.open : nil
    w.openRun?.level = w.options.level
    current = w
    if !tapped { announce(known) }
  }
  func refresh() {
    guard !busy, current?.phase == .recording else { return }
    let now = Date().seconds
    current?.tick(now)
    let found = sensors.snapshot()
    apply(found)
    watchOver(found, now)
    if let end = current?.restUntil, now >= end {
      current?.restUntil = nil
      let climbing = current?.attemptStart != nil || live.climb.active
      if !climbing { WKInterfaceDevice.current().play(.notification) }
      persist()
    }
    if !found.candidates.isEmpty || now - lastSave >= 5 { persist() }
  }
  // Targets and best swings are set while playing, and must be there next time.
  private func keepRange() {
    guard let w = current, w.sport == .golf, !w.options.lab else { return }
    var o = options(.golf)
    o.longest = w.options.longest
    o.best = w.options.best
    try? link.store.write(o, w.owner + Sport.golf.rawValue + ".prefs")
  }
  func persist() {
    guard let w = current else { return }
    do {
      try link.store.save(w)
      link.broadcast(w)
      lastSave = Date().seconds
    } catch { notice = "保存失败，请检查空间后重试" }
  }
  func edit(_ block: (inout Workout) -> Void) {
    guard !busy, var w = current else { return }
    block(&w)
    current = w
    sensors.changeClub(w.options.club)
    if w.phase == .recording && quiet.active(Date().seconds) { reminder.set(quiet.alarms(w)) }
    persist()
  }
  func binding<T>(_ key: WritableKeyPath<Workout, T>, fallback: T) -> Binding<T> {
    Binding(
      get: { self.current?[keyPath: key] ?? fallback },
      set: { value in self.edit { $0[keyPath: key] = value } })
  }
  func interrupt() {
    if current?.phase == .recording { pause() }
    // Keep what the system already collected. It is stored when this record is finished.
    health.interrupt()
    notice = "健康训练已中断，可继续本地记录"
    // Another workout app took over or the session failed. Counting has stopped, so say it.
    WKInterfaceDevice.current().play(.failure)
  }
  func pause() {
    guard !busy, current?.phase == .recording else { return }
    apply(sensors.stop())
    current?.transition(.paused, at: Date().seconds)
    health.pause()
    watchOver()
    persist()
  }
  func resume() {
    guard !busy, current?.transition(.recording, at: Date().seconds) == true else { return }
    health.resume()
    beginSensors()
    watchOver(lock: true)
    persist()
  }
  func review() {
    guard !busy else { return }
    if current?.phase == .recording { pause() }
    guard current?.transition(.reviewing, at: Date().seconds) == true else { return }
    current?.batteryEnd = sensors.battery
    keepRange()
    watchOver()
    persist()
  }
  func saveRange() {
    guard let w = current, !busy, w.sport == .golf, !w.options.round, !w.options.lab,
      [.recording, .paused, .interrupted].contains(w.phase) else { return }
    // Drain the last pending sensor event and use the normal durable save and transfer path.
    review()
    finish(quick: true)
  }
  // Closes the page after a quick save. Without a score the record stays exactly as it was stored.
  func rated(_ effort: Int?) {
    guard let done = saved else { return }
    saved = nil
    if done.zones?.contains(where: { $0.seconds > 0 }) == true { finished = done }
    guard let effort, var w = link.history.first(where: { $0.id == done.id }), w.rate(effort),
      link.update(w) else { return }
    link.retry(w.id)
    if w.healthID != nil { Task { _ = await health.rate(effort) } }
  }
  // The range as it was last set up, for starting it again with one tap.
  var lastRange: Options? {
    guard var o = try? link.store.read(
      Options.self, link.catalog.owner + Sport.golf.rawValue + ".prefs") else { return nil }
    o.round = false
    o.lab = false
    return o
  }
  func finish(quick: Bool = false) {
    guard var w = current, !busy, w.phase == .reviewing else { return }
    busy = true
    Task {
      if health.attached {
        if w.options.lab {
          health.discard()
        } else {
          let partial = health.interrupted != nil
          do {
            w.healthID = try await health.finish(w.ended ?? Date().seconds)
            w.healthNote = w.healthID == nil ? "未确认健康写入" : "已存入苹果健康"
            if health.routeError { w.healthNote = "训练已保存，路线可能不完整" }
            if partial { w.healthNote = "健康只保存到中断前，完整记录在本机" }
            w = await health.details(for: w)
            if let effort = w.effort { _ = await health.rate(effort) }
          } catch { w.healthNote = "健康写入未确认，请在健康中核对" }
        }
      } else if w.options.health && w.healthNote == nil {
        w.healthNote = "本次仅保存在本机"
      }
      current = w
      w.transition(.completed, at: Date().seconds)
      do {
        try link.store.save(w)
        current = nil
        notice = ""
        if quick {
          saved = w
        } else if !w.options.lab, w.zones?.contains(where: { $0.seconds > 0 }) == true {
          finished = w
        }
        link.reload()
        link.retry()
        WKInterfaceDevice.current().play(.success)
      } catch { notice = "保存失败，请重试" }
      busy = false
      follow()
    }
  }
  func discard() {
    guard let w = current, !busy else { return }
    do {
      _ = sensors.stop()
      try link.store.remove(w.id)
      if w.options.lab {
        try? FileManager.default.removeItem(at: link.store.file(w.id.uuidString + ".bqs"))
      }
      health.discard()
      if let id = w.healthID { health.erase(id) }
      link.broadcast(w, closing: true)
      current = nil
      reminder.clear()
      notice = ""
      link.reload()
      follow()
    } catch { notice = "未能删除，请重试" }
  }
  func countRun() {
    let snapshot = sensors.snapshot(finishRun: true)
    apply(snapshot, tapped: true)
    latest = nil
    edit { $0.tapRun(measured: snapshot.suggestions.last, at: $0.ended ?? Date().seconds) }
    WKInterfaceDevice.current().play(.click)
  }
  func setCounted(_ id: UUID, _ yes: Bool) {
    latest = nil
    edit { $0.setCounted(id, yes) }
    WKInterfaceDevice.current().play(.click)
  }
  func addBalls(_ n: Int) {
    edit { w in
      for _ in 0..<n {
        w.swings.append(Swing(time: Date().seconds, club: w.options.club, status: .real))
      }
    }
    WKInterfaceDevice.current().play(.click)
  }
  func set(_ id: UUID, _ status: Shot) {
    edit { w in
      if let i = w.swings.firstIndex(where: { $0.id == id }) { w.swings[i].status = status }
    }
    WKInterfaceDevice.current().play(.click)
  }
  // The watch can notice climbs only while height samples arrive.
  var noticesClimbs: Bool { current?.options.detect == true && live.latest[.altitude] != nil }
  func startAttempt() {
    var started = false
    edit { started = $0.startAttempt(at: Date().seconds) }
    guard started else { return }
    sensors.attempt()
    WKInterfaceDevice.current().play(.click)
  }
  func comeDown() {
    guard !busy, let w = current else { return }
    let now = Date().seconds
    let origin: Origin = w.attemptStart == nil ? .estimated : .manual
    guard let climb = sensors.finishAttempt()
      ?? w.attemptStart.map({ Climb(start: $0, end: now, height: nil) })
    else { return }
    live.climb = ClimbDetector()
    edit { $0.land(climb, origin: origin, at: now) }
    WKInterfaceDevice.current().play(.click)
  }
  func dropAttempt() {
    _ = sensors.finishAttempt()
    live.climb = ClimbDetector()
    edit { $0.attemptStart = nil }
  }
  func sort(_ item: Unsorted, as outcome: Outcome?) {
    var done = false
    edit { done = $0.sort(item.id, as: outcome, at: Date().seconds) }
    if done { WKInterfaceDevice.current().play(.click) }
  }
}
