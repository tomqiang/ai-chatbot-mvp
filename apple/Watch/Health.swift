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
  var failed: (() -> Void)?
  var running: Bool { session?.state == .running }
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
    s.delegate = self
    b.delegate = self
    b.dataSource = HKLiveWorkoutDataSource(
      healthStore: store, workoutConfiguration: s.workoutConfiguration)
  }
  @MainActor func recover(routeEnabled: Bool) async -> Bool {
    guard HKHealthStore.isHealthDataAvailable(), !attached,
      let s = try? await store.recoverActiveWorkoutSession(), s.state != .ended
    else { return false }
    attach(s)
    if routeEnabled {
      route = builder?.seriesBuilder(for: HKSeriesType.workoutRoute()) as? HKWorkoutRouteBuilder
    }
    if running { s.pause() }
    return true
  }
  @MainActor func start(_ w: Workout) async throws {
    guard HKHealthStore.isHealthDataAvailable(), !attached else {
      throw CocoaError(.featureUnsupported)
    }
    routeError = false
    var write: Set<HKSampleType> = [HKObjectType.workoutType()]
    if w.wantsRoute { write.insert(HKSeriesType.workoutRoute()) }
    try await store.requestAuthorization(toShare: write, read: [hr, energy])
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
  func pause() { session?.pause() }
  func resume() { session?.resume() }
  func discard() {
    let s = session
    let b = builder
    session = nil
    builder = nil
    route = nil
    pendingRoute = nil
    s?.end()
    b?.discardWorkout()
  }
  @MainActor func finish(_ end: Double) async throws -> UUID? {
    guard let b = builder, let s = session else { return nil }
    session = nil
    builder = nil
    s.end()
    await pendingRoute?.value
    route = nil
    pendingRoute = nil
    try await b.endCollection(at: Date(timeIntervalSince1970: end))
    return try await b.finishWorkout()?.uuid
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
      self.failed?()
    }
  }
  func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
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
