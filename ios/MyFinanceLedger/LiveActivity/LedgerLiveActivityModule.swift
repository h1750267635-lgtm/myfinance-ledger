import ActivityKit
import Foundation
import React

/// React Native 可见的 Live Activity 控制模块。
/// 需要在 Xcode 中把本文件加到主 App target，并在桥接文件里暴露。
///
/// JS 侧用法：
///   NativeModules.LedgerLiveActivity.start({ ledgerName: '日常账本' })
///   NativeModules.LedgerLiveActivity.update({ phase: 'doing', category: '餐饮', amount: 18, merchant: '某某炒面', detail: '正在识别截图…' })
///   NativeModules.LedgerLiveActivity.end()
///   NativeModules.LedgerLiveActivity.areActivitiesEnabled() -> Promise<Bool>
@objc(LedgerLiveActivity)
@available(iOS 16.1, *)
class LedgerLiveActivityModule: NSObject {
  private var activity: Activity<LedgerActivityAttributes>?

  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc func areActivitiesEnabled(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    resolve(ActivityAuthorizationInfo().areActivitiesEnabled)
  }

  @objc func start(_ options: NSDictionary, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    guard ActivityAuthorizationInfo().areActivitiesEnabled else {
      reject("LIVE_ACTIVITY_DISABLED", "系统已关闭本 App 的实时活动，请到 设置 → 本 App → 实时活动 中开启", nil)
      return
    }
    let ledgerName = (options["ledgerName"] as? String) ?? "我的记账"
    let state = LedgerActivityAttributes.ContentState(
      phase: "doing", category: "记账中", amount: 0, merchant: "", detail: "正在识别截图…"
    )
    let attributes = LedgerActivityAttributes(ledgerName: ledgerName)
    do {
      let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(60 * 5))
      activity = try Activity.request(attributes: attributes, content: content, pushType: nil)
      resolve(activity?.id ?? "")
    } catch {
      reject("LIVE_ACTIVITY_START_FAILED", error.localizedDescription, error)
    }
  }

  @objc func update(_ options: NSDictionary, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    guard let activity = activity else { resolve(false); return }
    let state = LedgerActivityAttributes.ContentState(
      phase: (options["phase"] as? String) ?? "doing",
      category: (options["category"] as? String) ?? "",
      amount: (options["amount"] as? Double) ?? 0,
      merchant: (options["merchant"] as? String) ?? "",
      detail: (options["detail"] as? String) ?? ""
    )
    Task {
      await activity.update(ActivityContent(state: state, staleDate: Date().addingTimeInterval(60 * 5)))
      resolve(true)
    }
  }

  @objc func end(_ options: NSDictionary, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    guard let activity = activity else { resolve(false); return }
    Task {
      await activity.end(nil, dismissalPolicy: .default)
      self.activity = nil
      resolve(true)
    }
  }
}
