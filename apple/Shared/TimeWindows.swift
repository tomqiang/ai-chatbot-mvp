import Foundation

enum TimeWindows {
  // Overlapping asleep stages from several sources must not count twice.
  static func covered(_ intervals: [DateInterval], inside window: DateInterval) -> Double? {
    var cursor = window.start
    var seconds = 0.0
    for interval in intervals.sorted(by: { $0.start < $1.start }) {
      let start = max(cursor, interval.start)
      let end = min(interval.end, window.end)
      if end > start {
        seconds += end.timeIntervalSince(start)
        cursor = end
      }
    }
    return seconds > 0 ? seconds : nil
  }
}
