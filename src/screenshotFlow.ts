// 「截图识别 → 免二次确认自动落账」的纯逻辑（便于单测）
import { ReceiptDraft, Transaction } from './types';

/**
 * 能否免确认直接入账：必须同时有 商户 + 金额 > 0 + 已匹配到支付账户。
 * 任一缺失则不能自动落账（否则只能记错账或丢账），回到「补录面板」让用户补全。
 */
export function canAutoBookScreenshot(d: ReceiptDraft | null | undefined): boolean {
  if (!d) return false;
  const merchant = (d.merchant || '').trim();
  const amount = Number(d.amount);
  return merchant.length > 0 && isFinite(amount) && amount > 0 && !!d.accountId;
}

export interface BuildScreenshotTxOptions {
  id: string;
  accountId: string;
  ledgerId: string;
  category: string;
  imageUri?: string;
  createdAt?: number;
}

/** 用识别结果组装一笔「截图记账」账单（交易方 = 商户，备注留空；原图路径写入 imageUri） */
export function buildScreenshotTransaction(d: ReceiptDraft, opts: BuildScreenshotTxOptions): Transaction {
  return {
    id: opts.id,
    type: 'expense',
    amount: Math.round(Number(d.amount) * 100) / 100,
    category: opts.category || '其他',
    note: '',
    merchant: (d.merchant || '').trim(),
    accountId: opts.accountId,
    ledgerId: opts.ledgerId,
    createdAt: opts.createdAt ?? Date.now(),
    source: 'screenshot',
    imageUri: opts.imageUri || undefined,
  };
}
