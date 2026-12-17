import Foundation
import React

/// 截图原图本地保存（与 Android 的 ReceiptStoreModule.kt 对应）。
/// JS: NativeModules.ReceiptStore.saveImage(base64, 'receipt') -> 'file:///.../Documents/receipts/receipt_xxx.jpg'
/// 需要在 Xcode 中把本文件与 ReceiptStoreModule.m 加入主 App target（未在 Windows 上编译验证）。
@objc(ReceiptStore)
class ReceiptStoreModule: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { false }

  private func receiptsDir() throws -> URL {
    let docs = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let dir = docs.appendingPathComponent("receipts", isDirectory: true)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
  }

  @objc func saveImage(_ base64: String, prefix: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let clean = base64.components(separatedBy: "base64,").last ?? base64
    guard let data = Data(base64Encoded: clean, options: .ignoreUnknownCharacters) else {
      reject("SAVE_FAILED", "invalid base64", nil)
      return
    }
    do {
      let dir = try receiptsDir()
      let safePrefix = prefix.isEmpty ? "receipt" : prefix
      let ms = Int(Date().timeIntervalSince1970 * 1000)
      let url = dir.appendingPathComponent("\(safePrefix)_\(ms).jpg")
      try data.write(to: url)
      resolve("file://" + url.path)
    } catch {
      reject("SAVE_FAILED", error.localizedDescription, error)
    }
  }

  /// 把图片文件（App Group 里快捷指令传来的截图 / file:// 路径）复制到 Documents/receipts/，返回 file:// 路径
  @objc func copyImage(_ uri: String, prefix: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let path = uri.replacingOccurrences(of: "file://", with: "")
    let src = URL(fileURLWithPath: path)
    guard FileManager.default.fileExists(atPath: src.path) else {
      reject("SAVE_FAILED", "source file not found", nil)
      return
    }
    do {
      let dir = try receiptsDir()
      let safePrefix = prefix.isEmpty ? "receipt" : prefix
      let ms = Int(Date().timeIntervalSince1970 * 1000)
      let dest = dir.appendingPathComponent("\(safePrefix)_\(ms).jpg")
      try FileManager.default.copyItem(at: src, to: dest)
      resolve("file://" + dest.path)
    } catch {
      reject("SAVE_FAILED", error.localizedDescription, error)
    }
  }

  @objc func deleteImage(_ uri: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let path = uri.replacingOccurrences(of: "file://", with: "")
    let url = URL(fileURLWithPath: path).standardizedFileURL
    do {
      let dir = try receiptsDir().standardizedFileURL
      // 只允许删 receipts 目录下的文件
      if url.path.hasPrefix(dir.path + "/"), FileManager.default.fileExists(atPath: url.path) {
        try FileManager.default.removeItem(at: url)
      }
      resolve(true)
    } catch {
      reject("DELETE_FAILED", error.localizedDescription, error)
    }
  }
}
