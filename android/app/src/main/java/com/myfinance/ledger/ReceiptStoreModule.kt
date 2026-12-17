package com.myfinance.ledger

import android.net.Uri
import android.util.Base64
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileInputStream

/**
 * 截图原图本地保存：把截图记账时选中的图片（base64）写到应用私有目录 files/receipts/，
 * 返回 file:// 路径。账单里只保存这个路径（AsyncStorage），图片本体留在文件系统，
 * 所以重装/清数据前都还在，也不会撑爆 AsyncStorage。
 *
 * JS: NativeModules.ReceiptStore.saveImage(base64, 'receipt') -> 'file:///.../files/receipts/receipt_xxx.jpg'
 *     NativeModules.ReceiptStore.deleteImage(uri) -> true
 */
class ReceiptStoreModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "ReceiptStore"

  @ReactMethod
  fun saveImage(base64: String, prefix: String, promise: Promise) {
    try {
      val clean = base64.substringAfter("base64,").trim()
      val bytes = Base64.decode(clean, Base64.DEFAULT)
      val dir = File(reactApplicationContext.filesDir, "receipts")
      if (!dir.exists()) dir.mkdirs()
      val safePrefix = prefix.replace(Regex("[^a-zA-Z0-9_-]"), "").ifEmpty { "receipt" }
      val file = File(dir, "${safePrefix}_${System.currentTimeMillis()}.jpg")
      file.writeBytes(bytes)
      promise.resolve("file://" + file.absolutePath)
    } catch (e: Exception) {
      promise.reject("SAVE_FAILED", e.message, e)
    }
  }

  /**
   * 把 content://（相册 / 截图监听给的 uri）或 file:// 图片复制到应用私有目录，返回 file:// 路径。
   * 无感记账（后台监听截屏）用它把「截到的那张图」存成账单的 imageUri。
   */
  @ReactMethod
  fun saveImageFromUri(uri: String, prefix: String, promise: Promise) {
    try {
      val ctx = reactApplicationContext
      val parsed = Uri.parse(uri)
      val input = if (parsed.scheme == "content") ctx.contentResolver.openInputStream(parsed)
      else FileInputStream(uri.removePrefix("file://"))
      if (input == null) {
        promise.reject("SAVE_FAILED", "无法读取图片")
        return
      }
      val dir = File(ctx.filesDir, "receipts")
      if (!dir.exists()) dir.mkdirs()
      val safePrefix = prefix.replace(Regex("[^a-zA-Z0-9_-]"), "").ifEmpty { "receipt" }
      val file = File(dir, "${safePrefix}_${System.currentTimeMillis()}.jpg")
      input.use { ins -> file.outputStream().use { out -> ins.copyTo(out) } }
      promise.resolve("file://" + file.absolutePath)
    } catch (e: Exception) {
      promise.reject("SAVE_FAILED", e.message, e)
    }
  }

  @ReactMethod
  fun deleteImage(uri: String, promise: Promise) {
    try {
      val path = uri.removePrefix("file://")
      val receiptsDir = File(reactApplicationContext.filesDir, "receipts").canonicalPath
      val target = File(path).canonicalFile
      // 只允许删 receipts 目录下的文件
      if (target.path.startsWith(receiptsDir + File.separator) && target.exists()) {
        target.delete()
      }
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("DELETE_FAILED", e.message, e)
    }
  }
}
