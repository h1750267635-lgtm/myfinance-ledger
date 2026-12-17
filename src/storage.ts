// 本地数据持久化层：基于 AsyncStorage 的轻量数据仓库
// 所有界面通过这里读写，后续替换为 SQLite 或云端同步只需改本文件

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Transaction, Account, Ledger, Category, Budget, LifeNote, AppSettings,
} from './types';

const KEYS = {
  transactions: '@mf/transactions',
  accounts: '@mf/accounts',
  ledgers: '@mf/ledgers',
  categories: '@mf/categories',
  budgets: '@mf/budgets',
  notes: '@mf/notes',
  settings: '@mf/settings',
  currentLedger: '@mf/currentLedger',
};

async function read<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function write<T>(key: string, value: T): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

// 示例数据（注：初始账本/银行卡数据（待补充）；若项目已有数据则沿用现有数据）
export const DEFAULT_ACCOUNTS: Account[] = [
  { id: 'acc_cash', name: '现金', icon: '💵', balance: 0, color: '#4CAF50', kind: 'cash' },
  { id: 'acc_icbc_7599', name: '工商银行储蓄卡尾号7599', icon: '🏦', balance: 5000, color: '#9C27B0',
    kind: 'bank', bankName: '工商银行', cardType: '储蓄卡', cardTail: '7599' },
  { id: 'acc_alipay', name: '支付宝', icon: '💙', balance: 0, color: '#2196F3', kind: 'wallet' },
  { id: 'acc_wechat', name: '微信', icon: '💚', balance: 0, color: '#09BB07', kind: 'wallet' },
];

export const DEFAULT_LEDGERS: Ledger[] = [
  { id: 'ledger_default', name: '日常账本', icon: '📒', color: '#FF7043', balance: 0 },
];

export const DEFAULT_CATEGORIES: Category[] = [
  // 支出
  { id: 'c_food', name: '餐饮', icon: '🍜', type: 'expense', color: '#FF7043' },
  { id: 'c_transport', name: '交通', icon: '🚕', type: 'expense', color: '#42A5F5' },
  { id: 'c_shopping', name: '购物', icon: '🛍️', type: 'expense', color: '#EC407A' },
  { id: 'c_home', name: '居家', icon: '🏠', type: 'expense', color: '#8D6E63' },
  { id: 'c_entertain', name: '娱乐', icon: '🎮', type: 'expense', color: '#7E57C2' },
  { id: 'c_medical', name: '医疗', icon: '💊', type: 'expense', color: '#26A69A' },
  { id: 'c_education', name: '学习', icon: '📚', type: 'expense', color: '#5C6BC0' },
  { id: 'c_other_exp', name: '其他', icon: '📦', type: 'expense', color: '#78909C' },
  // 收入
  { id: 'c_salary', name: '工资', icon: '💰', type: 'income', color: '#66BB6A' },
  { id: 'c_bonus', name: '奖金', icon: '🎁', type: 'income', color: '#FFA726' },
  { id: 'c_invest', name: '理财', icon: '📈', type: 'income', color: '#29B6F6' },
  { id: 'c_other_inc', name: '其他收入', icon: '💵', type: 'income', color: '#9E9E9E' },
];

export const DEFAULT_SETTINGS: AppSettings = {
  ai: {
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-flash',
    enabled: false,
    visionModel: '',
    smallModel: '',
  },
  speech: {
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'whisper-1',
    enabled: false,
  },
  currency: '¥',
};

