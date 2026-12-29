import Foundation

// When to say that a record is still running although the sport seems to be over.
struct Quiet {
  struct Alarm: Equatable { var time: Double, text: String }
  static let idle = 45 * 60.0, again = 120 * 60.0, paused = 30 * 60.0
  private(set) var last: Double
  private var drove = false
  init(at now: Double) { last = now }
  // True when a new sign of sport moved the reminders far enough to set them again.
  private var planned = -Double.infinity
  mutating func active(_ now: Double) -> Bool {
    last = max(last, now)
    guard last - planned >= 60 else { return false }
    planned = last
    return true
  }
  // Said once per drive.
  mutating func driving(_ yes: Bool) -> Bool {
    defer { drove = yes }
    return yes && !drove
  }
  func alarms(_ w: Workout) -> [Alarm] {
    guard w.sport == .ski || w.sport == .climb, !w.options.lab else { return [] }
    switch w.phase {
    case .recording:
      let what = w.sport == .ski ? "没滑了" : "没爬了"
      return [
        Alarm(time: last + Self.idle, text: "45 分钟" + what + "，还在记录。要结束吗？"),
        Alarm(time: last + Self.again, text: "两小时" + what + "，还在记录。要结束吗？"),
      ]
    case .paused:
      return [Alarm(time: w.checkpoint + Self.paused, text: "暂停半小时了。要继续还是结束？")]
    default: return []
    }
  }
}
