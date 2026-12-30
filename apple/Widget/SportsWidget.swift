import SwiftUI
import WidgetKit

#if os(watchOS)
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
  var body: some View {
    Group {
      switch family {
      case .accessoryInline:
        Label("布布骑士", systemImage: "mountain.2.fill")
      case .accessoryRectangular:
        HStack {
          Image(systemName: "mountain.2.fill").font(.title2).widgetAccentable()
          Text("布布骑士运动").font(.headline).minimumScaleFactor(0.75)
        }
      default:
        Image(systemName: "mountain.2.fill")
          .resizable().scaledToFit().padding(4).widgetAccentable()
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
