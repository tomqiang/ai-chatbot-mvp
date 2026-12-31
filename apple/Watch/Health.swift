import CoreLocation
import Foundation
import HealthKit

final class Health: NSObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
  private let store = HKHealthStore()
  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  private let hr = HKQuantityType(.heartRate), energy = HKQuantityType(.activeEnergyBurned)
  private var route: HKWorkoutRouteBuilder?
  private var pendingRoute: Task<Void, Never>?
  private(set) var routeError = false
  @MainActor func locations(_ fixes: [CLLocation]) {
    let points = fixes.filter {
      (0...30).contains($0.horizontalAccuracy) && abs($0.timestamp.timeIntervalSinceNow) < 15
    }
    guard let route, !points.isEmpty else { return }
    let previous = pendingRoute
    pendingRoute = Task {
      await previous?.value
      do { try await route.insertRouteData(points) } catch {
        if self.route === route { self.routeError = true }
      }
    }
  }
  var metrics: ((Double?, Double?, Double?, Double?) -> Void)?
  var changed: ((HKWorkoutSessionState) -> Void)?
  // True when another app started its own workout, which ends this one.
  var failed: ((Bool) -> Void)?
  var found: (([Segment]) -> Void)?
  // The workout just saved. The effort rating can only be attached to a saved workout.
  private var saved: HKWorkout?
  private var eventsSeen = 0
  private(set) var interrupted: Date?
  var running: Bool { pretending || session?.state == .running }
  // UI tests must not meet the system's permission page, and a simulator keeps no real workout.
  // They get one that runs, is refused, or ends after a few seconds.
  private var pretending = false
  private static let rehearsal: String? = {
    #if DEBUG && targetEnvironment(simulator)
      let env = ProcessInfo.processInfo.environment
      if env["BUBU_TEST_RUN"] != nil { return env["BUBU_TEST_HEALTH"] ?? "runs" }
    #endif
    return nil
  }()
  var attached: Bool { session != nil }
  var permission: String {
    guard HKHealthStore.isHealthDataAvailable() else { return "不可用" }
    switch store.authorizationStatus(for: .workoutType()) {
    case .sharingAuthorized: return "可写入"
    case .sharingDenied: return "未允许写入"
    default: return "尚未申请"
    }
  }
  private func attach(_ s: HKWorkoutSession) {
    let b = s.associatedWorkoutBuilder()
    session = s
    builder = b
    interrupted = nil
    saved = nil
    eventsSeen = b.workoutEvents.count
    s.delegate = self
    b.delegate = self
    b.dataSource = HKLiveWorkoutDataSource(
      healthStore: store, workoutConfiguration: s.workoutConfiguration)
  }
  // Takes over the workout that outlived the app. The caller finds out whose it is from `began`.
  @MainActor func recover() async -> Bool {
    if Self.rehearsal != nil { return false }
    guard HKHealthStore.isHealthDataAvailable(), !attached,
      let s = try? await store.recoverActiveWorkoutSession(), s.state != .ended
    else { return false }
    attach(s)
    if running { s.pause() }
    return true
  }
  var began: Double? { session?.startDate?.seconds }
  func reopenRoute() {
    route = builder?.seriesBuilder(for: HKSeriesType.workoutRoute()) as? HKWorkoutRouteBuilder
  }
  @MainActor func start(_ w: Workout) async throws {
    if let plan = Self.rehearsal {
      pretending = plan != "refused"
      if !pretending { throw CocoaError(.fileWriteNoPermission) }
      if plan == "cut" || plan == "taken" {
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) {
          self.pretending = false
          self.failed?(plan == "taken")
        }
      }
      return
    }
    guard HKHealthStore.isHealthDataAvailable(), !attached else {
      throw CocoaError(.featureUnsupported)
    }
    routeError = false
    var write: Set<HKSampleType> = [HKObjectType.workoutType()]
    if w.wantsRoute { write.insert(HKSeriesType.workoutRoute()) }
    // Each of these can be refused on its own. The record then simply lacks that number.
    if #available(watchOS 11, *) { write.insert(HKQuantityType(.workoutEffortScore)) }
    try await store.requestAuthorization(
      toShare: write,
      read: [
        hr, energy, HKObjectType.workoutType(), HKQuantityType(.restingHeartRate),
        HKQuantityType(.heartRateVariabilitySDNN),
      ])
    guard store.authorizationStatus(for: .workoutType()) == .sharingAuthorized else {
      throw CocoaError(.fileWriteNoPermission)
    }
    let c = HKWorkoutConfiguration()
    switch w.sport {
    case .ski: c.activityType = w.options.board ? .snowboarding : .downhillSkiing
    case .climb: c.activityType = .climbing
    case .golf: c.activityType = .golf
    case .strength: c.activityType = .traditionalStrengthTraining
    }
    c.locationType = w.sport == .ski || (w.sport == .golf && w.options.round) ? .outdoor : .indoor
    let s = try HKWorkoutSession(healthStore: store, configuration: c)
    attach(s)
    let now = Date()
    s.startActivity(with: now)
    do { try await builder?.beginCollection(at: now) } catch {
      discard()
      throw error
    }
    if w.wantsRoute {
      if store.authorizationStatus(for: HKSeriesType.workoutRoute()) == .sharingAuthorized {
        route = builder?.seriesBuilder(for: HKSeriesType.workoutRoute()) as? HKWorkoutRouteBuilder
      }
      routeError = route == nil
    }
  }
  func pause() { if interrupted == nil { session?.pause() } }
  func resume() { if interrupted == nil { session?.resume() } }
  // The session is over but its builder still holds the data, so `finish` can save it.
  func interrupt() {
    guard interrupted == nil, let session else { return }
    interrupted = Date()
    session.end()
  }
  func discard() {
    let s = session
    let b = builder
    session = nil
    builder = nil
    route = nil
    pendingRoute = nil
    interrupted = nil
    s?.end()
    b?.discardWorkout()
  }
  // Removes the one workout this app stored for a record that is being thrown away.
  func erase(_ id: UUID) {
    Task {
      _ = try? await store.deleteObjects(
        of: HKObjectType.workoutType(), predicate: HKQuery.predicateForObject(with: id))
    }
  }
  @MainActor func finish(_ end: Double) async throws -> UUID? {
    guard let b = builder, let s = session else { return nil }
    let stop = min(Date(timeIntervalSince1970: end), interrupted ?? .distantFuture)
    session = nil
    builder = nil
    interrupted = nil
    s.end()
    await pendingRoute?.value
    route = nil
    pendingRoute = nil
    try await b.endCollection(at: stop)
    saved = try await b.finishWorkout()
    return saved?.uuid
  }

  private var beat: HKUnit { HKUnit.count().unitDivided(by: .minute()) }
  // Everything read after the workout is stored. Any part may be missing.
  @MainActor func details(for w: Workout) async -> Workout {
    var w = w
    let start = Date(timeIntervalSince1970: w.started)
    let end = Date(timeIntervalSince1970: (w.ended ?? w.checkpoint) + 20)
    var beats = [Beat]()
    let samples = HKQuantitySeriesSampleQueryDescriptor(
      predicate: .quantitySample(
        type: hr, predicate: HKQuery.predicateForSamples(withStart: start, end: end)),
      options: .orderByQuantitySampleStartDate
    ).results(for: store)
    do {
      for try await entry in samples {
        beats.append(
          Beat(t: entry.dateInterval.start.seconds, bpm: entry.quantity.doubleValue(for: beat)))
      }
    } catch {}
    // The system's zones cover only the last workout of a record that has several.
    if #available(watchOS 27, *) { w.zones = await zones(beats, whole: w.healthParts == nil) }
    w.measure(beats)
    return w
  }
  // The person's own zones from Health. Older systems offer none, and none are made up here.
  @available(watchOS 27, *)
  private func zones(_ beats: [Beat], whole: Bool) async -> [Zone]? {
    if whole, let group = saved?.zoneGroupsByType?[hr] {
      return group.zoneDurations.map {
        Zone(
          low: $0.zone.minimum?.doubleValue(for: beat), high: $0.zone.maximum?.doubleValue(for: beat),
          seconds: $0.duration)
      }
    }
    guard !beats.isEmpty, let own = try? await store.preferredWorkoutZoneConfiguration(for: hr)
    else { return nil }
    return Beats.zones(beats, bounds: own.zones.compactMap { $0.minimum?.doubleValue(for: beat) })
  }
  @MainActor func rate(_ effort: Int) async -> Bool {
    guard #available(watchOS 11, *), let saved, (1...10).contains(effort) else { return false }
    let sample = HKQuantitySample(
      type: HKQuantityType(.workoutEffortScore),
      quantity: HKQuantity(unit: .appleEffortScore(), doubleValue: Double(effort)),
      start: saved.startDate, end: saved.endDate)
    return (try? await store.relateWorkoutEffortSample(sample, with: saved, activity: nil)) ?? false
  }
  // The watch keeps about a week, which is enough for "usual".
  @MainActor func recovery(at now: Date = Date()) async -> Recovery? {
    guard HKHealthStore.isHealthDataAvailable() else { return nil }
    let week = HKQuery.predicateForSamples(withStart: now.addingTimeInterval(-9 * 86400), end: now)
    func values(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit) async -> [(t: Double, v: Double)] {
      let query = HKSampleQueryDescriptor(
        predicates: [.quantitySample(type: HKQuantityType(id), predicate: week)],
        sortDescriptors: [SortDescriptor(\.startDate)])
      let found = (try? await query.result(for: store)) ?? []
      return found.map { ($0.startDate.seconds, $0.quantity.doubleValue(for: unit)) }
    }
    let recovery = await Recovery(
      at: now.seconds,
      resting: values(.restingHeartRate, beat),
      hrv: values(.heartRateVariabilitySDNN, .secondUnit(with: .milli)))
    return recovery.isEmpty ? nil : recovery
  }
  func workoutSession(
    _ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
    from fromState: HKWorkoutSessionState, date: Date
  ) {
    DispatchQueue.main.async {
      guard workoutSession === self.session else { return }
      self.changed?(toState)
    }
  }
  func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
    DispatchQueue.main.async {
      guard workoutSession === self.session else { return }
      self.failed?((error as? HKError)?.code == .errorAnotherWorkoutSessionStarted)
    }
  }
  // Downhill sessions report each run as a segment event with its elevation change.
  func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {
    DispatchQueue.main.async {
      guard workoutBuilder === self.builder else { return }
      let events = workoutBuilder.workoutEvents
      let fresh = events.dropFirst(self.eventsSeen)
      self.eventsSeen = events.count
      let segments = fresh.compactMap { event -> Segment? in
        guard event.type == .segment else { return nil }
        // A value in an unexpected unit is skipped instead of crashing the workout.
        func value(_ key: String, _ unit: HKUnit) -> Double? {
          guard let q = event.metadata?[key] as? HKQuantity, q.is(compatibleWith: unit) else {
            return nil
          }
          return q.doubleValue(for: unit)
        }
        let speed = HKUnit.meter().unitDivided(by: .second())
        return Segment(
          start: event.dateInterval.start.seconds, end: event.dateInterval.end.seconds,
          drop: value(HKMetadataKeyElevationDescended, .meter()),
          average: value(HKMetadataKeyAverageSpeed, speed),
          maximum: value(HKMetadataKeyMaximumSpeed, speed),
          slope: value(HKMetadataKeyAlpineSlopeGrade, .percent()).map { $0 * 100 })
      }
      if !segments.isEmpty { self.found?(segments) }
    }
  }
  func workoutBuilder(
    _ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>
  ) {
    DispatchQueue.main.async {
      guard workoutBuilder === self.builder else { return }
      let rate = HKUnit.count().unitDivided(by: .minute())
      let stats = workoutBuilder.statistics(for: self.hr)
      self.metrics?(
        stats?.mostRecentQuantity()?.doubleValue(for: rate),
        stats?.averageQuantity()?.doubleValue(for: rate),
        stats?.maximumQuantity()?.doubleValue(for: rate),
        workoutBuilder.statistics(for: self.energy)?.sumQuantity()?.doubleValue(for: .kilocalorie())
      )
    }
  }
}

extension Workout {
  var wantsRoute: Bool {
    options.saveRoute == true && options.gps && !options.lab
      && (sport == .ski || sport == .golf && options.round)
  }
}
