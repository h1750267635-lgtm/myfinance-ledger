package com.myfinance.ledger

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentUris
import android.content.Intent
import android.database.ContentObserver
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.MediaStore
import android.util.Log
import androidx.core.app.NotificationCompat
import java.util.Locale

/**
 * 前台服务：监听系统相册（MediaStore）新出现的「截屏」图片。
 * 触发方式：用户把手机系统的双击/轻敲背面（或电源键/悬浮球等）设为「截屏」；
 * 支付结果页截屏后 → 新图片进入 MediaStore → 本服务发现 → 交给 JS 做本地 OCR + 自动入账。
 * 不依赖辅助功能/悬浮窗，也不读通知；只需要 通知 + 读取照片权限。
 */
class ScreenshotWatchService : Service() {

  private var observer: ContentObserver? = null
  private var lastSeenId: Long = -1
  private val mainHandler = Handler(Looper.getMainLooper())
  private var lastHandledAt = 0L

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    running = true
    ensureWatchChannel()
    lastSeenId = latestImageId()          // 只处理服务启动之后新出现的截屏，避免把老图当新账单
    val obs = object : ContentObserver(mainHandler) {
      override fun onChange(selfChange: Boolean, uri: Uri?) {
        super.onChange(selfChange, uri)
        handleChange()
      }
      override fun onChange(selfChange: Boolean) {
        super.onChange(selfChange)
        handleChange()
      }
    }
    observer = obs
    try {
      contentResolver.registerContentObserver(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true, obs)
    } catch (_: Exception) { }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      startForeground(NOTIFY_WATCH_ID, buildWatchNotification())
    } catch (_: Exception) { }
    return START_STICKY
  }

  override fun onDestroy() {
    observer?.let { try { contentResolver.unregisterContentObserver(it) } catch (_: Exception) { } }
    observer = null
    running = false
    super.onDestroy()
  }

  // ---------- 内部 ----------

  private fun ensureWatchChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(NotificationManager::class.java)
      if (nm.getNotificationChannel(CHANNEL_WATCH) == null) {
        val ch = NotificationChannel(CHANNEL_WATCH, "无感记账监听", NotificationManager.IMPORTANCE_LOW)
        ch.description = "后台监听新截屏，自动识别并记账"
        nm.createNotificationChannel(ch)
      }
    }
  }

  private fun buildWatchNotification(): Notification {
    val open = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    return NotificationCompat.Builder(this, CHANNEL_WATCH)
      .setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentTitle("无感记账已开启")
      .setContentText("在支付结果页截屏，会自动识别并入账")
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setOngoing(true)
      .setContentIntent(pi)
      .build()
  }

  private fun latestImageId(): Long {
    return try {
      contentResolver.query(
        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
        arrayOf(MediaStore.Images.Media._ID),
        null, null,
        "${MediaStore.Images.Media._ID} DESC",
      )?.use { c -> if (c.moveToFirst()) c.getLong(0) else -1L } ?: -1L
    } catch (_: Exception) { -1L }
  }

  private fun handleChange() {
    val now = System.currentTimeMillis()
    if (now - lastHandledAt < 300) return       // 相册插入会触发多次 onChange，简单防抖
    val row = queryLatestImage()
    if (row == null) { Log.d(TAG, "change: query returned null"); return }
    val (id, name, path, dateAdded) = row
    Log.d(TAG, "change: id=$id name=$name path=$path dateAdded=$dateAdded lastSeen=$lastSeenId")
    if (id <= lastSeenId) return
    lastSeenId = id
    val lower = (name + " " + path).lowercase(Locale.ROOT)
    val isScreenshot = lower.contains("screenshot") || lower.contains("screen_shot") || lower.contains("截屏") || lower.contains("截图")
    if (!isScreenshot) { Log.d(TAG, "skip: not a screenshot ($lower)"); return }
    // 新入库的才处理；给媒体扫描留 5 分钟余量（lastSeenId 已挡住老图）
    val ageSec = System.currentTimeMillis() / 1000 - dateAdded
    if (dateAdded > 0 && ageSec > 300) { Log.d(TAG, "skip: too old ($ageSec s)"); return }
    lastHandledAt = now
    val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id).toString()
    val delivered = ScreenshotWatcherModule.emitCaptured(uri, name)
    Log.d(TAG, "emitCaptured($uri) delivered=$delivered")
    if (!delivered) {
      // JS 没在运行（进程被系统回收等）→ 记下待处理 + 通知；下次打开 App 会补处理
      ScreenshotWatcherModule.postPendingNotification(applicationContext, uri)
    }
  }

  private data class ImageRow(val id: Long, val name: String, val path: String, val dateAdded: Long)

  private fun queryLatestImage(): ImageRow? {
    val projection = arrayOf(
      MediaStore.Images.Media._ID,
      MediaStore.Images.Media.DISPLAY_NAME,
      MediaStore.Images.Media.DATE_ADDED,
      MediaStore.Images.Media.DATA,
    )
    return try {
      contentResolver.query(
        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
        projection, null, null,
        "${MediaStore.Images.Media._ID} DESC",
      )?.use { c ->
        if (!c.moveToFirst()) return null
        val idIdx = c.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
        val nameIdx = c.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
        val dateIdx = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
        val dataIdx = c.getColumnIndex(MediaStore.Images.Media.DATA)
        val relIdx = c.getColumnIndex("relative_path")   // API 29+，老系统为 -1
        val data = if (dataIdx >= 0) (c.getString(dataIdx) ?: "") else ""
        val rel = if (relIdx >= 0) (c.getString(relIdx) ?: "") else ""
        ImageRow(
          id = c.getLong(idIdx),
          name = c.getString(nameIdx) ?: "",
          path = if (data.isNotEmpty()) data else rel,
          dateAdded = c.getLong(dateIdx),
        )
      }
    } catch (e: Exception) {
      Log.w(TAG, "query failed: " + e.message)
      null
    }
  }

  companion object {
    @Volatile
    var running: Boolean = false
    const val CHANNEL_WATCH = "seamless_watch"
    const val NOTIFY_WATCH_ID = 4200
    const val TAG = "SeamlessWatch"
  }
}
