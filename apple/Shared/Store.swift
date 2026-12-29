import Foundation

struct Store {
  let root: URL
  init(
    root: URL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("Sports")
  ) {
    #if DEBUG && targetEnvironment(simulator)
      if let run = ProcessInfo.processInfo.environment["BUBU_TEST_RUN"],
        UUID(uuidString: run) != nil
      {
        self.root = root.appendingPathComponent(run)
        return
      }
    #endif
    self.root = root
  }
  func prepare() throws {
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    var dir = root
    var flags = URLResourceValues()
    flags.isExcludedFromBackup = true
    try dir.setResourceValues(flags)
  }
  func file(_ name: String) -> URL { root.appendingPathComponent(name) }
  func write<T: Encodable>(_ item: T, _ name: String) throws {
    try prepare()
    let data = try JSONEncoder().encode(item)
    #if os(macOS)
      try data.write(to: file(name), options: .atomic)
    #else
      try data.write(
        to: file(name), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    #endif
  }
  func read<T: Decodable>(_ type: T.Type, _ name: String) throws -> T {
    try JSONDecoder().decode(type, from: Data(contentsOf: file(name)))
  }
  func name(_ id: UUID) -> String { id.uuidString + ".workout" }
  func save(_ w: Workout) throws { try write(w, name(w.id)) }
  // One unreadable file must not hide the others or stop a new workout. It stays on disk.
  func scan() throws -> (items: [Workout], damaged: [String]) {
    try prepare()
    var items = [Workout]()
    var damaged = [String]()
    for name in try FileManager.default.contentsOfDirectory(atPath: root.path)
    where name.hasSuffix(".workout") {
      if let w = try? read(Workout.self, name) { items.append(w) } else { damaged.append(name) }
    }
    return (items.sorted { $0.started > $1.started }, damaged)
  }
  func all() throws -> [Workout] { try scan().items }
  func recover() throws -> Workout? {
    guard var w = try all().first(where: { $0.phase != .completed }) else { return nil }
    if w.phase == .recording {
      w.transition(.interrupted, at: w.checkpoint)
      if let pending = w.openRun {
        w.addRun(pending)
        w.openRun = nil
      }
    }
    return w
  }
  func curve(_ id: UUID) -> URL { file(id.uuidString + ".curve") }
  func remove(_ id: UUID) throws {
    try FileManager.default.removeItem(at: file(name(id)))
    try? FileManager.default.removeItem(at: curve(id))
  }
  @discardableResult func receive(_ incoming: Workout) throws -> Workout {
    guard incoming.phase == .completed else { throw CocoaError(.fileReadCorruptFile) }
    var w = incoming
    if FileManager.default.fileExists(atPath: file(name(w.id)).path) {
      let old = try read(Workout.self, name(w.id))
      if old.linkedFromGuest == true, w.owner.isEmpty, old.started == w.started,
        old.sport == w.sport, old.revision > w.revision { return old }
      guard old.owner == w.owner else { throw CocoaError(.fileReadNoPermission) }
      if old.revision >= w.revision { return old }
    }
    w.delivery = .received
    try save(w)
    return w
  }
}
