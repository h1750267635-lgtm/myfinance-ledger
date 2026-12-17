// 截图识别：调用 OpenAI 兼容的「视觉」接口，从支付截图中提取商户 / 金额 / 支付方式
// 复用设置页的 AI 配置（Base URL / Key / 模型），视觉模型可单独指定 visionModel

import { AIConfig, ReceiptDraft, Account } from './types';
import { getCategories } from './storage';

type ImagePart = { type: 'image_url'; image_url: { url: string } };
type TextPart = { type: 'text'; text: string };

function normalizeChatUrl(baseUrl: string): string {
  let u = baseUrl.trim().replace(/\/+$/, '');
  if (!/\/chat\/completions$/.test(u)) u = `${u}/chat/completions`;
  return u;
}

function dataUrlFromBase64(base64: string, mime = 'image/jpeg'): string {
  if (base64.startsWith('data:')) return base64;
  return `data:${mime};base64,${base64}`;
}

/** 调用视觉模型识别截图返回原始文本 */
async function visionChat(config: AIConfig, base64: string, system: string): Promise<string> {
  if (!config.enabled || !config.apiKey) {
    throw new Error('请先在「设置」页启用 AI 并填写 API Key');
  }
  const parts: (TextPart | ImagePart)[] = [
    { type: 'text', text: '请识别这张支付截图，按系统要求输出 JSON。' },
    { type: 'image_url', image_url: { url: dataUrlFromBase64(base64) } },
  ];
  const resp = await fetch(normalizeChatUrl(config.baseUrl), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.visionModel?.trim() || config.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: parts },
      ],
      temperature: 0,
      stream: false,
    }),
  });
  const data = await resp.json() as any;
  if (!resp.ok || data.error) throw new Error(data.error?.message || `视觉识别失败 HTTP ${resp.status}`);
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('视觉模型未返回内容（请确认模型支持图片输入）');
  return typeof content === 'string' ? content : JSON.stringify(content);
}

function extractJson(text: string): any {
  let s = text.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const start = s.search(/[\[{]/);
  if (start < 0) throw new Error('识别结果中没有 JSON');
  const open = s[start];
  const close = open === '[' ? ']' : '}';
  const end = s.lastIndexOf(close);
  return JSON.parse(s.slice(start, end + 1));
}

/** 商户名 → 粗略分类（本地关键词规则，AI 结果可覆盖） */
export function guessCategory(merchant: string): string {
  const rules: { kw: string[]; cat: string }[] = [
    { kw: ['面', '炒面', '饭', '餐', '小吃', '奶茶', '咖啡', '烧烤', '火锅', '外卖', '包子', '粉', '粥', '披萨', '肯德基', '麦当劳', '星巴克'], cat: '餐饮' },
    { kw: ['打车', '出租', '地铁', '公交', '加油', '停车', '高铁', '机票', '滴滴'], cat: '交通' },
    { kw: ['超市', '商场', '服饰', '淘宝', '京东', '拼多多', '便利店', '药店'], cat: '购物' },
    { kw: ['医院', '诊所', '药房', '体检'], cat: '医疗' },
    { kw: ['电影', '游戏', 'KTV', '娱乐', '健身'], cat: '娱乐' },
    { kw: ['学费', '书店', '培训', '课程'], cat: '学习' },
    { kw: ['房租', '物业', '水电', '燃气'], cat: '居家' },
  ];
  for (const r of rules) if (r.kw.some(k => merchant.includes(k))) return r.cat;
  return '其他';
}

/** 从识别的支付方式文字中匹配现有银行卡账户；返回 undefined 表示需用户选择 */
export function matchBankAccount(keyword: string | undefined, tail: string | undefined, accounts: Account[]): Account | undefined {
  const banks = accounts.filter(a => a.kind === 'bank' || a.cardTail);
  if (!banks.length) return undefined;
  // 优先尾号精确匹配
  if (tail) {
    const byTail = banks.find(a => a.cardTail === tail || a.name.includes(tail));
    if (byTail) return byTail;
  }
  // 其次银行名称匹配（唯一命中才算，多个命中交给用户选）
  if (keyword) {
    const byBank = banks.filter(a => a.bankName && keyword.includes(a.bankName));
    if (byBank.length === 1) return byBank[0];
    if (byBank.length > 1) return undefined; // 同一银行多张卡 → 用户选
    const byName = banks.filter(a => keyword.includes(a.name));
    if (byName.length === 1) return byName[0];
    const byType = banks.filter(a => a.cardType && keyword.includes(a.cardType));
    if (byType.length === 1) return byType[0];
  }
  return undefined;
}

/** 主入口：识别截图 → ReceiptDraft（不落账，交 UI 确认） */
export async function recognizeReceipt(base64: string, config: AIConfig, accounts: Account[], currentLedgerId: string): Promise<ReceiptDraft> {
  const categories = await getCategories();
  const catList = categories.filter(c => c.type === 'expense').map(c => c.name).join('、');
  const system = [
    '你是支付截图识别助手。从截图中提取：商户名称、消费金额、支付方式（银行卡）。',
    `可消费分类：${catList}。`,
    '只输出 JSON：{"merchant":"商户名","amount":数字,"cardKeyword":"支付方式原文，如 工商银行储蓄卡","cardTail":"卡号后4位数字","category":"分类名"}',
    '金额取实际支付数字；找不到某字段用空字符串或 0；不要编造。只输出 JSON。',
  ].join('\n');
  const raw = await visionChat(config, base64, system);
  let parsed: any;
  try { parsed = extractJson(raw); }
  catch { parsed = {}; }
  const merchant = String(parsed.merchant || '').trim();
  const amount = Number(parsed.amount) || 0;
  const cardTail = String(parsed.cardTail || '').replace(/\D/g, '').slice(-4);
  const cardKeyword = String(parsed.cardKeyword || '').trim();
  const account = matchBankAccount(cardKeyword, cardTail, accounts);
  const category = String(parsed.category || '').trim() || (merchant ? guessCategory(merchant) : '其他');
  return {
    merchant, amount, cardTail, cardKeyword, category,
    accountId: account?.id,
    ledgerId: currentLedgerId,
    rawText: raw,
  };
}

/** 缺少关键信息判断（边界条件：无商户/无金额/无支付方式 → 不自动扣款） */
export function draftIncomplete(d: ReceiptDraft): boolean {
  return !d.merchant || !d.amount || d.amount <= 0 || !d.accountId;
}
