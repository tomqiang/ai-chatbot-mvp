import Foundation
import SwiftUI
import WatchConnectivity

final class LinkManager: NSObject, ObservableObject, WCSessionDelegate {
  static let shared = LinkManager()
  let store = Store()
  @Published var ready = false
  @Published var reachable = false
  @Published var message = ""
  @Published var catalog = Catalog()
  @Published var history = [Workout]()
  @Published var labs = [URL]()
  #if os(iOS)
    var pairing: String {
      guard let wc, ready else { return "连接初始化中" }
      if !wc.isPaired { return "尚未配对手表" }
      return wc.isWatchAppInstalled ? "已配对并安装" : "已配对，等待安装手表应用"
    }
  #endif
  var onReceive: (() -> Void)?
  var onAccount: (() -> Void)?
  private var wc: WCSession? { WCSession.isSupported() ? .default : nil }
  // Records made without an account belong to this watch and iPhone. They show beside those of
  // whoever is signed in, and are never uploaded.
  var visible: [Workout] {
    history.filter { $0.belongs(to: catalog.owner) && $0.phase == .completed }
  }
  override init() {
    super.init()
    #if os(watchOS)
      catalog = (try? store.read(Catalog.self, "catalog")) ?? Catalog()
      #if DEBUG && targetEnvironment(simulator)
        pretend()
      #endif
    #else
      Rehearsal.seed(store)
    #endif
    reload()
    wc?.delegate = self
    wc?.activate()
  }
  func reload() {
    do {
      let found = try store.scan()
      history = found.items
      if !found.damaged.isEmpty && message.isEmpty {
        message = "有 \(found.damaged.count) 份旧记录读不出来，原件已保留"
      }
      labs = try FileManager.default.contentsOfDirectory(
        at: store.root, includingPropertiesForKeys: nil
      )
      .filter { url in
        guard url.pathExtension == "bqs" else { return false }
        let id = url.deletingPathExtension().lastPathComponent
        if let w = history.first(where: { $0.id.uuidString == id }) {
          return w.owner == catalog.owner && w.phase == .completed
        }
        return (try? store.read(String.self, id + ".owner")) == catalog.owner
      }
    } catch { message = "读取本地文件失败，请检查存储空间" }
  }
  func use(_ data: Catalog) {
    do {
      try store.write(data, "catalog")
      let changed = catalog.owner != data.owner
      #if os(iOS)
        if changed { Task { @MainActor in TrainingDisplay.shared.clear() } }
      #endif
      catalog = data
      reload()
      #if os(watchOS)
        if changed {
          onAccount?()
          retry()
        }
      #endif
      #if os(iOS)
        if ready, let wc, wc.isPaired && wc.isWatchAppInstalled {
          try wc.updateApplicationContext(["catalog": try JSONEncoder().encode(data)])
          if message == "设置尚未传到手表，请重试" { message = "" }
        }
      #endif
    } catch { message = "设置尚未传到手表，请重试" }
  }
  @discardableResult func update(_ w: Workout) -> Bool {
    do {
      try store.save(w)
      reload()
      return true
    } catch {
      message = "本地保存失败，请重试"
      return false
    }
  }
  func delete(_ w: Workout) {
    do {
      try store.write(w.revision, w.id.uuidString + ".deleted")
      if w.options.lab { try store.write(w.owner, w.id.uuidString + ".owner") }
      try store.remove(w.id)
      reload()
    } catch { message = "无法删除本机记录" }
  }
  func removeLab(_ url: URL) {
    do {
      try FileManager.default.removeItem(at: url)
      reload()
    } catch { message = "无法删除实验文件" }
  }
  #if os(watchOS)
    #if DEBUG && targetEnvironment(simulator)
      // UI tests name an account, and one that takes over later, instead of pairing an iPhone.
      private var pretending = false
      private func pretend() {
        let env = ProcessInfo.processInfo.environment
        guard env["BUBU_TEST_RUN"] != nil, let first = env["BUBU_TEST_ACCOUNT"] else { return }
        pretending = true
        catalog.owner = first
        guard let next = env["BUBU_TEST_NEXT_ACCOUNT"],
          let delay = env["BUBU_TEST_SWITCH_AFTER"].flatMap(Double.init)
        else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
          var data = Catalog()
          data.owner = next
          self.use(data)
        }
      }
    #endif
    private var sent: TrainingSignal?
    func broadcast(_ w: Workout, closing: Bool = false) {
      guard let wc, ready, let value = TrainingSignal(w, at: Date().seconds, closing: closing) else { return }
      if let old = sent, old.id == value.id, old.paused == value.paused, old.rest == value.rest,
        old.title == value.title, old.detail == value.detail, old.ended == value.ended,
        value.time - old.time < 30 { return }
      guard let bytes = try? JSONEncoder().encode(value) else { return }
      // Context replaces the last state when disconnected. No queue of outdated timers.
      do { try wc.updateApplicationContext(["live": bytes]); sent = value } catch { sent = nil }
      if wc.isReachable { wc.sendMessageData(bytes, replyHandler: nil, errorHandler: { _ in }) }
    }
    func sendLab(_ url: URL) {
      guard let wc, ready else {
        message = "手机尚未配对"
        return
      }
      wc.transferFile(
        url,
        metadata: ["lab": url.deletingPathExtension().lastPathComponent, "owner": catalog.owner])
      message = "实验文件已加入传输队列"
    }
    func retry(_ only: UUID? = nil) {
      guard let wc, ready else { return }
      for var w in visible
      where !w.options.lab {
        guard only == nil ? [.local, .queued, .failed].contains(w.delivery) : only == w.id else {
          continue
        }
        let id = w.id.uuidString
        if wc.outstandingFileTransfers.contains(where: {
          $0.file.metadata?["workout"] as? String == id
        }) {
          continue
        }
        do {
          if w.delivery != .synced { w.delivery = .queued }
          try store.save(w)
          let out = store.file(id + ".out")
          try store.write(w, id + ".out")
          wc.transferFile(out, metadata: ["workout": id, "revision": w.revision])
          let curve = store.curve(w.id)
          if FileManager.default.fileExists(atPath: curve.path),
            !wc.outstandingFileTransfers.contains(where: {
              $0.file.metadata?["curve"] as? String == id
            })
          {
            wc.transferFile(curve, metadata: ["curve": id])
          }
        } catch { message = "传输准备失败，记录仍在手表" }
      }
      reload()
    }
  #else
    func acknowledge(_ w: Workout) {
      guard ready else { return }
      wc?.transferUserInfo([
        "id": w.id.uuidString, "owner": w.owner, "revision": w.revision,
        "state": w.delivery.rawValue, "linkedGuest": w.linkedFromGuest == true,
        "siteDeleted": w.siteDeleted == true,
      ])
    }
    func sessionWatchStateDidChange(_ session: WCSession) {
      DispatchQueue.main.async { self.use(self.catalog) }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {
      DispatchQueue.main.async { self.ready = false }
    }
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
  #endif
  func session(
    _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    DispatchQueue.main.async {
      self.ready = activationState == .activated
      self.reachable = session.isReachable
      guard self.ready else {
        self.message = "手表连接尚未就绪"
        return
      }
      #if os(watchOS)
        self.session(session, didReceiveApplicationContext: session.receivedApplicationContext)
        self.retry()
      #else
        self.use(self.catalog)
        self.session(session, didReceiveApplicationContext: session.receivedApplicationContext)
      #endif
    }
  }
  func sessionReachabilityDidChange(_ session: WCSession) {
    DispatchQueue.main.async {
      self.reachable = session.isReachable
      #if os(watchOS)
        if self.reachable { self.retry() }
      #endif
    }
  }
  func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
    #if os(watchOS)
      #if DEBUG && targetEnvironment(simulator)
        if pretending { return }
      #endif
      guard let bytes = context["catalog"] as? Data,
        let data = try? JSONDecoder().decode(Catalog.self, from: bytes)
      else { return }
      DispatchQueue.main.async { self.use(data) }
    #else
      if let data = context["live"] as? Data { self.session(session, didReceiveMessageData: data) }
    #endif
  }
  #if os(iOS)
    func session(_ session: WCSession, didReceiveMessageData data: Data) {
      guard let value = try? JSONDecoder().decode(TrainingSignal.self, from: data) else { return }
      Task { @MainActor in
        if self.history.contains(where: { $0.id == value.id && $0.phase == .completed }) { return }
        TrainingDisplay.shared.accept(value, owner: self.catalog.owner)
      }
    }
  #endif
  func session(_ session: WCSession, didReceiveUserInfo info: [String: Any]) {
    #if os(watchOS)
      DispatchQueue.main.async {
        guard let id = info["id"] as? String, let raw = info["state"] as? String,
          let state = Delivery(rawValue: raw),
          var w = self.history.first(where: { $0.id.uuidString == id }),
          let owner = info["owner"] as? String, let rev = info["revision"] as? Int,
          w.acceptReceipt(state, revision: rev, owner: owner, linked: info["linkedGuest"] as? Bool == true,
            currentAccount: self.catalog.owner, deleted: info["siteDeleted"] as? Bool == true)
        else { return }
        self.update(w)
      }
    #endif
  }
  func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
    #if os(watchOS)
      if fileTransfer.file.fileURL.pathExtension == "out" {
        try? FileManager.default.removeItem(at: fileTransfer.file.fileURL)
      }
      let sent = fileTransfer.file.metadata
      DispatchQueue.main.async {
        if error != nil { self.message = "传输中断，可从记录重试" }
        // Corrected while the older copy was still on its way.
        if let id = sent?["workout"] as? String, let revision = sent?["revision"] as? Int,
          let w = self.history.first(where: { $0.id.uuidString == id }), w.revision > revision,
          [.local, .queued].contains(w.delivery)
        {
          self.retry(w.id)
        }
      }
    #endif
  }
  func session(_ session: WCSession, didReceive file: WCSessionFile) {
    #if os(iOS)
      // The temporary URL is only valid during this delegate callback.
      do {
        try store.prepare()
        if let id = file.metadata?["lab"] as? String, UUID(uuidString: id) != nil,
          let owner = file.metadata?["owner"] as? String
        {
          let url = store.file(id + ".bqs")
          if !FileManager.default.fileExists(atPath: url.path) {
            try store.write(owner, id + ".owner")
            try FileManager.default.moveItem(at: file.fileURL, to: url)
          }
          DispatchQueue.main.async { self.reload() }
        } else if let id = (file.metadata?["curve"] as? String).flatMap(UUID.init) {
          let deleted = store.file(id.uuidString + ".deleted").path
          guard !FileManager.default.fileExists(atPath: deleted) else { return }
          try? FileManager.default.removeItem(at: store.curve(id))
          try FileManager.default.moveItem(at: file.fileURL, to: store.curve(id))
        } else {
          let w = try JSONDecoder().decode(Workout.self, from: Data(contentsOf: file.fileURL))
          guard !w.options.lab, w.id.uuidString == file.metadata?["workout"] as? String else {
            return
          }
          let receive = {
            do {
              if FileManager.default.fileExists(
                atPath: self.store.file(w.id.uuidString + ".deleted").path)
              {
                return
              }
              let saved = try self.store.receive(w)
              self.reload()
              self.acknowledge(saved)
              Task { @MainActor in
                if TrainingDisplay.shared.signal?.id == saved.id { TrainingDisplay.shared.clear() }
              }
              self.onReceive?()
            } catch { self.message = "接收失败，请从手表重试" }
          }
          if Thread.isMainThread { receive() } else { DispatchQueue.main.sync(execute: receive) }
        }
      } catch { DispatchQueue.main.async { self.message = "接收文件失败" } }
    #endif
  }
}
