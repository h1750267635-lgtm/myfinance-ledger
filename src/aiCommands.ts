// AI 指令：把自然语言解析成 App 操作意图（记账 / 添加银行卡 / 添加账户 / 添加账本 / 删除类）
// 设计原则：
//  - AI 只负责「意图 + 字段」的解析；字段完整性由本地 validateAICommand 再校验一遍（不盲信模型）。
//  - 添加类：校验通过 → 映射到数据模型 → 写入 → 返回文字反馈。
//  - 删除类：解析出目标后**不执行**，由 UI 先弹确认对话框，确认后才调用 delete*；本文件只提供「匹配」函数。
//  - 删除目标 0 个/多个：返回空数组或全部候选，由 UI 提示用户澄清，绝不随手删。

import { AIConfig, Account, Ledger, Transaction, ParsedTransaction } from './types';
import { chat, extractJson } from './ai';
import {
  getCategories, getAccounts, getLedgers, addAccount, addLedger,
  accountLabel, uid,
} from './storage';
import { theme } from './theme';

export type AIIntentName =
  | 'add_transactions'
  | 'add_bank_card'
  | 'add_account'
  | 'add_ledger'
  | 'delete_account'
  | 'delete_transaction'
  | 'delete_ledger'
  | 'unknown';

export const AI_INTENTS: AIIntentName[] = [
  'add_transactions', 'add_bank_card', 'add_account', 'add_ledger',
  'delete_account', 'delete_transaction', 'delete_ledger', 'unknown',
];

/** 各意图的 data 字段（按意图取用；未用到的字段忽略） */
export interface AICommandData {
  // add_transactions
  transactions?: ParsedTransaction[];
  // add_bank_card / add_account / add_ledger / delete_ledger
  bankName?: string;
  cardType?: string;
  cardTail?: string;
  name?: string;
  kind?: 'cash' | 'wallet' | 'bank';
  balance?: number;
  // delete_account
  accountName?: string;
  // delete_transaction
  merchant?: string;
  note?: string;
  category?: string;
  amount?: number;
  date?: string; // YYYY-MM-DD
}

export interface AICommand {
  intent: AIIntentName;
  data: AICommandData;
  /** 缺失/无效字段（英文 key，见 FIELD_LABELS）；非空时不得写入任何数据 */
  missing: string[];
  /** AI 追加的一句追问（可选） */
  question?: string;
}

/** 字段 → 中文提示文案 */
export const FIELD_LABELS: Record<string, string> = {
  transactions: '要记的账目（金额等）',
  bankName: '银行名称',
  cardTail: '卡号后 4 位',
  balance: '金额',
  name: '名称',
  delete_account_target: '要删除的账户（名称，或银行名称 + 尾号）',
  delete_transaction_target: '要删除的账单（商户、备注、金额或日期）',
  transfer_accounts: '转账的转出账户和转入账户（两个不同账户）',
};

// ---------- 小工具 ----------
const isBlank = (v: unknown): boolean =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function normTail(v: unknown): string | undefined {
  if (isBlank(v)) return undefined;
  const d = String(v).replace(/\D/g, '');
  return d || undefined;
}

function normNum(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  if (!isFinite(n)) return undefined;
  return Math.round(n * 100) / 100;
}

function normText(v: unknown): string | undefined {
  if (isBlank(v)) return undefined;
  return String(v).trim();
}

