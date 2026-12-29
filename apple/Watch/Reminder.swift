import UserNotifications
import WatchKit

// Local notifications, because the watch may have put the app to sleep by the time they are due.
@MainActor final class Reminder: NSObject, UNUserNotificationCenterDelegate {
  private let center = UNUserNotificationCenter.current()
  // UI tests must not meet a permission prompt.
  private let off = ProcessInfo.processInfo.environment["BUBU_TEST_RUN"] != nil
  override init() {
    super.init()
    if !off { center.delegate = self }
  }
  func ask() async {
    guard !off else { return }
    _ = try? await center.requestAuthorization(options: [.alert, .sound])
  }
  func set(_ alarms: [Quiet.Alarm]) {
    guard !off else { return }
    clear()
    let now = Date().seconds
    for (i, alarm) in alarms.enumerated() where alarm.time > now + 1 {
      send(alarm.text, id: "quiet\(i)", after: alarm.time - now)
    }
  }
  func now(_ text: String) {
    guard !off else { return }
    send(text, id: "car", after: nil)
  }
  func clear() {
    guard !off else { return }
    center.removePendingNotificationRequests(withIdentifiers: ["quiet0", "quiet1"])
    center.removeDeliveredNotifications(withIdentifiers: ["quiet0", "quiet1", "car"])
  }
  private func send(_ text: String, id: String, after seconds: Double?) {
    let content = UNMutableNotificationContent()
    content.title = "还在记录"
    content.body = text
    content.sound = .default
    let trigger = seconds.map { UNTimeIntervalNotificationTrigger(timeInterval: $0, repeats: false) }
    center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
  }
  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification
  ) async -> UNNotificationPresentationOptions { [.banner, .sound] }
}
