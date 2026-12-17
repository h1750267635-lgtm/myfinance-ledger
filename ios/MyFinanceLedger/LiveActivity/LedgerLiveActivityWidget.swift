import ActivityKit
import SwiftUI
import WidgetKit

/// 动态岛 / 锁屏 的 Live Activity 界面。
///
/// 需要把本文件加入一个 **Widget Extension** target（不是主 App target），
/// 并在该 target 的 Info.plist 中设置：
///   NSSupportsLiveActivities = YES
/// 主 App 的 Info.plist 同样需要 NSSupportsLiveActivities = YES。
///
/// 宿主 App 的 bundle id 需与 Widget Extension 的前缀匹配（如 com.myfinance.ledger 和
/// com.myfinance.ledger.LedgerWidget）。
@available(iOS 16.1, *)
struct LedgerLiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: LedgerActivityAttributes.self) { context in
      // 锁屏 / 非灵动岛设备上的横幅（Lock Screen presentation）
      VStack(alignment: .leading, spacing: 6) {
        HStack {
          Text(context.attributes.ledgerName).font(.caption).foregroundStyle(.secondary)
          Spacer()
          Text(context.state.phase == "done" ? "已记账" : (context.state.phase == "failed" ? "识别失败" : "记账中"))
            .font(.caption2).foregroundStyle(.secondary)
        }
        HStack(alignment: .firstTextBaseline) {
          Text(context.state.category).font(.headline)
          Spacer()
          Text("¥\(String(format: "%.2f", context.state.amount))")
            .font(.title2.bold())
            .foregroundStyle(context.state.phase == "done" ? .orange : .primary)
        }
        Text(context.state.merchant).font(.subheadline)
        Text(context.state.detail).font(.caption).foregroundStyle(.secondary).lineLimit(2)
      }
      .padding()
      .activityBackgroundTint(Color(.systemBackground).opacity(0.95))
    } dynamicIsland: { context in
      DynamicIsland {
        // 展开态（长按动态岛）
        DynamicIslandExpandedRegion(.leading) {
          Text(context.state.category).font(.headline)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text("¥\(String(format: "%.2f", context.state.amount))")
            .font(.title3.bold()).foregroundStyle(.orange)
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 2) {
            Text(context.state.merchant).font(.subheadline)
            Text(context.state.detail).font(.caption).foregroundStyle(.secondary)
          }
        }
      } compactLeading: {
        // 左侧紧凑视图：分类图标/文字
        Text(context.state.category).font(.caption2).lineLimit(1)
      } compactTrailing: {
        // 右侧紧凑视图：金额
        Text("¥\(String(format: "%.0f", context.state.amount))")
          .font(.caption2).bold().foregroundStyle(.orange)
      } minimal: {
        // 最小态（多个活动并存时）
        Text("¥\(String(format: "%.0f", context.state.amount))").font(.caption2).bold()
      }
      .keylineTint(.orange)
    }
  }
}

@available(iOS 16.1, *)
@main
struct LedgerWidgetBundle: WidgetBundle {
  var body: some Widget {
    LedgerLiveActivityWidget()
  }
}