// ---------- 校验 ----------
/** 本地校验（不依赖模型自报的 missing）：返回缺失/无效的字段 key 列表 */
export function validateAICommand(intent: AIIntentName, data: AICommandData): string[] {
  const m: string[] = [];
  switch (intent) {
    case 'add_transactions':
      if (!data.transactions || data.transactions.length === 0) m.push('transactions');
      else if (data.transactions.some(t => t.type === 'transfer' && (!t.from || !t.to || t.from === t.to))) m.push('transfer_accounts');
      break;
    case 'add_bank_card':
      if (isBlank(data.bankName)) m.push('bankName');
      if (!data.cardTail || !/^\d{4}$/.test(data.cardTail)) m.push('cardTail');
      if (typeof data.balance !== 'number' || !isFinite(data.balance)) m.push('balance');
      break;
    case 'add_account':
      if (isBlank(data.name)) m.push('name');
      if (typeof data.balance !== 'number' || !isFinite(data.balance)) m.push('balance');
      break;
    case 'add_ledger':
      if (isBlank(data.name)) m.push('name');
      break;
    case 'delete_account':
      if (isBlank(data.accountName) && isBlank(data.bankName) && !data.cardTail) {
        m.push('delete_account_target');
      } else if (data.cardTail && !/^\d{4}$/.test(data.cardTail)) {
        m.push('cardTail');
      }
      break;
    case 'delete_transaction':
      if (isBlank(data.merchant) && isBlank(data.note) && isBlank(data.category)
        && typeof data.amount !== 'number' && isBlank(data.date)) {
        m.push('delete_transaction_target');
      }
      break;
    case 'delete_ledger':
      if (isBlank(data.name)) m.push('name');
      break;
    case 'unknown':
    default:
      break;
  }
  return m;
}

/** AI 原始 JSON → 规范化后的 AICommand（含本地校验补出的 missing） */
export function normalizeAICommand(raw: any): AICommand {
  const rawIntent = raw && typeof raw === 'object' ? raw.intent : undefined;
  const intent: AIIntentName = AI_INTENTS.includes(rawIntent) ? rawIntent : 'unknown';
  const rd = raw && typeof raw === 'object' && raw.data && typeof raw.data === 'object' ? raw.data : {};

  const data: AICommandData = {};

  if (intent === 'add_transactions') {
    const arr = Array.isArray(rd.transactions) ? rd.transactions
      : Array.isArray(rd) ? rd : [];
    data.transactions = arr.map((it: any): ParsedTransaction => ({
      type: it?.type === 'income' ? 'income' : it?.type === 'transfer' ? 'transfer' : 'expense',
      amount: Math.abs(Number(it?.amount) || 0),
      category: String(it?.category || (it?.type === 'transfer' ? '转账' : '其他')),
      note: it?.note ? String(it.note) : undefined,
      account: normText(it?.account),
      from: normText(it?.from),
      to: normText(it?.to),
      date: normText(it?.date),
    })).filter((t: ParsedTransaction) => t.amount > 0);
  }

  data.bankName = normText(rd.bankName);
  data.cardType = normText(rd.cardType);
  data.cardTail = normTail(rd.cardTail);
  data.name = normText(rd.name);
  data.balance = normNum(rd.balance);
  data.accountName = normText(rd.accountName);
  data.kind = rd.kind === 'cash' || rd.kind === 'wallet' || rd.kind === 'bank' ? rd.kind : undefined;
  data.merchant = normText(rd.merchant);
  data.note = normText(rd.note);
  data.category = normText(rd.category);
  data.amount = normNum(rd.amount);
  data.date = normText(rd.date);

  const modelMissing: string[] = Array.isArray(raw?.missing)
    ? raw.missing.map((x: any) => String(x)).filter((x: string) => x && x !== 'null')
    : [];
  const localMissing = validateAICommand(intent, data);
  const missing = Array.from(new Set([...modelMissing, ...localMissing]));

  const question = raw && typeof raw.question === 'string' && raw.question.trim()
    ? raw.question.trim() : undefined;

  return { intent, data, missing, question };
}

/** 把缺失字段拼成给用户看的一句提示；无缺失返回空串 */
export function missingText(cmd: AICommand): string {
  if (!cmd.missing.length) return '';
  return cmd.missing.map(k => FIELD_LABELS[k] || k).join('、');
}

// ---------- 目标匹配（删除前用于定位；纯函数，方便单测） ----------

