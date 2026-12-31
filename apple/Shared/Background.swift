import Foundation

// The watch stops an app soon after the wrist drops. Only a running health workout keeps it
// counting, or, on the snow, locating. These are the ways that can fail while the person believes
// everything is being recorded.
enum Gap: Equatable {
  // Not allowed to store a workout, could not be started, ended before the record did, or ended
  // because another app started one. The watch runs only one at a time.
  case denied, failed, cut, taken
  // The app was found to have been asleep for this many seconds.
  case slept(Double)
  // Motion and fitness data, which the height comes from, was refused.
  case motion

  func loss(_ sport: Sport) -> String {
    if self == .motion { return sport == .ski ? "数不到趟，请自己点" : "认不出攀爬，请自己点" }
    switch sport {
    case .ski: return "放下手腕会漏趟"
    case .climb: return "放下手腕会漏记攀爬"
    case .golf: return "放下手腕会漏球"
    case .strength: return "放下手腕时，休息到点不会震"
    }
  }
  var reason: String {
    switch self {
    case .denied: "没允许写入苹果健康"
    case .failed: "后台训练没开成"
    case .cut: "后台训练中途断了"
    case .taken: "另一个训练应用正在用，这边现在记不了"
    case .slept(let s): "刚才约 \(max(1, Int((s / 60).rounded()))) 分钟没在记"
    case .motion: "没允许读取动作与健身"
    }
  }
  func advice(healthOn: Bool) -> String {
    switch self {
    case .denied: "在 iPhone 的健康 App 里允许后，再开一场"
    case .failed: "结束这场，再开一场试试"
    case .cut: "点「继续运动」会重新打开"
    case .taken: "先结束那边的训练，再把这场结束重开"
    case .slept:
      healthOn ? "结束这场，再开一场试试" : "再开一场前，打开「保存到苹果健康」"
    case .motion: "在手表的隐私设置里允许"
    }
  }
  // Kept with the record, so that a low count can be explained later.
  var note: String { reason + "，可能漏记" }
}

extension Options {
  // Whether something is counted without a tap, which needs the app to stay awake.
  func countsItself(_ sport: Sport) -> Bool {
    detect && !lab && (sport == .ski || sport == .climb || sport == .golf && !round)
  }
  // Settings are stored at every start, so those saved while this was off by default would keep it
  // off. It is switched on once. Whatever the person picks afterwards stays.
  mutating func backgroundByDefault() {
    guard background == nil, !lab else { return }
    health = true
    background = true
  }
}

extension Workout {
  // Minutes in which the app was asleep although the record was running.
  var missedText: String? {
    guard let missed, missed >= 60 else { return nil }
    return "约 \(Int((missed / 60).rounded())) 分钟没在记"
  }
  // Finds out from the time since the last look, which is a second when all is well.
  mutating func slept(_ away: Double) -> Bool {
    guard phase == .recording, options.countsItself(sport), away > 10 else { return false }
    missed = (missed ?? 0) + away
    return away > 60
  }
}
