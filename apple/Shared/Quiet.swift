import Foundation

// When to say that a record is still running although the sport seems to be over.
struct Quiet {
  struct Alarm: Equatable { var time: Double, text: String }
  static let idle = 45 * 60.0, again = 120 * 60.0, paused = 30 * 60.0,
    unsaved = 5 * 60.0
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
  // `watched` is false while nothing keeps the app awake. Then it can't know whether the person
  // stopped, only that it has not been counting.
  func alarms(_ w: Workout, watched: Bool = true) -> [Alarm] {
    guard !w.options.lab else { return [] }
    // Nothing reaches the iPhone before the last step, whatever the sport.
    if w.phase == .reviewing {
      return [Alarm(time: w.checkpoint + Self.unsaved, text: "这场还没保存。打开后点「保存记录」。")]
    }
    guard w.sport == .ski || w.sport == .climb else { return [] }
    switch w.phase {
    case .recording:
      guard watched else {
        let text = "放下手腕这段时间没在数。打开核对一下，不滑了就结束并保存。"
          .replacingOccurrences(of: "滑", with: w.sport == .ski ? "滑" : "爬")
        return [Alarm(time: last + Self.idle, text: text), Alarm(time: last + Self.again, text: text)]
      }
      let what = w.sport == .ski ? "没滑了" : "没爬了"
      return [
        Alarm(time: last + Self.idle, text: "45 分钟" + what + "，还在记录。要结束吗？"),
        Alarm(time: last + Self.again, text: "两小时" + what + "，还在记录。要结束吗？"),
      ]
    // A pause that the person did not ask for is said sooner, and both are said twice.
    case .paused, .interrupted:
      let unasked = w.phase == .interrupted || w.lapse != nil
      return [
        Alarm(
          time: w.checkpoint + (unasked ? Self.unsaved : Self.paused),
          text: unasked ? "记录停着，现在没在数。要继续还是结束？" : "暂停半小时了。要继续还是结束？"),
        Alarm(time: w.checkpoint + Self.again, text: "停了两小时了。要继续还是结束？"),
      ]
    default: return []
    }
  }
}
