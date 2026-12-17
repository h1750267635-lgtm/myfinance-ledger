package com.myfinance.ledger

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * 无感记账（Android）：后台监听「系统新截屏」。
 * - start(): 启动前台服务 ScreenshotWatchService（常驻通知，监听 MediaStore 新图片）
 * - 服务发现新截屏 → emitCaptured() 事件 "ScreenshotWatcher:captured" { uri, name } 给 JS
 * - JS 不在运行时 → 服务把 uri 记到 SharedPreferences("seamless").pending_uri 并发通知，等下次打开 App 补处理
 * - notifyRecorded(): 后台自动入账完成后发一条高优先级通知（用户停留在别的 App 时也能看到结果）
 */
class ScreenshotWatcherModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

  init { instance = this }

  override fun getName(): String = "ScreenshotWatcher"

  @ReactMethod
  fun start(promise: Promise) {
    try {
      val ctx = reactApplicationContext
      ContextCompat.startForegroundService(ctx, Intent(ctx, ScreenshotWatchService::class.java))
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("START_FAILED", e.message, e)
    }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    try {
      val ctx = reactApplicationContext
      ctx.stopService(Intent(ctx, ScreenshotWatchService::class.java))
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("STOP_FAILED", e.message, e)
    }
  }

  @ReactMethod
  fun isRunning(promise: Promise) {
    promise.resolve(ScreenshotWatchService.running)
  }

  /** 服务在 JS 不在场时记下的待处理截屏 uri（处理完要 clearPending） */
  @ReactMethod
  fun getPending(promise: Promise) {
    try {
      val prefs = reactApplicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      promise.resolve(prefs.getString(KEY_PENDING, "") ?: "")
    } catch (e: Exception) {
      promise.resolve("")
    }
  }

  @ReactMethod
  fun clearPending(promise: Promise) {
    try {
      reactApplicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY_PENDING).apply()
    } catch (_: Exception) { }
    promise.resolve(true)
  }

  /** 后台自动入账成功 → 通知（金额 / 商户 / 支付卡片） */
  @ReactMethod
  fun notifyRecorded(amount: Double, merchant: String, account: String, promise: Promise) {
    try {
      postRecordedNotification(reactApplicationContext, amount, merchant, account)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("NOTIFY_FAILED", e.message, e)
    }
  }

  companion object {
    const val EVENT_NAME = "ScreenshotWatcher:captured"
    const val PREFS = "seamless"
    const val KEY_PENDING = "pending_uri"
    const val CHANNEL_RESULT = "seamless_result"
    const val NOTIFY_RESULT_ID = 4202
    const val NOTIFY_PENDING_ID = 4201
    private const val CHANNEL_WATCH = "seamless_watch"

    @Volatile
    private var instance: ScreenshotWatcherModule? = null

    /** 服务检测到新截屏 → 发给 JS；JS 不在运行时返回 false */
    fun emitCaptured(uri: String, name: String): Boolean {
      val mod = instance ?: return false
      return try {
        val payload = Arguments.createMap().apply {
          putString("uri", uri)
          putString("name", name)
          putDouble("at", System.currentTimeMillis().toDouble())
        }
        mod.reactApplicationContext
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit(EVENT_NAME, payload)
        true
      } catch (e: Exception) {
        false
      }
    }

    private fun ensureChannel(ctx: Context, id: String, name: String, importance: Int) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(id) == null) {
          val ch = NotificationChannel(id, name, importance)
          nm.createNotificationChannel(ch)
        }
      }
    }

    private fun openAppIntent(ctx: Context): PendingIntent {
      val open = Intent(ctx, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      return PendingIntent.getActivity(ctx, 2, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    /** 结果通知：已自动记账 · 商户 · −¥金额 · 支付卡片 */
    fun postRecordedNotification(ctx: Context, amount: Double, merchant: String, account: String) {
      ensureChannel(ctx, CHANNEL_RESULT, "自动记账结果", NotificationManager.IMPORTANCE_HIGH)
      ensureChannel(ctx, CHANNEL_WATCH, "无感记账监听", NotificationManager.IMPORTANCE_LOW)
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val body = listOf(merchant.ifEmpty { "自动记账" }, String.format("−¥%.2f", amount), account.ifEmpty { "" })
        .filter { it.isNotEmpty() }.joinToString(" · ")
      val n = NotificationCompat.Builder(ctx, CHANNEL_RESULT)
        .setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle("已自动记账")
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setAutoCancel(true)
        .setContentIntent(openAppIntent(ctx))
        .build()
      try { nm.notify(NOTIFY_RESULT_ID, n) } catch (_: Exception) { }
    }

    /** JS 不在场时的回退：记下待处理 uri 并发通知，打开 App 后自动补记账 */
    fun postPendingNotification(ctx: Context, uri: String) {
      try {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_PENDING, uri).apply()
      } catch (_: Exception) { }
      ensureChannel(ctx, CHANNEL_RESULT, "自动记账结果", NotificationManager.IMPORTANCE_HIGH)
      ensureChannel(ctx, CHANNEL_WATCH, "无感记账监听", NotificationManager.IMPORTANCE_LOW)
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val n = NotificationCompat.Builder(ctx, CHANNEL_RESULT)
        .setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle("检测到新截图")
        .setContentText("点按打开「我的记账」，自动完成这一笔")
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setAutoCancel(true)
        .setContentIntent(openAppIntent(ctx))
        .build()
      try { nm.notify(NOTIFY_PENDING_ID, n) } catch (_: Exception) { }
    }
  }
}
