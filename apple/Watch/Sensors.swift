import CoreLocation
import CoreMotion
import WatchKit

// Sensor timestamps count from boot. That clock can stop while the watch sleeps, so convert each
// sample against the current time instead of once at the start.
private func wall(_ timestamp: TimeInterval) -> Double {
  timestamp + Date().seconds - ProcessInfo.processInfo.systemUptime
}

final class Sensors: NSObject, CLLocationManagerDelegate {
  let standard = CMMotionManager(), batch = CMBatchedSensorManager(), altimeter = CMAltimeter()
  let location = CLLocationManager()
  private let queue = OperationQueue()
  private let serial = DispatchQueue(label: "sports.sample", qos: .userInitiated)
  private var writer: LabWriter?, curve: CurveWriter?, analysis = Analysis()
  private var sport = Sport.ski, club = "", requestedGPS = false, generation = UUID()
  private var errors = Set<String>()
  var routeHandler: (([CLLocation]) -> Void)?
  var issue = "", bytes: UInt64 = 0
  override init() {
    super.init()
    queue.maxConcurrentOperationCount = 1
    location.delegate = self
    WKInterfaceDevice.current().isBatteryMonitoringEnabled = true
  }
  var capabilities: [String] {
    let d = WKInterfaceDevice.current()
    let flags = [
      ("动作", standard.isDeviceMotionAvailable), ("加速度", standard.isAccelerometerAvailable),
      ("陀螺仪", standard.isGyroAvailable), ("相对高度", CMAltimeter.isRelativeAltitudeAvailable()),
      ("绝对高度", CMAltimeter.isAbsoluteAltitudeAvailable()),
      ("批量动作", CMBatchedSensorManager.isDeviceMotionSupported),
      ("批量加速度", CMBatchedSensorManager.isAccelerometerSupported),
    ]
    let permission = [0: "未申请", 1: "受限", 2: "拒绝", 3: "允许"]
    return [
      "\(d.model) · watchOS \(d.systemVersion)",
      "定位 "
        + ([.authorizedAlways, .authorizedWhenInUse].contains(location.authorizationStatus)
          ? "允许" : "未授权"),
      "气压 " + (permission[CMAltimeter.authorizationStatus().rawValue] ?? "未知"),
      "批量 " + (permission[CMBatchedSensorManager.authorizationStatus.rawValue] ?? "未知"),
    ] + flags.map { $0.0 + ($0.1 ? " 可用" : " 不可用") }
  }
  var battery: Double? {
    let b = WKInterfaceDevice.current().batteryLevel
    return b < 0 ? nil : Double(b) * 100
  }
  private func push(_ sample: Sample, _ token: UUID) {
    serial.async {
      guard token == self.generation else { return }
      self.analysis.feed(sample, sport: self.sport, club: self.club)
      do { try self.writer?.append(sample) } catch {
        self.errors.insert("实验写入失败")
        self.writer = nil
      }
    }
  }
  private func warn(_ message: String) { serial.async { self.errors.insert(message) } }
  func mark(_ text: String) { push(Sample(Date().seconds, .marker, [], text), generation) }
  func heart(_ bpm: Double) { push(Sample(Date().seconds, .heart, [bpm]), generation) }
  func attempt() {
    serial.sync {
      let now = Date().seconds
      analysis.climb.begin(now)
      analysis.trace.append(Curve.Point(t: now, kind: .begin))
    }
    mark("开始尝试")
  }
  func finishAttempt() -> Climb? {
    serial.sync {
      let now = Date().seconds
      analysis.trace.append(Curve.Point(t: now, kind: .finish))
      return analysis.climb.finish(now)
    }
  }
  // The questions the system may still ask. Locking the screen under one would leave it stuck.
  var settled: Bool {
    CMAltimeter.authorizationStatus() != .notDetermined
      && (!requestedGPS || location.authorizationStatus != .notDetermined)
  }
  var refused: Bool {
    CMAltimeter.authorizationStatus() == .denied || CMAltimeter.authorizationStatus() == .restricted
  }
  var locating: Bool { location.allowsBackgroundLocationUpdates }
  func changeClub(_ value: String) { serial.sync { club = value } }
  func snapshot(finishRun: Bool = false) -> Analysis {
    serial.sync {
      if finishRun {
        analysis.closeRun()
        analysis.trace.append(Curve.Point(t: Date().seconds, kind: .finish))
      }
      do { try curve?.append(analysis.trace) } catch {
        errors.insert("高度曲线没存下来")
        curve = nil
      }
      analysis.trace.removeAll(keepingCapacity: true)
      do { try writer?.flush() } catch { errors.insert("实验写入失败") }
      bytes = writer?.bytes ?? bytes
      issue = errors.sorted().joined(separator: " · ")
      let result = analysis
      analysis.candidates.removeAll()
      analysis.suggestions.removeAll()
      analysis.climbs.removeAll()
      return result
    }
  }
  func start(_ w: Workout, healthRunning: Bool) {
    let token = UUID()
    let o = w.options
    let offset = Date().seconds - ProcessInfo.processInfo.systemUptime
    let low = o.saver || (battery ?? 100) < 15
    serial.sync {
      bytes = 0
      generation = token
      errors = []
      analysis = Analysis()
      if !o.lab && (w.sport == .ski || w.sport == .climb) {
        let now = Date().seconds
        analysis.trace.append(Curve.Point(t: now, kind: .restart))
        do { curve = try CurveWriter(Store().curve(w.id), at: now) } catch {
          errors.insert("高度曲线没存下来")
        }
      }
      analysis.climb.auto = o.detect
      analysis.golf.counting = w.sport == .golf && !o.round
      sport = w.sport
      club = o.club
      if o.lab {
        do {
          let store = Store()
          try store.prepare()
          writer = try LabWriter(store.file(w.id.uuidString + ".bqs"))
          try writer?.append(
            Sample(
              Date().seconds, .info, [offset],
              w.sport.title + " · " + WKInterfaceDevice.current().systemVersion))
        } catch { errors.insert("无法打开实验文件") }
      }
    }
    requestedGPS = o.gps && (w.sport == .ski || (w.sport == .golf && o.round) || o.lab)
    if requestedGPS {
      location.desiredAccuracy = low ? kCLLocationAccuracyHundredMeters : kCLLocationAccuracyBest
      location.distanceFilter = low ? 25 : 4
      if location.authorizationStatus == .notDetermined {
        location.requestWhenInUseAuthorization()
      } else {
        locationManagerDidChangeAuthorization(location)
      }
    }
    if w.sport == .ski || w.sport == .climb || o.lab {
      if CMAltimeter.isRelativeAltitudeAvailable() {
        altimeter.startRelativeAltitudeUpdates(to: queue) { [weak self] d, _ in
          guard let d else {
            self?.warn("气压不可用")
            return
          }
          self?.push(
            Sample(
              wall(d.timestamp), .altitude,
              [d.relativeAltitude.doubleValue, d.pressure.doubleValue]), token)
        }
      }
      if o.lab && CMAltimeter.isAbsoluteAltitudeAvailable() {
        altimeter.startAbsoluteAltitudeUpdates(to: queue) { [weak self] d, _ in
          if let d {
            self?.push(Sample(wall(d.timestamp), .absolute, [d.altitude, d.accuracy]), token)
          }
        }
      }
    }
    guard o.lab || (o.detect && (w.sport == .golf || w.sport == .climb)) else { return }
    // The jolt of a ball lasts a few thousandths of a second, so the range uses the fast sensors
    // whenever a workout session allows them.
    let range = w.sport == .golf && !o.round && o.detect
    let high = (o.highRate || range) && !low && healthRunning && (w.sport == .golf || o.lab)
    let interval = low ? 0.05 : w.sport == .golf || o.lab ? 0.01 : 0.04
    let motion: (CMDeviceMotion) -> Void = { [weak self] d in
      let a = d.userAcceleration
      let g = d.gravity
      let r = d.rotationRate
      let q = d.attitude.quaternion
      self?.push(
        Sample(
          wall(d.timestamp), .motion,
          [a.x, a.y, a.z, r.x, r.y, r.z, g.x, g.y, g.z, q.x, q.y, q.z, q.w]), token)
    }
    let accel: (CMAccelerometerData) -> Void = { [weak self] d in
      let a = d.acceleration
      self?.push(Sample(wall(d.timestamp), .acceleration, [a.x, a.y, a.z]), token)
    }
    standard.deviceMotionUpdateInterval = interval
    standard.accelerometerUpdateInterval = interval
    let fallback: (Bool) -> Void = { [weak self] device in
      guard let self, self.generation == token else { return }
      if device && self.standard.isDeviceMotionAvailable {
        self.standard.startDeviceMotionUpdates(to: self.queue) { d, _ in if let d { motion(d) } }
      } else if !device && self.standard.isAccelerometerAvailable {
        self.standard.startAccelerometerUpdates(to: self.queue) { d, _ in if let d { accel(d) } }
      }
    }
    if high && CMBatchedSensorManager.isDeviceMotionSupported {
      batch.startDeviceMotionUpdates { [weak self] items, error in
        if error != nil {
          DispatchQueue.main.async {
            self?.batch.stopDeviceMotionUpdates()
            fallback(true)
            self?.warn("已改用常规动作")
          }
        }
        items?.forEach(motion)
      }
    } else {
      fallback(true)
    }
    if o.lab || high {
      if high && CMBatchedSensorManager.isAccelerometerSupported {
        batch.startAccelerometerUpdates { [weak self] items, error in
          if error != nil {
            DispatchQueue.main.async {
              self?.batch.stopAccelerometerUpdates()
              fallback(false)
              self?.warn("已改用常规加速度")
            }
          }
          items?.forEach(accel)
        }
      } else {
        fallback(false)
      }
    }
    if o.lab && standard.isGyroAvailable {
      standard.gyroUpdateInterval = interval
      standard.startGyroUpdates(to: queue) { [weak self] d, _ in
        if let d {
          let r = d.rotationRate
          self?.push(Sample(wall(d.timestamp), .gyro, [r.x, r.y, r.z]), token)
        }
      }
    }
  }
  func stop() -> Analysis {
    standard.stopDeviceMotionUpdates()
    standard.stopAccelerometerUpdates()
    standard.stopGyroUpdates()
    batch.stopAccelerometerUpdates()
    batch.stopDeviceMotionUpdates()
    altimeter.stopRelativeAltitudeUpdates()
    altimeter.stopAbsoluteAltitudeUpdates()
    requestedGPS = false
    location.stopUpdatingLocation()
    location.allowsBackgroundLocationUpdates = false
    serial.sync {
      generation = UUID()
      if let swing = analysis.golf.end() { analysis.candidates.append(swing) }
      do { try writer?.close() } catch { errors.insert("实验保存失败") }
      writer = nil
    }
    let result = snapshot(finishRun: true)
    serial.sync {
      try? curve?.close()
      curve = nil
    }
    return result
  }
  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard requestedGPS else { return }
    if [.authorizedWhenInUse, .authorizedAlways].contains(manager.authorizationStatus) {
      // A workout session alone does not deliver locations with the wrist down.
      manager.allowsBackgroundLocationUpdates = true
      manager.startUpdatingLocation()
    } else if manager.authorizationStatus != .notDetermined {
      warn("定位未授权")
    }
  }
  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    warn("定位暂不可用")
  }
  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard requestedGPS else { return }
    routeHandler?(locations)
    for d in locations where abs(d.timestamp.timeIntervalSinceNow) < 15 {
      push(
        Sample(
          d.timestamp.seconds, .gps,
          [
            d.coordinate.latitude, d.coordinate.longitude, d.horizontalAccuracy, d.verticalAccuracy,
            d.speed, d.altitude,
          ]), generation)
    }
  }
}
