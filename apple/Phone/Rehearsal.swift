import Foundation

// Made-up records and a made-up account for UI tests. It exists only in a debug build on a
// simulator, only when a test asks for it, and only in the folder of that test run.
enum Rehearsal {
  #if DEBUG && targetEnvironment(simulator)
    private static let env = ProcessInfo.processInfo.environment
    static let on =
      env["BUBU_TEST_RUN"].flatMap(UUID.init(uuidString:)) != nil && env["BUBU_TEST_SEED"] != nil
    static let offline = on && env["BUBU_TEST_OFFLINE"] != nil
    static let credentials: Credentials? =
      on
      ? env["BUBU_TEST_ACCOUNT"].map { Credentials(access: "test", refresh: "test", owner: $0, web: "test") }
      : nil

    static func seed(_ store: Store) {
      // A second launch of the same run keeps what the test did in the first.
      guard on, (try? store.all().isEmpty) == true else { return }
      let owner = env["BUBU_TEST_ACCOUNT"] ?? ""
      let now = Date().seconds
      let wanted = (env["BUBU_TEST_SEED"] ?? "").split(separator: ",").map(String.init)
      // The first one named is the newest.
      for (i, name) in wanted.enumerated() {
        let start = now - Double(i + 1) * 7200
        var w = Workout(
          name == "conflict" ? .ski : name == "saved" ? .climb : .golf,
          owner: name == "guest" ? "" : owner, at: start)
        if w.sport == .golf {
          w.swings = (0..<56).map { Swing(time: start + Double($0), club: "7号铁", status: .real) }
        }
        if w.sport == .ski {
          w.runs = (0..<8).map {
            let at = start + Double($0) * 300
            return Run(start: at, end: at + 120, level: .blue, descent: 150)
          }
        }
        w.transition(.reviewing, at: start + 3000)
        w.transition(.completed, at: start + 3010)
        w.delivery = name == "conflict" ? .conflict : ["saved", "deleted"].contains(name) ? .synced : .received
        w.siteDeleted = name == "deleted" ? true : nil
        try? store.save(w)
        if name == "conflict" {
          var book = SiteHistory(owner: owner)
          book.rows = [
            SiteRow(
              id: UUID().uuidString, date: w.localDate, created: "2026-01-01T00:00:00Z",
              note: "网站上改过", minutes: 95, version: "test", sessions: [w.id, UUID()], sport: .ski,
              title: "滑雪", details: ["11 趟"])
          ]
          try? store.write(book, book.filename)
        }
      }
    }
  #else
    static let on = false, offline = false
    static let credentials: Credentials? = nil
    static func seed(_ store: Store) {}
  #endif
}