// ---------- 初始化（含旧数据迁移） ----------
export async function initStorage(): Promise<void> {
  if (!(await AsyncStorage.getItem(KEYS.accounts))) await write(KEYS.accounts, DEFAULT_ACCOUNTS);
  else {
    // 迁移：为老账户补 kind / 把旧的通用「银行卡」升级为带尾号的示例卡（保留已有余额）
    const accs = await getAccounts();
    let changed = false;
    accs.forEach(a => { if (!a.kind) { a.kind = a.name.includes('银行') || a.name.includes('卡') ? 'bank' : 'cash'; changed = true; } });
    const hasTailCard = accs.some(a => a.cardTail);
    if (!hasTailCard) {
      // 优先把旧的通用「银行卡」账户升级成带尾号的示例卡
      const legacy = accs.find(a => a.kind === 'bank' && !a.cardTail);
      if (legacy) {
        legacy.name = DEFAULT_ACCOUNTS[1].name;
        legacy.icon = DEFAULT_ACCOUNTS[1].icon;
        legacy.color = DEFAULT_ACCOUNTS[1].color;
        legacy.bankName = DEFAULT_ACCOUNTS[1].bankName;
        legacy.cardType = DEFAULT_ACCOUNTS[1].cardType;
        legacy.cardTail = DEFAULT_ACCOUNTS[1].cardTail;
        changed = true;
      } else {
        accs.push({ ...DEFAULT_ACCOUNTS[1] }); changed = true;
      }
    }
    if (changed) await saveAccounts(accs);
  }
  if (!(await AsyncStorage.getItem(KEYS.ledgers))) await write(KEYS.ledgers, DEFAULT_LEDGERS);
  else {
    const leds = await getLedgers();
    if (leds.some(l => l.balance === undefined)) {
      leds.forEach(l => { if (l.balance === undefined) l.balance = 0; });
      await saveLedgers(leds);
    }
  }
  if (!(await AsyncStorage.getItem(KEYS.categories))) await write(KEYS.categories, DEFAULT_CATEGORIES);
  if (!(await AsyncStorage.getItem(KEYS.settings))) await write(KEYS.settings, DEFAULT_SETTINGS);
  else {
    const s = await getSettings();
    if (s.ai.visionModel === undefined || s.ai.smallModel === undefined || s.speech.enabled === undefined) {
      await write(KEYS.settings, {
        ...s,
        ai: { ...s.ai, visionModel: s.ai.visionModel || '', smallModel: s.ai.smallModel || '' },
        speech: { ...s.speech, enabled: !!s.speech.enabled },
      });
    }
  }
  if (!(await AsyncStorage.getItem(KEYS.transactions))) await write(KEYS.transactions, []);
  if (!(await AsyncStorage.getItem(KEYS.notes))) await write(KEYS.notes, []);
  if (!(await AsyncStorage.getItem(KEYS.budgets))) await write(KEYS.budgets, []);
}

// ---------- 交易 ----------
export const getTransactions = () => read<Transaction[]>(KEYS.transactions, []);
export const saveTransactions = (t: Transaction[]) => write(KEYS.transactions, t);

export async function addTransaction(tx: Transaction): Promise<void> {
  const list = await getTransactions();
  list.unshift(tx);
  await saveTransactions(list);
  // 账户间转账：只移动余额（转出 -amount，转入 +amount），不计入收支与账本结余
  if (tx.type === 'transfer') {
    if (tx.toAccountId) {
      await adjustAccountBalance(tx.accountId, -tx.amount);
      await adjustAccountBalance(tx.toAccountId, tx.amount);
    }
    return;
  }
  // 同步账户余额 + 账本结余
  const delta = tx.type === 'income' ? tx.amount : -tx.amount;
  await adjustAccountBalance(tx.accountId, delta);
  await adjustLedgerBalance(tx.ledgerId, delta);
}

export async function deleteTransaction(id: string): Promise<void> {
  const list = await getTransactions();
  const tx = list.find(t => t.id === id);
  if (tx) {
    if (tx.type === 'transfer') {
      // 撤销转账：转出账户加回，转入账户扣回
      if (tx.toAccountId) {
        await adjustAccountBalance(tx.accountId, tx.amount);
        await adjustAccountBalance(tx.toAccountId, -tx.amount);
      }
    } else {
      const delta = tx.type === 'income' ? -tx.amount : tx.amount;
      await adjustAccountBalance(tx.accountId, delta);
      await adjustLedgerBalance(tx.ledgerId, delta);
    }
  }
  await saveTransactions(list.filter(t => t.id !== id));
}

/** updateTransaction 允许改的字段 */
export type TransactionPatch = Partial<Pick<Transaction,
  'category' | 'amount' | 'accountId' | 'merchant' | 'note' | 'createdAt' | 'ledgerId'
  | 'imageUri' | 'tags' | 'reimburse' | 'excludeFromStats' | 'excludeFromBudget'>>;

/**
 * 编辑一笔账单（品类 / 金额 / 支付账户 / 账本 / 交易方 / 备注 / 时间 / 标签 / 标记 / 截图），
 * 并同步把账户与账本余额从「旧影响」调整到「新影响」。
 * - 支出旧影响 = -旧金额，新影响 = -新金额；收入反之。
 * - 先撤销旧影响，再应用新影响（换账户/账本时天然把差额从旧账户/账本搬到新的）。
 * - 转账记录不支持编辑（返回 ok:false）。
 */
