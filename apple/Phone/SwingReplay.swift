import AVKit
import SwiftUI
import Vision

struct GolfFilms: View {
  @EnvironmentObject var link: LinkManager
  let workout: Workout?
  @State private var movies: [SwingFilm] = []
  @State private var shooting = false
  @State private var deleting: SwingFilm?
  @State private var error = ""
  private var workouts: [Workout] {
    if let workout { return link.visible.filter { $0.id == workout.id } }
    return link.visible.filter { $0.sport == .golf && !$0.options.lab }
  }
  private func url(_ movie: SwingFilm) -> URL { link.store.file(movie.id.uuidString + ".mov") }
  // Films of this account on this phone, or only those that show a swing of one session.
  static func films(_ link: LinkManager, for workout: Workout?) throws -> [SwingFilm] {
    try link.store.prepare()
    let names = try FileManager.default.contentsOfDirectory(atPath: link.store.root.path)
    return names.filter { $0.hasSuffix(".film") }.compactMap { name in
      guard let film = try? link.store.read(SwingFilm.self, name),
        name == film.id.uuidString + ".film",
        film.owner == link.catalog.owner || film.owner.isEmpty,
        FileManager.default.fileExists(
          atPath: link.store.file(film.id.uuidString + ".mov").path)
      else { return nil }
      if let workout, film.clips(for: workout).isEmpty { return nil }
      return film
    }.sorted { $0.started > $1.started }
  }
  private func reload() {
    do { movies = try Self.films(link, for: workout) } catch { self.error = "无法读取本机录像。" }
  }
  var body: some View {
    List {
      if workout == nil {
        Section {
          Button {
            shooting = true
          } label: {
            Label("拍摄挥杆", systemImage: "video.fill")
          }
        } footer: {
          Text("拍摄时保持手机前台。结束后在手表保存训练，收到记录后按时间自动匹配。视频不会上传。")
        }
      }
      if !error.isEmpty { Text(error).foregroundStyle(.orange) }
      if movies.isEmpty {
        ContentUnavailableView(
          "暂无匹配视频", systemImage: "film",
          description: Text("需要在挥杆时使用「今天 → 挥杆录像」拍摄。"))
      }
      ForEach(movies) { film in
        let matches = workouts.flatMap { film.clips(for: $0) }
        Section {
          NavigationLink {
            FilmPlayer(url: url(film), clip: nil)
          } label: {
            Label("完整录像 · \(Int(film.duration.rounded())) 秒", systemImage: "play.rectangle")
          }
          ForEach(workouts) { w in
            ForEach(film.clips(for: w)) { clip in
              NavigationLink {
                FilmPlayer(url: url(film), clip: clip)
              } label: {
                VStack(alignment: .leading) {
                  Text("第 \(clip.number) 杆 · \(clip.swing.club) · \(clip.swing.status.rawValue)")
                  Text(w.handSpeed(clip.swing).map { "手速约 " + $0 } ?? "手速未测到")
                    .font(.caption).foregroundStyle(.secondary)
                }
              }
            }
          }
          if matches.isEmpty { Text("等待时间重合的手表记录").font(.footnote).foregroundStyle(.secondary) }
          if workout == nil {
            DisclosureGroup("校准与管理") {
              Stepper(
                "画面偏移 " + number(film.adjustment, " 秒"),
                value: Binding(
                  get: { film.adjustment },
                  set: {
                    var copy = film
                    copy.adjustment = $0
                    do {
                      try link.store.write(copy, copy.id.uuidString + ".film")
                      reload()
                    } catch { self.error = "校准保存失败" }
                  }), in: -5...5, step: 0.1)
              Text("击球画面偏早时增加偏移，偏晚时减小。").font(.caption)
              Button("删除本机录像", role: .destructive) { deleting = film }
            }
          }
        } header: {
          Text(
            Date(timeIntervalSince1970: film.started).formatted(date: .abbreviated, time: .standard)
          )
        }
      }
    }.navigationTitle("挥杆录像").onAppear { reload() }
      .onChange(of: link.catalog.owner) { _, _ in reload() }
      .fullScreenCover(isPresented: $shooting, onDismiss: reload) {
        CaptureGolf(owner: link.catalog.owner)
      }
      .confirmationDialog(
        "删除录像及所有回放片段？手表数据会保留。",
        isPresented: Binding(
          get: { deleting != nil }, set: { if !$0 { deleting = nil } }), presenting: deleting
      ) { film in
        Button("永久删除录像", role: .destructive) {
          do {
            try FileManager.default.removeItem(at: url(film))
            try FileManager.default.removeItem(at: link.store.file(film.id.uuidString + ".film"))
          } catch { self.error = "删除未完成，请重试。" }
          reload()
        }
      }
  }
}

