import AppIntents
import Foundation
import UIKit
import Photos

/// 快捷指令动作：「截图识别记账」。
///
/// 注意：App Intents 的 `IntentFile` 参数在快捷指令 App 里只能「选取文件 / 图片」，
/// **无法接上一步「截屏」动作的输出变量**（User 反馈 + Apple 的限制）。
/// 所以本动作**不带任何参数**：执行时自动去 Photos 里找最近一张截图（近 2 分钟内的 screenshot 资源），
/// 复制到 App 自己的临时目录，再通过 myfinanceledger:// 打开 App 进入「截图记账」流程
/// （OCR / 解析 / 落账在 JS 里完成）。
///
/// 快捷指令里的用法：新建快捷指令 → 添加「截屏」→ 添加「我的记账 / 截图识别记账」（无需配置）→ 完成。
/// 把快捷指令绑到「设置 → 辅助功能 → 触控 → 轻点背面」即可。
///
/// 需要的 Info.plist key：NSPhotoLibraryUsageDescription（读取截图）。主 App 已有。
@available(iOS 16.0, *)
struct ProcessScreenshotIntent: AppIntent {
  static var title: LocalizedStringResource { "截图识别记账" }
  static var description = IntentDescription("读取你最近截的一张图，自动识别商户、金额和支付方式并生成账单。用法：先「截屏」，再运行这个动作（无需填任何参数）。")

  /// 需要打开 App 处理（iOS 16–25 用 openAppWhenRun；iOS 26+ 已弃用但仍可用）。
  static var openAppWhenRun: Bool { true }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    // 1) 相册权限（读取刚截的图）
    let status = await Self.requestPhotoAccess()
    guard status == .authorized || status == .limited else {
      return .result(dialog: "需要允许「我的记账」访问相册，才能读取你刚截的图：设置 → 隐私与安全性 → 照片 → 我的记账 → 允许访问。")
    }

    // 2) 等「截屏」动作把图存进相册（刚截的图落盘可能有几百毫秒延迟），最多等 ~6 秒
    var asset: PHAsset?
    for _ in 0..<15 {
      asset = Self.latestScreenshot(within: 120)
      if asset != nil { break }
      try? await Task.sleep(nanoseconds: 400_000_000)
    }
    guard let shot = asset else {
      return .result(dialog: "没找到最近 2 分钟内的截图：请先「截屏」，再运行这个快捷指令。")
    }

    // 3) 取图片数据
    guard let data = try? await Self.imageData(for: shot) else {
      return .result(dialog: "读取截图失败，请再试一次。")
    }

    // 4) 写到临时目录（App Group 不可用时也是同一个 App 沙盒，主 App 能读）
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
    do {
      try data.write(to: dest, options: .atomic)
    } catch {
      return .result(dialog: "保存截图失败，请再试一次。")
    }

    // 5) URL Scheme 唤起主 App（Linking → JS handleScreenshotUrl）
    if let url = URL(string: "myfinanceledger://screenshot?path=\(dest.path.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")") {
      await UIApplication.shared.open(url)
    }
    return .result(dialog: "已获取截图，正在识别…")
  }

  // MARK: - Photos helpers

  private static func requestPhotoAccess() async -> PHAuthorizationStatus {
    await withCheckedContinuation { (continuation: CheckedContinuation<PHAuthorizationStatus, Never>) in
      PHPhotoLibrary.requestAuthorization(for: .readWrite) { status in
        continuation.resume(returning: status)
      }
    }
  }

  /// 最近一张 screenshot（按创建时间倒序），且创建时间在 `within` 秒内
  private static func latestScreenshot(within seconds: TimeInterval) -> PHAsset? {
    let options = PHFetchOptions()
    options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
    options.fetchLimit = 30
    let result = PHAsset.fetchAssets(with: .image, options: options)
    var candidate: PHAsset?
    let oldest = Date().addingTimeInterval(-seconds)
    result.enumerateObjects { asset, _, stop in
      guard let created = asset.creationDate, created >= oldest else { return }
      if asset.mediaSubtypes.contains(.photoScreenshot) {
        candidate = asset
        stop.pointee = true
      }
    }
    return candidate
  }

  private static func imageData(for asset: PHAsset) async throws -> Data {
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Data, Error>) in
      let options = PHImageRequestOptions()
      options.deliveryMode = .highQualityFormat
      options.isNetworkAccessAllowed = true
      options.version = .current
      PHImageManager.default().requestImageDataAndOrientation(for: asset, options: options) { data, _, _, info in
        if let data = data, !data.isEmpty {
          continuation.resume(returning: data)
        } else {
          let msg = (info?[PHImageErrorKey] as? NSError)?.localizedDescription ?? "无法读取截图"
          continuation.resume(throwing: NSError(domain: "MyFinanceLedger", code: 1, userInfo: [NSLocalizedDescriptionKey: msg]))
        }
      }
    }
  }
}

/// 让快捷指令 App 自动发现此动作（App Shortcuts，可在「快捷指令 → 我的记账」里直接看到；也可对 Siri 说「用我的记账识别截图」）。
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
