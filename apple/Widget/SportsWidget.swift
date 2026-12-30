import SwiftUI
import WidgetKit

#if os(watchOS)
import ImageIO

// Share the Watch app artwork. Decode a small bitmap once per extension process.
private enum KnightIcon {
  static let color: CGImage? = {
    guard let url = Bundle.main.url(forResource: "BubuKnight", withExtension: "png"),
      let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    return CGImageSourceCreateThumbnailAtIndex(source, 0, [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceThumbnailMaxPixelSize: 128
    ] as CFDictionary)
  }()

  // A tinted face sees only alpha. Knock out the sky and dark linework so
  // the visor, eyes and tongue stay legible instead of becoming a solid tile.
  static let template: CGImage? = {
    guard let color else { return nil }
    let side = color.width
    guard let context = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8,
      bytesPerRow: side * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
      bitmapInfo: CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue),
      let data = context.data else { return nil }
    context.draw(color, in: CGRect(x: 0, y: 0, width: side, height: side))
    let rgba = data.assumingMemoryBound(to: UInt8.self)
    for i in stride(from: 0, to: side * side * 4, by: 4) {
      let red = Int(rgba[i]), blue = Int(rgba[i + 2])
      let alpha = UInt8(clamping: min((red - 115) * 4, (red - blue + 48) * 8))
      for channel in 0..<4 { rgba[i + channel] = alpha }
    }
    return context.makeImage()
  }()
}

private struct LaunchEntry: TimelineEntry {
  let date = Date()
}

private struct LaunchProvider: TimelineProvider {
  func placeholder(in context: Context) -> LaunchEntry { LaunchEntry() }
  func getSnapshot(in context: Context, completion: @escaping (LaunchEntry) -> Void) {
    completion(LaunchEntry())
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<LaunchEntry>) -> Void) {
    completion(Timeline(entries: [LaunchEntry()], policy: .never))
  }
}

private struct SportsLauncher: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.widgetRenderingMode) private var mode

  private var knight: Image {
    let tinted = mode != .fullColor || family == .accessoryInline
    guard let image = tinted ? KnightIcon.template : KnightIcon.color else {
      return Image(systemName: "figure.run")
    }
    return Image(decorative: image, scale: CGFloat(image.width) / 16)
      .renderingMode(tinted ? .template : .original)
  }

  private var badge: some View {
    knight.resizable().scaledToFit().clipShape(Circle()).widgetAccentable()
  }

  var body: some View {
    Group {
      switch family {
      case .accessoryInline:
        Label { Text("布布骑士") } icon: { knight }
      case .accessoryRectangular:
        HStack {
          badge.frame(width: 32, height: 32)
          Text("布布骑士运动").font(.headline).minimumScaleFactor(0.75)
        }
      default:
        badge
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("打开布布骑士运动")
    .containerBackground(for: .widget) { Color.clear }
  }
}

@main
struct SportsFace: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "SportsFace", provider: LaunchProvider()) { _ in
      SportsLauncher()
    }
    .configurationDisplayName("布布骑士运动")
    .description("轻点打开运动应用。")
    .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryInline, .accessoryRectangular])
  }
}
#else
import ActivityKit

@main
struct SportsWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: TrainingAttributes.self) { context in
      TrainingBanner(state: context.state, stale: context.isStale)
        .padding().activityBackgroundTint(.black).foregroundStyle(.white)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.bottom) {
          TrainingBanner(state: context.state, stale: context.isStale).padding(.horizontal, 6)
        }
      } compactLeading: {
        Text(context.attributes.sport).font(.caption.bold()).foregroundStyle(.mint)
      } compactTrailing: {
        TrainingClock(state: context.state, stale: context.isStale).frame(width: 64)
      } minimal: {
        Image(systemName: context.isStale ? "clock.badge.questionmark" : "timer").foregroundStyle(
          .mint)
      }
    }
  }
}
#endif
