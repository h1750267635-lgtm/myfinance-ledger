import AppIntents
import Foundation
import UIKit

/// 快捷指令动作：「记账 App 识别截图」。
/// 接收快捷指令「截屏」动作输出的图片文件（IntentFile），把它存到 App 的临时目录，
/// 然后打开 App 进入「截图记账」处理流程（后续的本地 OCR / 解析 / 落账在 App 内用 JS 完成）。
///
/// 关键点（Apple 官方文档）：
/// - AppIntent.perform() 里拿到的文件可能是临时副本，需尽快复制到自己的可访问目录；
/// - 要让系统把 App 带到前台，使用 supportedModes = [.foreground(.immediate)]。
///   （openAppWhenRun 已弃用）
/// - 产物路径通过 URL Scheme 跳转或 App Group 共享给主 App；
///   方案里选择：先写到 App Group 共享容器（推荐，沙盒之间唯一可靠共享方式）。
@available(iOS 16.0, *)
struct ProcessScreenshotIntent: AppIntent {
  static var title: LocalizedStringResource { "截图识别记账" }
  static var description = IntentDescription("把截图交给我的记账，自动识别商户、金额和支付方式并生成账单。")

  /// 系统会把快捷指令「截屏」的输出作为 file 传入。
  @Parameter(title: "截图")
  var screenshot: IntentFile

  /// 需要打开 App 处理。
  /// - iOS 16–25：`openAppWhenRun = true`
  /// - iOS 26+：官方建议改用 `supportedModes = [.foreground(.immediate)]`（`openAppWhenRun` 已弃用但仍可用）
  /// 这里用 openAppWhenRun 保持对旧系统兼容；若只面向 iOS 26+ 可换成 supportedModes。
  static var openAppWhenRun: Bool { true }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    // 复制到 App Group 共享容器，供主 App 读取
    let groupId = "group.com.myfinance.ledger"
    let fm = FileManager.default
    var destDir: URL
    if let groupURL = fm.containerURL(forSecurityApplicationGroupIdentifier: groupId) {
      destDir = groupURL
    } else {
      destDir = fm.temporaryDirectory
    }
    let dest = destDir.appendingPathComponent("latest_screenshot.png")
    try? fm.removeItem(at: dest)
    try screenshot.data.write(to: dest)

    // 通过 URL Scheme 唤起主 App 并传递路径（主 App 的 URL Scheme 需在 Info.plist 注册）
    // 主 App 在 AppDelegate 里处理该 URL，并通过 React Native Linking 交给 JS。
    let url = URL(string: "myfinanceledger://screenshot?path=\(dest.path.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")")!
    await UIApplication.shared.open(url)

    return .result(dialog: "已发送截图，正在识别…")
  }
}

/// 让快捷指令 App 自动发现此动作（App Shortcuts）。
@available(iOS 16.0, *)
struct LedgerAppShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: ProcessScreenshotIntent(),
      phrases: ["用 \(.applicationName) 识别截图"],
      shortTitle: "截图识别记账",
      systemImageName: "photo.on.rectangle.angled"
    )
  }
}
