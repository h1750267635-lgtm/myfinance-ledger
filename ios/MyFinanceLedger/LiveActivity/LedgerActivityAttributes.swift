import ActivityKit
import Foundation

/// 记账「动态岛」Live Activity 的静态属性 + 动态内容状态。
///
/// 安全限制（Apple 官方文档）：
/// - 静态+动态数据总大小不超过 4KB；
/// - Live Activity 沙盒不能访问网络，不能接收定位更新；
/// - 最长 8 小时，结束后锁屏最多再保留 4 小时；
/// - 只能由 App 在前台启动（或通过 AppIntent / LiveActivityIntent 启动）。
///
/// 注意：目标 iOS 版本需 ≥ 16.1 才能使用 ActivityKit。
struct LedgerActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    /// 当前状态：识别中 / 待确认 / 已记账 / 失败
    var phase: String
    /// 分类（如「餐饮」）
    var category: String
    /// 金额（元，正数）
    var amount: Double
    /// 商户名
    var merchant: String
    /// 备注/状态说明（如「正在识别截图…」）
    var detail: String
  }

  /// 固定不变的属性（当前账本名）
  var ledgerName: String
}