/** 把毫秒时间戳格式化为本地日期 YYYY-MM-DD */
export function formatDate(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 匹配用的规范化：去掉「尾号」和空白，让「工商银行储蓄卡7599」能匹配「工商银行储蓄卡尾号7599」 */
function normAccText(s?: string): string {
  return (s || '').replace(/尾号|\s+/g, '');
}

function textMatch(vals: (string | undefined)[], needle?: string): boolean {
  const n = (needle || '').trim();
  if (!n) return true;
  const nn = normAccText(n);
  return vals.some(v => {
    if (!v) return false;
    const vv = normAccText(v);
    return vv.includes(nn) || nn.includes(vv) || v.includes(n) || n.includes(v);
  });
}

/** 日期字符串 YYYY-MM-DD → 时间戳（本地中午 12:00，避免时区跨日）；缺省/非法用 fallback */
export function dateStrToTs(date?: string, fallback: number = Date.now()): number {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec((date || '').trim());
  if (!m) return fallback;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(y, mo - 1, d, 12, 0, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return fallback;
  return dt.getTime();
}

/** 把一句账户关键词（如「工商银行储蓄卡7599」「支付宝小荷包」）解析成唯一账户；无法唯一确定返回 undefined */
export function resolveAccountHint(accounts: Account[], hint?: string): Account | undefined {
  const h = (hint || '').trim();
  if (!h) return undefined;
  const exact = accounts.filter(a => a.name === h || accountLabel(a) === h);
  if (exact.length === 1) return exact[0];
  const m = matchAccounts(accounts, { accountName: h });
  return m.length === 1 ? m[0] : undefined;
}

/** 按账户信息匹配账户/银行卡；无任何定位条件返回 []（避免误匹配全部） */
export function matchAccounts(
  accounts: Account[],
  spec: Pick<AICommandData, 'accountName' | 'bankName' | 'cardTail'>,
): Account[] {
  const name = (spec.accountName || '').trim();
  const bank = (spec.bankName || '').trim();
  const tail = (spec.cardTail || '').trim();
  if (!name && !bank && !tail) return [];
  // 先按尾号 / 银行过滤
  let base = accounts.filter(a => {
    if (tail && (a.cardTail || '') !== tail) return false;
    if (bank) {
      const ab = a.bankName || '';
      if (!ab || !(ab.includes(bank) || bank.includes(ab))) return false;
    }
    return true;
  });
  if (!name) return base;
  // 名称精确命中优先（避免「支付宝小荷包」把「支付宝」也带上导致误报多匹配）
  const exact = base.filter(a => a.name === name || accountLabel(a) === name);
  if (exact.length) return exact;
  // 模糊匹配：展示名/名称包含关键词，或关键词包含展示名（如「删除小荷包」）
  base = base.filter(a => textMatch([accountLabel(a), a.name, a.bankName, a.cardTail], name));
  return base;
}

/** 按账单信息匹配账单；无任何定位条件返回 [] */
export function matchTransactions(
  transactions: Transaction[],
  spec: Pick<AICommandData, 'merchant' | 'note' | 'category' | 'amount' | 'date'>,
): Transaction[] {
  const merchant = (spec.merchant || '').trim();
  const note = (spec.note || '').trim();
  const category = (spec.category || '').trim();
  const date = (spec.date || '').trim();
  const amount = typeof spec.amount === 'number' ? spec.amount : undefined;
  if (!merchant && !note && !category && !date && amount === undefined) return [];
  return transactions.filter(t => {
    if (amount !== undefined && Math.abs(t.amount - amount) > 0.005) return false;
    if (date && formatDate(t.createdAt) !== date) return false;
    if (!textMatch([t.merchant, t.note], merchant)) return false;
    if (!textMatch([t.note, t.merchant], note)) return false;
    if (category && !textMatch([t.category], category)) return false;
    return true;
  });
}

/** 按账本名匹配账本；空名返回 []；精确名优先，其次模糊匹配 */
export function matchLedgers(ledgers: Ledger[], name?: string): Ledger[] {
  const n = (name || '').trim();
  if (!n) return [];
  const exact = ledgers.filter(l => l.name === n);
  if (exact.length) return exact;
  return ledgers.filter(l => l.name.includes(n) || n.includes(l.name));
}

// ---------- 展示文案 ----------
export function formatAccountLine(a: Account): string {
  return `${accountLabel(a)}（余额 ¥${a.balance.toFixed(2)}）`;
}

export function formatTxLine(t: Transaction, accounts?: Account[]): string {
  const acc = accounts?.find(a => a.id === t.accountId);
  if (t.type === 'transfer') {
    const to = accounts?.find(a => a.id === t.toAccountId);
    return [
      formatDate(t.createdAt), '转账', `¥${t.amount.toFixed(2)}`,
      t.note || '',
      acc ? `从 ${accountLabel(acc)}` : '',
      to ? `至 ${accountLabel(to)}` : '',
    ].filter(Boolean).join(' · ');
  }
  const sign = t.type === 'income' ? '+' : '-';
  const label = t.merchant || t.note || '';
  return [
    formatDate(t.createdAt), t.category, `${sign}${t.amount.toFixed(2)}`,
    label,
    acc ? accountLabel(acc) : '',
  ].filter(Boolean).join(' · ');
}

// ---------- 解析：调 AI ----------
/**
 * 让 AI 把用户的一句话解析成 AICommand。
 * 注意：AI 返回的 intent 可能是 unknown；也可能是已知意图但字段缺失（missing 非空），
 * 调用方必须先看 missing，缺失时不得写入任何数据。
 */
export async function parseAICommand(text: string, config: AIConfig): Promise<AICommand> {
  const categories = await getCategories();
  const catList = categories.map(c => `${c.name}(${c.type === 'expense' ? '支出' : '收入'})`).join('、');
  const system = [
    '你是记账 App「我的记账」的指令解析器，把用户自然语言解析成一条 App 操作指令。只输出一个 JSON 对象，不要解释。',
    '可用 intent 与字段：',
    '1) add_transactions —— 记一笔或多笔收支（含工资入账、转账、消费等）。data.transactions 数组，每笔：',
    '   {"type":"expense"|"income"|"transfer","amount":数字,"category":"分类名","note":"简短备注","account":"账户关键词（可省）","from":"转出账户关键词（transfer 必填）","to":"转入账户关键词（transfer 必填）","date":"YYYY-MM-DD（可省）"}',
    '   - type=income：收入；type=expense：支出；type=transfer：自己的两个账户之间转钱（不算收支，只移动余额）。',
    '   - account 用于写清这笔钱进/出的是哪个账户（写用户说的账户名，如 工商银行储蓄卡7599、支付宝小荷包、现金、支付宝）；用户没说就省略，不要瞎猜。',
    '   - transfer 的 from/to 分别填转出、转入账户关键词；彼此必须是不同账户。',
    '   - date：用户明确说了日期（如「12月6日」）时填 YYYY-MM-DD（只说了月日就补当前年份；今天是 ' + formatDate(Date.now()) + '）；没说就省略。',
    `   - 可用分类：${catList}。分类必须从中选择；transfer 的分类固定填「转账」。`,
    '   - 同一句里先说了「工资收到某账户」，后面没指明账户的消费/转账可沿用该账户作为 account/from（上下文推断），但绝不要把没提到的账户硬写出来。',
    '2) add_bank_card —— 添加银行卡。data = {"bankName":"银行名，如 招商银行","cardType":"储蓄卡或信用卡（可省略）","cardTail":"卡号后4位","balance":数字}',
    '   balance 为当前余额；欠款/负债用负数表示（如欠款1200 → balance:-1200）。',
    '3) add_account —— 添加普通账户（现金或电子钱包，非银行卡）。data = {"name":"账户名称，如 支付宝小荷包","kind":"cash或wallet","balance":数字}',
    '4) add_ledger —— 添加账本。data = {"name":"账本名称"}',
    '5) delete_account —— 删除账户或银行卡。data 至少给出一个定位字段：{"accountName":"账户名（可省）","bankName":"银行名（可省）","cardTail":"尾号（可省）"}',
    '6) delete_transaction —— 删除一笔账单。data 至少给出一个定位字段：{"merchant":"商户/备注关键词（可省）","note":"备注（可省）","category":"分类（可省）","amount":数字（可省）,"date":"YYYY-MM-DD（可省）"}',
    '7) delete_ledger —— 删除账本。data = {"name":"账本名称"}',
    '规则：',
    '- 只做解析，绝对不要声称已完成任何操作；删除类只给出目标字段。',
    '- 缺少完成该意图所需的字段时，不要猜测补全：把缺失字段名放进 missing 数组，并在 question 里用中文追问。',
    '- 无法归入以上任何意图时：intent 填 "unknown"，question 说明没听懂。',
    '- 一笔描述里如果既有收入又有转账和支出，仍用一个 add_transactions，把每一笔依次放进 transactions 数组。',
    '- 输出格式固定为：{"intent":"...","data":{...},"missing":[],"question":""}',
  ].join('\n');
  const raw = await chat(config, system, text);
  const parsed = extractJson(raw);
  return normalizeAICommand(parsed);
}

// ---------- 添加类执行（校验通过后调用） ----------

/** 添加银行卡；返回 { ok, message }。已存在同尾号卡或同账户时不重复添加。 */
export async function executeAddBankCard(data: AICommandData): Promise<{ ok: boolean; message: string }> {
  const missing = validateAICommand('add_bank_card', data);
  if (missing.length) {
    return { ok: false, message: `信息不完整：还缺少 ${missing.map(k => FIELD_LABELS[k] || k).join('、')}` };
  }
  const bankName = (data.bankName || '').trim();
  const cardType = (data.cardType || '').trim() || '储蓄卡';
  const cardTail = data.cardTail as string;
  const balance = data.balance as number;

  const accounts = await getAccounts();
  const dup = accounts.find(a => a.cardTail === cardTail);
  if (dup) {
    return { ok: false, message: `已存在尾号 ${cardTail} 的卡「${accountLabel(dup)}」，未重复添加` };
  }
  const name = `${bankName}${cardType}尾号${cardTail}`;
  await addAccount({
    id: uid(), name, icon: '🏦', balance,
    color: theme.primary, kind: 'bank', bankName, cardType, cardTail,
  });
  return { ok: true, message: `已添加银行卡：${name}，${balance < 0 ? '欠款' : '余额'} ¥${Math.abs(balance).toFixed(2)}` };
}

/** 添加普通账户（现金/电子钱包） */
export async function executeAddAccount(data: AICommandData): Promise<{ ok: boolean; message: string }> {
  const missing = validateAICommand('add_account', data);
  if (missing.length) {
    return { ok: false, message: `信息不完整：还缺少 ${missing.map(k => FIELD_LABELS[k] || k).join('、')}` };
  }
  const name = (data.name || '').trim();
  const balance = data.balance as number;
  const kind: 'cash' | 'wallet' = data.kind === 'cash' ? 'cash' : 'wallet';
  const accounts = await getAccounts();
  if (accounts.some(a => a.name === name)) {
    return { ok: false, message: `已存在名为「${name}」的账户，未重复添加` };
  }
  await addAccount({
    id: uid(), name, icon: kind === 'cash' ? '💵' : '💳',
    balance, color: theme.primary, kind,
  });
  return { ok: true, message: `已添加账户：${name}，余额 ¥${balance.toFixed(2)}` };
}

/** 添加账本 */
export async function executeAddLedger(data: AICommandData): Promise<{ ok: boolean; message: string }> {
  const missing = validateAICommand('add_ledger', data);
  if (missing.length) {
    return { ok: false, message: `信息不完整：还缺少 ${missing.map(k => FIELD_LABELS[k] || k).join('、')}` };
  }
  const name = (data.name || '').trim();
  const ledgers = await getLedgers();
  if (ledgers.some(l => l.name === name)) {
    return { ok: false, message: `已存在名为「${name}」的账本，未重复添加` };
  }
  await addLedger(name, '📒', theme.primary);
  return { ok: true, message: `已添加账本：${name}` };
}
