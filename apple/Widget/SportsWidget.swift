import ActivityKit
import SwiftUI
import WidgetKit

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
