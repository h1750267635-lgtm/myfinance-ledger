// 截图原图本地存储的 JS 封装（Android: ReceiptStoreModule.kt；iOS: ReceiptStoreModule.swift）。
// 原生模块不可用时安全降级（返回 undefined），不影响记账主流程。
import { NativeModules, Platform } from 'react-native';

const native = (NativeModules as any).ReceiptStore ?? null;

/** 是否支持把截图原图保存到应用私有目录 */
export const receiptStoreSupported = !!native;

/**
 * 把图片 base64 保存到应用私有目录，返回 file:// 路径（失败/不支持返回 undefined）。
 * @param base64 带或不带 data:image/...;base64, 前缀都可以
 * @param prefix 文件名前缀，如 receipt / attach
 */
export async function saveReceiptImage(base64: string | undefined, prefix = 'receipt'): Promise<string | undefined> {
  if (!native || !base64) return undefined;
  try {
    const uri = await native.saveImage(base64, prefix);
    return typeof uri === 'string' && uri.length > 0 ? uri : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 把 content://（相册 / 后台监听到的新截屏）或 file:// / 路径 的图片复制到应用私有目录，
 * 返回 file:// 路径（无感记账/自动导入用）。
 */
export async function copyReceiptImageFromUri(uri: string | undefined, prefix = 'receipt'): Promise<string | undefined> {
  if (!native || !uri) return undefined;
  try {
    const fn = Platform.OS === 'ios' ? native.copyImage : native.saveImageFromUri;
    if (typeof fn !== 'function') return undefined;
    const out = await fn.call(native, uri, prefix);
    return typeof out === 'string' && out.length > 0 ? out : undefined;
  } catch {
    return undefined;
  }
}

/** 删除 receipts 目录下的图片（移除附件/放弃草稿时清理） */
export async function deleteReceiptImage(uri: string | undefined): Promise<void> {
  if (!native || !uri) return;
  try { await native.deleteImage(uri); } catch { /* 忽略清理失败 */ }
}
