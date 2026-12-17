// 本地 OCR 识别 + 文字规则解析（不依赖视觉大模型，完全离线）
// iOS: Apple Vision；Android: Google ML Kit（内置中文模型）
import { recognizeText } from '@dariyd/react-native-text-recognition';
import { ReceiptDraft, Account, AIConfig } from './types';
import { matchBankAccount, guessCategory } from './receipt';
import { classifyBySmallModel } from './ai';

/** 对本地图片文件做 OCR，返回完整文本 */
export async function ocrImageFile(fileUri: string): Promise<string> {
  const res = await recognizeText(fileUri, {
    languages: ['zh-Hans', 'zh-Hant', 'en'],
    recognitionLevel: 'line',
  });
  if ((res as any).error) {
    throw new Error((res as any).errorMessage || '本地 OCR 识别失败');
  }
  return String(res.fullText || '');
}

/** 从 OCR 文本中提取金额（优先带「实付/支付金额/合计/付款金额」等上下文） */
export function parseAmountFromText(text: string): number {
  const s = text.replace(/,/g, '');
  const pats: RegExp[] = [
    /(?:实付|实付款|实际支付|支付金额|付款金额|合计|总计|应付|消费金额)[^\d¥￥]{0,8}[¥￥]?\s*(-?\d+(?:\.\d{1,2})?)/,
    /[¥￥]\s*(\d+(?:\.\d{1,2})?)/,
    /(-?\d+(?:\.\d{1,2})?)\s*元/,
  ];
  for (const p of pats) {
    const m = s.match(p);
    if (m) {
      const n = Math.abs(parseFloat(m[1]));
      if (!isNaN(n) && n > 0) return Math.round(n * 100) / 100;
    }
  }
  return 0;
}

/** 从 OCR 文本中提取商户名（「商户/收款方」等关键词，或带店铺特征的文本） */
export function parseMerchantFromText(text: string): string {
  const lines = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  // 1) 明确字段
  for (const l of lines) {
    const m = l.match(/(?:商户名称|商户|收款方|收款人|交易对象|商家|店铺名称|店铺)[\s:：]*([^\s，,。]{2,20})/);
    if (m && m[1] && !/^(名称|信息|详情)$/.test(m[1])) return m[1].trim();
  }
  // 2) 含店铺特征词的短文本行
  const shopWords = /(店|面馆|炒面|饭店|餐厅|火锅|超市|便利店|药房|药店|医院|影院|咖啡|奶茶|书店|服装|服饰|加油站|酒店|宾馆|菜馆|小吃|烧烤|面|饭|粉|粥|包子|馒头|饺子|快递|驿站|停车)/;
  for (const l of lines) {
    if (l.length >= 2 && l.length <= 20 && shopWords.test(l) && !/¥|￥|元|支付|交易|账单|时间|日期/.test(l)) return l;
  }
  return '';
}

/** 从 OCR 文本中提取卡尾号（如 (7599)、尾号7599、****7599） */
export function parseCardTailFromText(text: string): string {
  const pats: RegExp[] = [
    /(?:尾号|尾數|尾数)\s*(\d{4})/,
    /[（(]\s*(\d{4})\s*[)）]/,
    /[*＊]{4}\s*(\d{4})/,
    /(\d{4})\s*$/, // 行尾四位数字
  ];
  for (const p of pats) {
    const m = text.match(p);
    if (m) return m[1];
  }
  return '';
}

/** 主入口：本地 OCR 文本 → ReceiptDraft（不落账，交 UI 确认） */
export async function recognizeReceiptLocal(
  fileUri: string, accounts: Account[], currentLedgerId: string, aiConfig?: AIConfig,
): Promise<ReceiptDraft> {
  const rawText = await ocrImageFile(fileUri);
  const merchant = parseMerchantFromText(rawText);
  const amount = parseAmountFromText(rawText);
  const cardTail = parseCardTailFromText(rawText);
  const account = matchBankAccount(rawText, cardTail, accounts);
  // 分类判断：本地关键词规则打底；若配置了 AI（可配超小模型省费用），用 API 小模型复核
  let category = merchant ? guessCategory(merchant) : '其他';
  if (aiConfig?.enabled && aiConfig.apiKey && (merchant || rawText)) {
    try {
      const aiCat = await classifyBySmallModel(`${merchant || ''} ${rawText.slice(0, 200)}`, aiConfig);
      if (aiCat) category = aiCat;
    } catch { /* 小模型调用失败：保留本地规则结果 */ }
  }
  return {
    merchant, amount, cardTail,
    cardKeyword: rawText.slice(0, 200),
    category,
    accountId: account?.id,
    ledgerId: currentLedgerId,
    rawText,
  };
}
