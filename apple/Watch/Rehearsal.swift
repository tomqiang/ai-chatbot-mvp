import Foundation

// Made-up swings for UI tests, because a simulator has no motion sensor. They exist only in a debug
// build on a simulator, only when a test asks for them, and only in the folder of that test run.
extension Workout {
  mutating func rehearse() {
    #if DEBUG && targetEnvironment(simulator)
      let env = ProcessInfo.processInfo.environment
      guard env["BUBU_TEST_RUN"].flatMap(UUID.init(uuidString:)) != nil,
        let wanted = env["BUBU_TEST_SWING"], sport == .golf, !options.round, !options.lab
      else { return }
      let now = Date().seconds
      func swing(_ ago: Double, _ status: Shot, _ club: String) -> Swing {
        Swing(
          time: now - ago, club: club, status: status, back: 0.93, down: 0.3, rotation: 17,
          turn: 142, hand: 7)
      }
      swings = (0..<36).map { swing(400 - Double($0) * 10, .real, options.club) }
      if wanted == "practice" { swings.append(swing(0, .practice, options.club)) }
      // The longest line there is: another club, and only a practice swing.
      if wanted == "other" { swings.append(swing(20, .practice, options.club == "混合杆" ? "7号铁" : "混合杆")) }
    #endif
  }
}