private struct SwingFrame {
  let image: CGImage
  let lines: [(CGPoint, CGPoint)]
  static func analyze(url: URL, time: Double) async throws -> SwingFrame {
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 900, height: 1200)
    generator.requestedTimeToleranceBefore = CMTime(seconds: 0.04, preferredTimescale: 600)
    generator.requestedTimeToleranceAfter = generator.requestedTimeToleranceBefore
    let image = try await generator.image(at: CMTime(seconds: time, preferredTimescale: 600)).image
    try Task.checkCancellation()
    let request = VNDetectHumanBodyPoseRequest()
    try VNImageRequestHandler(cgImage: image).perform([request])
    guard let pose = request.results?.first, request.results?.count == 1 else {
      return SwingFrame(image: image, lines: [])
    }
    let points = try pose.recognizedPoints(.all)
    typealias Joint = VNHumanBodyPoseObservation.JointName
    let bones: [(Joint, Joint)] = [
      (.leftShoulder, .rightShoulder), (.leftShoulder, .leftElbow),
      (.leftElbow, .leftWrist), (.rightShoulder, .rightElbow), (.rightElbow, .rightWrist),
      (.leftShoulder, .leftHip), (.rightShoulder, .rightHip), (.leftHip, .rightHip),
      (.leftHip, .leftKnee), (.leftKnee, .leftAnkle), (.rightHip, .rightKnee),
      (.rightKnee, .rightAnkle),
    ]
    let lines: [(CGPoint, CGPoint)] = bones.compactMap { pair in
      guard let a = points[pair.0], let b = points[pair.1], min(a.confidence, b.confidence) > 0.45
      else { return nil }
      return (a.location, b.location)
    }
    return SwingFrame(image: image, lines: lines)
  }
}

private struct FilmPlayer: View {
  let url: URL
  let clip: SwingFilm.Clip?
  @State private var player = AVPlayer()
  @State private var pose: SwingFrame?
  @State private var offset = 0.0
  @State private var failed = false
  private func replay(_ rate: Float) {
    player.seek(
      to: CMTime(seconds: clip?.start ?? 0, preferredTimescale: 600),
      toleranceBefore: .zero, toleranceAfter: .zero)
    player.playImmediately(atRate: rate)
  }
  var body: some View {
    ScrollView {
      VideoPlayer(player: player).frame(height: 340)
      if let clip {
        HStack {
          Button("回放") { replay(1) }
          Button("慢放 0.25×") { replay(0.25) }
        }.buttonStyle(.bordered)
        let swing = clip.swing
        Text(swing.club + " · " + swing.status.rawValue).font(.headline)
        if let v = swing.hand, (1...15).contains(v) { Text("估算手速 " + number(v * 3.6, " 公里/时")) }
        if let tempo = swing.tempo { Text("节奏 " + number(tempo)) }
        if let turn = swing.turn { Text("手腕上杆角 " + number(turn, "°")) }
        Picker("关键帧", selection: $offset) {
          if let down = swing.down, clip.hit - down >= clip.start { Text("上杆顶点").tag(-down) }
          Text("手腕速度峰值").tag(0.0)
          if clip.hit + 0.3 < clip.end { Text("随挥").tag(0.3) }
        }.pickerStyle(.segmented)
        if let pose {
          Image(decorative: pose.image, scale: 1).resizable().scaledToFit().overlay {
            Canvas { context, size in
              var path = Path()
              for (a, b) in pose.lines {
                path.move(to: CGPoint(x: a.x * size.width, y: (1 - a.y) * size.height))
                path.addLine(to: CGPoint(x: b.x * size.width, y: (1 - b.y) * size.height))
              }
              context.stroke(
                path, with: .color(.mint), style: StrokeStyle(lineWidth: 3, lineCap: .round))
            }
          }
          if pose.lines.isEmpty { Text("未识别到清晰的单人姿态。") }
        } else if failed {
          Text("无法分析这一帧，仍可回放。")
        } else {
          ProgressView()
        }
        Text("用手表时间估算关键帧，可能与实际击球时刻有偏差。").font(.footnote).foregroundStyle(.secondary)
      }
    }.padding().navigationTitle(clip.map { "第 \($0.number) 杆" } ?? "完整录像")
      .onAppear {
        let item = AVPlayerItem(url: url)
        if let clip {
          item.forwardPlaybackEndTime = CMTime(seconds: clip.end, preferredTimescale: 600)
          item.reversePlaybackEndTime = CMTime(seconds: clip.start, preferredTimescale: 600)
        }
        player.replaceCurrentItem(with: item)
        replay(1)
      }.onDisappear {
        player.pause()
        player.replaceCurrentItem(with: nil)
      }
      .task(id: offset) {
        guard let clip else { return }
        pose = nil
        failed = false
        do {
          let frame = try await SwingFrame.analyze(url: url, time: clip.hit + offset)
          if !Task.isCancelled { pose = frame }
        } catch { if !Task.isCancelled { failed = true } }
      }
  }
}