export async function updateTransaction(
  id: string,
  patch: TransactionPatch,
): Promise<{ ok: boolean; reason?: string }> {
  const list = await getTransactions();
  const idx = list.findIndex(t => t.id === id);
  if (idx < 0) return { ok: false, reason: '未找到该账单' };
  const old = list[idx];
  if (old.type === 'transfer') return { ok: false, reason: '转账记录不支持编辑' };

  const amount = patch.amount !== undefined ? Math.round(Number(patch.amount) * 100) / 100 : old.amount;
  if (!isFinite(amount) || amount <= 0) return { ok: false, reason: '金额必须大于 0' };
  const category = (patch.category ?? old.category).trim();
  if (!category) return { ok: false, reason: '品类不能为空' };
  const accountId = patch.accountId ?? old.accountId;
  const ledgerId = patch.ledgerId ?? old.ledgerId;
  const createdAt = patch.createdAt ?? old.createdAt;
  if (!isFinite(createdAt)) return { ok: false, reason: '日期无效' };

  const accounts = await getAccounts();
  if (!accounts.some(a => a.id === accountId)) return { ok: false, reason: '支付账户不存在' };
  if (!accounts.some(a => a.id === old.accountId)) return { ok: false, reason: '原支付账户不存在' };
  const ledgerIds = new Set((await getLedgers()).map(l => l.id));
  if (!ledgerIds.has(ledgerId)) return { ok: false, reason: '所属账本不存在' };
  if (!ledgerIds.has(old.ledgerId)) return { ok: false, reason: '原所属账本不存在' };

  // 1) 撤销旧影响
  const oldDelta = old.type === 'income' ? old.amount : -old.amount;
  await adjustAccountBalance(old.accountId, -oldDelta);
  await adjustLedgerBalance(old.ledgerId, -oldDelta);
  // 2) 应用新影响
  const newDelta = old.type === 'income' ? amount : -amount;
  await adjustAccountBalance(accountId, newDelta);
  await adjustLedgerBalance(ledgerId, newDelta);

  const tags = patch.tags !== undefined
    ? Array.from(new Set(patch.tags.map(t => (t || '').trim()).filter(Boolean))).slice(0, 8)
    : old.tags;

  list[idx] = {
    ...old,
    amount, category, accountId, ledgerId, createdAt,
    merchant: patch.merchant !== undefined ? (patch.merchant || '').trim() : old.merchant,
    note: patch.note !== undefined ? (patch.note || '').trim() : old.note,
    tags,
    reimburse: patch.reimburse !== undefined ? !!patch.reimburse : old.reimburse,
    excludeFromStats: patch.excludeFromStats !== undefined ? !!patch.excludeFromStats : old.excludeFromStats,
    excludeFromBudget: patch.excludeFromBudget !== undefined ? !!patch.excludeFromBudget : old.excludeFromBudget,
    imageUri: patch.imageUri !== undefined ? (patch.imageUri || undefined) : old.imageUri,
  };
  await saveTransactions(list);
  return { ok: true };
}

/** 账本结余 = 手动调整 + 交易累计（存增量） */
async function adjustLedgerBalance(ledgerId: string, delta: number): Promise<void> {
  const leds = await getLedgers();
  const idx = leds.findIndex(l => l.id === ledgerId);
  if (idx >= 0) {
    leds[idx].balance = Math.round(((leds[idx].balance || 0) + delta) * 100) / 100;
    await saveLedgers(leds);
  }
}

// ---------- 账户 ----------
export const getAccounts = () => read<Account[]>(KEYS.accounts, DEFAULT_ACCOUNTS);
export const saveAccounts = (a: Account[]) => write(KEYS.accounts, a);

async function adjustAccountBalance(accountId: string, delta: number): Promise<void> {
  const accounts = await getAccounts();
  const idx = accounts.findIndex(a => a.id === accountId);
  if (idx >= 0) {
    accounts[idx].balance = Math.round((accounts[idx].balance + delta) * 100) / 100;
    await saveAccounts(accounts);
  }
}

export async function addAccount(account: Account): Promise<void> {
  const accounts = await getAccounts();
  accounts.push(account);
  await saveAccounts(accounts);
}

export async function updateAccount(id: string, patch: Partial<Account>): Promise<void> {
  const accounts = await getAccounts();
  const idx = accounts.findIndex(a => a.id === id);
  if (idx >= 0) { accounts[idx] = { ...accounts[idx], ...patch }; await saveAccounts(accounts); }
}

