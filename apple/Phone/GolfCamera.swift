import AVFoundation
import SwiftUI

// Silent recordings in the app's protected, excluded-from-backup folder. No photo library access.
// AVFoundation session and recorder state are confined to queue. Published UI state runs on main.
final class GolfCamera: NSObject, ObservableObject, AVCaptureFileOutputRecordingDelegate,
  @unchecked Sendable
{
  let session = AVCaptureSession()
  private let output = AVCaptureMovieFileOutput()
  private let queue = DispatchQueue(label: "sports.camera")
  private var firstFrame: Date?
  private var pending: (UUID, String)?
  @MainActor @Published var ready = false
  @MainActor @Published var recording = false
  @MainActor @Published var saving = false
  @MainActor @Published var error = ""
  @MainActor @Published var latest: SwingFilm?

  func open() async {
    guard await AVCaptureDevice.requestAccess(for: .video) else {
      await MainActor.run { self.error = "请在系统设置中允许相机访问。" }
      return
    }
    guard !Task.isCancelled else { return }
    queue.async {
      if self.session.inputs.isEmpty {
        guard
          let camera = AVCaptureDevice.default(
            .builtInWideAngleCamera, for: .video, position: .back),
          let input = try? AVCaptureDeviceInput(device: camera), self.session.canAddInput(input)
        else {
          self.fail("无法打开后置摄像头。")
          return
        }
        self.session.sessionPreset = .hd1280x720
        self.session.addInput(input)
        guard self.session.canAddOutput(self.output) else {
          self.fail("无法录制视频。")
          return
        }
        self.session.addOutput(self.output)
        if let connection = self.output.connection(with: .video),
          connection.isVideoRotationAngleSupported(90)
        {
          connection.videoRotationAngle = 90
        }
        self.output.maxRecordedDuration = CMTime(seconds: 180, preferredTimescale: 600)
        self.output.minFreeDiskSpaceLimit = 150_000_000
      }
      self.session.startRunning()
      let running = self.session.isRunning
      DispatchQueue.main.async {
        self.ready = running
        if !running { self.error = "摄像头暂不可用。" }
      }
    }
  }
  @MainActor func record(owner: String) {
    guard ready, !recording, !saving else { return }
    let id = UUID()
    let store = LinkManager.shared.store
    do { try store.prepare() } catch {
      self.error = "请检查存储空间。"
      return
    }
    let url = store.file(id.uuidString + ".mov")
    recording = true
    error = ""
    queue.async {
      self.firstFrame = nil
      self.pending = (id, owner)
      self.output.startRecording(to: url, recordingDelegate: self)
    }
  }
  @MainActor func stop(close: Bool = false) {
    if recording { saving = true }
    if close { ready = false }
    queue.async {
      if self.output.isRecording { self.output.stopRecording() }
      if close && self.session.isRunning { self.session.stopRunning() }
    }
  }
  func fileOutput(
    _ output: AVCaptureFileOutput, didStartRecordingTo fileURL: URL,
    from connections: [AVCaptureConnection]
  ) {
    let now = Date()
    queue.async { self.firstFrame = now }
  }
  private func fail(_ message: String) {
    DispatchQueue.main.async {
      self.recording = false
      self.saving = false
      self.error = message
    }
  }
  func fileOutput(
    _ output: AVCaptureFileOutput, didFinishRecordingTo url: URL,
    from connections: [AVCaptureConnection], error: Error?
  ) {
    let success =
      error == nil
      || (error as NSError?)?.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool == true
    queue.async {
      guard success, let (id, owner) = self.pending, let start = self.firstFrame else {
        try? FileManager.default.removeItem(at: url)
        self.fail("录像未完成，请检查空间后重试。")
        return
      }
      self.pending = nil
      Task {
        do {
          let duration = try await AVURLAsset(url: url).load(.duration).seconds
          guard duration.isFinite, duration > 0 else { throw CocoaError(.fileReadCorruptFile) }
          let movie = SwingFilm(id: id, owner: owner, started: start.seconds, duration: duration)
          let store = Store(root: url.deletingLastPathComponent())
          try FileManager.default.setAttributes(
            [.protectionKey: FileProtectionType.complete], ofItemAtPath: url.path)
          try store.write(movie, id.uuidString + ".film")
          await MainActor.run {
            self.latest = movie
            self.recording = false
            self.saving = false
          }
        } catch {
          try? FileManager.default.removeItem(at: url)
          self.fail("保存失败，请检查存储空间。")
        }
      }
    }
  }
}

private final class Viewfinder: UIView {
  override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
  var preview: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
}
private struct CameraPreview: UIViewRepresentable {
  let session: AVCaptureSession
  func makeUIView(context: Context) -> Viewfinder {
    let view = Viewfinder()
    view.preview.videoGravity = .resizeAspect
    view.preview.session = session
    return view
  }
  func updateUIView(_ view: Viewfinder, context: Context) {}
}

struct CaptureGolf: View {
  let owner: String
  @Environment(\.dismiss) private var dismiss
  @Environment(\.scenePhase) private var phase
  @StateObject private var camera = GolfCamera()
  var body: some View {
    VStack(spacing: 16) {
      Text("竖放手机，让全身和球杆入镜").font(.headline)
      CameraPreview(session: camera.session).background(.black)
      if !camera.error.isEmpty { Text(camera.error).foregroundStyle(.orange) }
      Text(camera.recording ? "正在录像 · 最长 3 分钟" : "在手表开始练习，准备好后点录像。无声视频仅存本机。")
        .font(.subheadline).foregroundStyle(.secondary)
      Button {
        if camera.recording { camera.stop() } else { camera.record(owner: owner) }
      } label: {
        Label(
          camera.saving ? "正在保存" : camera.recording ? "停止并保存" : "开始录像",
          systemImage: camera.recording ? "stop.fill" : "record.circle"
        ).frame(maxWidth: .infinity)
      }.buttonStyle(.borderedProminent).tint(.red).disabled(!camera.ready || camera.saving)
      Button("返回") { dismiss() }.disabled(camera.recording || camera.saving)
    }.padding().interactiveDismissDisabled(camera.recording || camera.saving)
      .task(id: phase == .background) { if phase != .background { await camera.open() } }
      .onChange(of: phase) { _, new in if new == .background { camera.stop(close: true) } }
      .onChange(of: camera.latest) { _, film in if film != nil { dismiss() } }
      .onChange(of: camera.recording) { _, recording in
        UIApplication.shared.isIdleTimerDisabled = recording
      }
      .onDisappear {
        UIApplication.shared.isIdleTimerDisabled = false
        camera.stop(close: true)
      }
  }
}