export async function deleteAccount(id: string): Promise<void> {
  const accounts = await getAccounts();
  await saveAccounts(accounts.filter(a => a.id !== id));
}

/** 账户展示文案：银行卡显示「工商银行储蓄卡尾号7599」 */
export function accountLabel(a: Account): string {
  if (a.kind === 'bank' && a.bankName && a.cardTail) {
    return `${a.bankName}${a.cardType || '卡'}尾号${a.cardTail}`;
  }
  if (a.kind === 'bank' && a.cardTail) return `${a.name.replace(/\d+$/, '')}尾号${a.cardTail}`;
  return a.name;
}

/** 仅银行卡账户 */
export function isBankAccount(a: Account): boolean {
  return a.kind === 'bank' || !!a.cardTail;
}

// ---------- 账本 ----------
export const getLedgers = () => read<Ledger[]>(KEYS.ledgers, DEFAULT_LEDGERS);
export const saveLedgers = (l: Ledger[]) => write(KEYS.ledgers, l);

/** 新增账本（返回新 id） */
export async function addLedger(name: string, icon = '📒', color = '#FF7043'): Promise<string> {
  const leds = await getLedgers();
  const id = uid();
  leds.push({ id, name: name.trim(), icon, color, balance: 0 });
  await saveLedgers(leds);
  return id;
}

/** 重命名账本 */
export async function renameLedger(id: string, name: string): Promise<void> {
  if (!name.trim()) return;
  const leds = await getLedgers();
  const idx = leds.findIndex(l => l.id === id);
  if (idx >= 0) { leds[idx].name = name.trim(); await saveLedgers(leds); }
}

/** 当前选中的账本（跨页共享，供分析页按账本过滤） */
export const getCurrentLedgerId = async (): Promise<string> => (await AsyncStorage.getItem(KEYS.currentLedger)) || '';
export const setCurrentLedgerId = (id: string) => AsyncStorage.setItem(KEYS.currentLedger, id);

/** 删除账本（若该账本下仍有交易则拒绝，避免悬空引用） */
export async function deleteLedger(id: string): Promise<{ ok: boolean; reason?: string }> {
  const leds = await getLedgers();
  if (leds.length <= 1) return { ok: false, reason: '至少保留一个账本' };
  const txs = await getTransactions();
  if (txs.some(t => t.ledgerId === id)) return { ok: false, reason: '该账本下还有账单，不能删除' };
  await saveLedgers(leds.filter(l => l.id !== id));
  return { ok: true };
}

// ---------- 分类 ----------
export const getCategories = () => read<Category[]>(KEYS.categories, DEFAULT_CATEGORIES);

// ---------- 预算 ----------
export const getBudgets = () => read<Budget[]>(KEYS.budgets, []);
export const saveBudgets = (b: Budget[]) => write(KEYS.budgets, b);

export async function getBudget(month: string): Promise<Budget | undefined> {
  const list = await getBudgets();
  return list.find(b => b.month === month);
}

export async function upsertBudget(budget: Budget): Promise<void> {
  const list = await getBudgets();
  const idx = list.findIndex(b => b.month === budget.month);
  if (idx >= 0) list[idx] = budget; else list.push(budget);
  await saveBudgets(list);
}

/** 清除某个月的预算（不再用 0 表示清除） */
export async function deleteBudget(month: string): Promise<void> {
  const list = await getBudgets();
  await saveBudgets(list.filter(b => b.month !== month));
}

// ---------- 生活记录 ----------
export const getNotes = () => read<LifeNote[]>(KEYS.notes, []);
export const saveNotes = (n: LifeNote[]) => write(KEYS.notes, n);
export async function addNote(note: LifeNote): Promise<void> {
  const list = await getNotes();
  list.unshift(note);
  await saveNotes(list);
}
export async function updateNote(id: string, patch: Partial<LifeNote>): Promise<void> {
  const list = await getNotes();
  const idx = list.findIndex(n => n.id === id);
  if (idx >= 0) { list[idx] = { ...list[idx], ...patch }; await saveNotes(list); }
}
export async function deleteNote(id: string): Promise<void> {
  const list = await getNotes();
  await saveNotes(list.filter(n => n.id !== id));
}

// ---------- 设置 ----------
export const getSettings = () => read<AppSettings>(KEYS.settings, DEFAULT_SETTINGS);
export const saveSettings = (s: AppSettings) => write(KEYS.settings, s);

// 生成唯一 id
export function uid(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}
