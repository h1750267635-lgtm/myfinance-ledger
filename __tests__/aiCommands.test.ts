// AI 指令解析 / 校验 / 目标匹配的纯逻辑单测（不调用真实 AI）
import {
  normalizeAICommand, validateAICommand, missingText,
  matchAccounts, matchTransactions, matchLedgers, formatDate,
  dateStrToTs, resolveAccountHint, formatTxLine,
} from '../src/aiCommands';
import type { Account, Transaction, Ledger } from '../src/types';

const accounts: Account[] = [
  { id: 'cash', name: '现金', icon: '💵', balance: 0, color: '#000', kind: 'cash' },
  { id: 'cmb', name: '招商银行信用卡尾号2306', icon: '🏦', balance: -1200, color: '#000',
    kind: 'bank', bankName: '招商银行', cardType: '信用卡', cardTail: '2306' },
  { id: 'icbc', name: '工商银行储蓄卡尾号7599', icon: '🏦', balance: 5000, color: '#000',
    kind: 'bank', bankName: '工商银行', cardType: '储蓄卡', cardTail: '7599' },
  { id: 'xhb', name: '支付宝小荷包', icon: '💳', balance: 500, color: '#000', kind: 'wallet' },
];

describe('AI 指令：意图与字段校验', () => {
  it('识别「添加银行卡」完整字段', () => {
    const cmd = normalizeAICommand({
      intent: 'add_bank_card',
      data: { bankName: '招商银行', cardType: '信用卡', cardTail: '2306', balance: -1200 },
    });
    expect(cmd.intent).toBe('add_bank_card');
    expect(cmd.missing).toEqual([]);
    expect(cmd.data.balance).toBe(-1200);
    expect(cmd.data.cardTail).toBe('2306');
  });

  it('添加银行卡缺 金额 / 尾号 / 银行 时标出 missing', () => {
    expect(normalizeAICommand({ intent: 'add_bank_card', data: { bankName: '招商银行', cardTail: '2306' } }).missing)
      .toContain('balance');
    expect(normalizeAICommand({ intent: 'add_bank_card', data: { bankName: '招商银行', balance: -100 } }).missing)
      .toContain('cardTail');
    expect(normalizeAICommand({ intent: 'add_bank_card', data: { cardTail: '2306', balance: 0 } }).missing)
      .toContain('bankName');
    // 非 4 位尾号视为缺失（不做猜测）
    expect(normalizeAICommand({ intent: 'add_bank_card', data: { bankName: '招商银行', cardTail: '23', balance: 0 } }).missing)
      .toContain('cardTail');
  });

  it('识别「添加账户」：支付宝小荷包', () => {
    const cmd = normalizeAICommand({
      intent: 'add_account',
      data: { name: '支付宝小荷包', kind: 'wallet', balance: 500 },
    });
    expect(cmd.intent).toBe('add_account');
    expect(cmd.missing).toEqual([]);
    expect(cmd.data.kind).toBe('wallet');
    expect(cmd.data.balance).toBe(500);
  });

  it('添加账户缺金额 → missing 含 balance；缺名称 → 含 name', () => {
    expect(normalizeAICommand({ intent: 'add_account', data: { name: '支付宝小荷包', kind: 'wallet' } }).missing)
      .toContain('balance');
    expect(normalizeAICommand({ intent: 'add_account', data: { balance: 500 } }).missing).toContain('name');
  });

  it('无法识别的意图 → unknown', () => {
    const cmd = normalizeAICommand({ intent: 'set_avatar', data: {} });
    expect(cmd.intent).toBe('unknown');
  });

  it('「一句话记多笔」→ 多笔交易解析（原有能力）', () => {
    const cmd = normalizeAICommand({
      intent: 'add_transactions',
      data: { transactions: [
        { type: 'expense', amount: 30, category: '餐饮', note: '午餐' },
        { type: 'income', amount: 5000, category: '工资' },
      ] },
    });
    expect(cmd.missing).toEqual([]);
    expect(cmd.data.transactions).toHaveLength(2);
    expect(cmd.data.transactions![1]).toMatchObject({ type: 'income', amount: 5000 });
  });

  it('记账金额为 0 的条目被过滤；全空 → missing 含 transactions', () => {
    const cmd = normalizeAICommand({ intent: 'add_transactions', data: { transactions: [{ type: 'expense', amount: 0 }] } });
    expect(cmd.data.transactions).toHaveLength(0);
    expect(cmd.missing).toContain('transactions');
  });

  it('删除类缺少定位目标 → missing（不会进入确认/删除）', () => {
    expect(normalizeAICommand({ intent: 'delete_account', data: {} }).missing).toContain('delete_account_target');
    expect(normalizeAICommand({ intent: 'delete_transaction', data: {} }).missing).toContain('delete_transaction_target');
    expect(normalizeAICommand({ intent: 'delete_ledger', data: {} }).missing).toContain('name');
  });

  it('缺失字段说明文案', () => {
    const cmd = normalizeAICommand({ intent: 'add_bank_card', data: { bankName: '招商银行', cardTail: '2306' } });
    expect(missingText(cmd)).toContain('金额');
  });

  it('模型自报 missing 与本地校验合并', () => {
    const cmd = normalizeAICommand({ intent: 'add_account', data: { name: '支付宝小荷包', balance: 500 }, missing: ['kind'] });
    expect(cmd.missing).toContain('kind');
    // 本地不要求 kind（可推断），但模型若明确说缺，也保留提醒
  });

  it('validateAICommand：直接校验', () => {
    expect(validateAICommand('add_ledger', { name: '' })).toContain('name');
    expect(validateAICommand('add_ledger', { name: '旅行基金' })).toEqual([]);
  });
});

describe('AI 指令：删除目标匹配', () => {
  it('按尾号匹配银行卡', () => {
    expect(matchAccounts(accounts, { cardTail: '2306' }).map(a => a.id)).toEqual(['cmb']);
  });
  it('按银行+尾号匹配', () => {
    expect(matchAccounts(accounts, { bankName: '招商银行', cardTail: '2306' }).map(a => a.id)).toEqual(['cmb']);
  });
  it('按账户名关键词匹配（小荷包）', () => {
    expect(matchAccounts(accounts, { accountName: '小荷包' }).map(a => a.id)).toEqual(['xhb']);
  });
  it('精确账户名优先：支付宝小荷包只命中自己，不连带「支付宝」', () => {
    const withAlipay: Account[] = [...accounts, { id: 'alipay', name: '支付宝', icon: '💙', balance: 0, color: '#000', kind: 'wallet' }];
    expect(matchAccounts(withAlipay, { accountName: '支付宝小荷包' }).map(a => a.id)).toEqual(['xhb']);
    expect(matchAccounts(withAlipay, { accountName: '支付宝' }).map(a => a.id)).toEqual(['alipay']);
  });
  it('无任何定位条件返回空数组（不误删全部）', () => {
    expect(matchAccounts(accounts, {})).toEqual([]);
  });
  it('匹配不到返回空数组', () => {
    expect(matchAccounts(accounts, { cardTail: '9999' })).toEqual([]);
  });

  const day = Date.now();
  const txs: Transaction[] = [
    { id: 't1', type: 'expense', amount: 30, category: '餐饮', note: '午餐', accountId: 'cash', ledgerId: 'l1', createdAt: day },
    { id: 't2', type: 'expense', amount: 15, category: '交通', note: '打车', accountId: 'cash', ledgerId: 'l1', createdAt: day },
    { id: 't3', type: 'income', amount: 5000, category: '工资', note: '工资', accountId: 'icbc', ledgerId: 'l1', createdAt: day },
  ];
  it('按金额匹配账单', () => {
    expect(matchTransactions(txs, { amount: 30 }).map(t => t.id)).toEqual(['t1']);
  });
  it('按备注关键词匹配账单', () => {
    expect(matchTransactions(txs, { note: '打车' }).map(t => t.id)).toEqual(['t2']);
  });
  it('按日期+金额匹配', () => {
    expect(matchTransactions(txs, { date: formatDate(day), amount: 15 }).map(t => t.id)).toEqual(['t2']);
  });
  it('多个匹配时返回全部（由 UI 提示澄清）', () => {
    expect(matchTransactions(txs, { category: '餐饮' }).length).toBe(1);
    expect(matchTransactions(txs, { amount: 30, category: '餐饮' }).length).toBe(1);
  });
  it('无定位条件 / 匹配不到返回空数组', () => {
    expect(matchTransactions(txs, {})).toEqual([]);
    expect(matchTransactions(txs, { merchant: '不存在的商户' })).toEqual([]);
  });

  const ledgers: Ledger[] = [
    { id: 'l1', name: '日常账本', icon: '📒', color: '#000' },
    { id: 'l2', name: '旅行基金', icon: '📒', color: '#000' },
  ];
  it('按名称匹配账本', () => {
    expect(matchLedgers(ledgers, '旅行基金').map(l => l.id)).toEqual(['l2']);
    expect(matchLedgers(ledgers, '旅行').map(l => l.id)).toEqual(['l2']);
  });
  it('空名 / 匹配不到返回空数组', () => {
    expect(matchLedgers(ledgers, '')).toEqual([]);
    expect(matchLedgers(ledgers, '不存在')).toEqual([]);
  });
});

describe('AI 指令：日期 / 账户归属 / 转账', () => {
  it('add_transactions 保留 account / date / transfer 的 from/to', () => {
    const cmd = normalizeAICommand({
      intent: 'add_transactions',
      data: { transactions: [
        { type: 'income', amount: 4100, category: '工资', note: '12月工资', account: '工商银行储蓄卡7599', date: '2026-12-06' },
        { type: 'transfer', amount: 2000, category: '转账', from: '工商银行储蓄卡7599', to: '支付宝小荷包', date: '2026-12-06' },
        { type: 'expense', amount: 1000, category: '其他', note: '个人花销', account: '工商银行储蓄卡7599', date: '2026-12-06' },
      ] },
    });
    expect(cmd.missing).toEqual([]);
    const t = cmd.data.transactions!;
    expect(t[0]).toMatchObject({ type: 'income', account: '工商银行储蓄卡7599', date: '2026-12-06' });
    expect(t[1]).toMatchObject({ type: 'transfer', from: '工商银行储蓄卡7599', to: '支付宝小荷包' });
    expect(t[2]).toMatchObject({ type: 'expense', amount: 1000, account: '工商银行储蓄卡7599' });
  });

  it('转账缺少 from/to 或 from===to → missing 含 transfer_accounts', () => {
    const noTo = normalizeAICommand({ intent: 'add_transactions', data: { transactions: [{ type: 'transfer', amount: 100, from: '现金' }] } });
    expect(noTo.missing).toContain('transfer_accounts');
    const same = normalizeAICommand({ intent: 'add_transactions', data: { transactions: [{ type: 'transfer', amount: 100, from: '现金', to: '现金' }] } });
    expect(same.missing).toContain('transfer_accounts');
  });

  it('dateStrToTs：2026-12-06 → 本地 12 月 6 日；空/非法 → fallback', () => {
    const d = new Date(dateStrToTs('2026-12-06', 0));
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 12, 6]);
    expect(dateStrToTs('', 123)).toBe(123);
    expect(dateStrToTs('2026-13-40', 456)).toBe(456);
  });

  it('resolveAccountHint：尾号关键词可匹配带「尾号」的账户名', () => {
    expect(resolveAccountHint(accounts, '工商银行储蓄卡7599')?.id).toBe('icbc');
    expect(resolveAccountHint(accounts, '工商银行储蓄卡尾号7599')?.id).toBe('icbc');
    expect(resolveAccountHint(accounts, '小荷包')?.id).toBe('xhb');
    expect(resolveAccountHint(accounts, '不存在的账户')).toBeUndefined();
    expect(resolveAccountHint(accounts, '')).toBeUndefined();
  });

  it('formatTxLine：转账显示 从/至，不带 +/-', () => {
    const tx: Transaction = { id: 'tr', type: 'transfer', amount: 2000, category: '转账', note: '储蓄', accountId: 'icbc', toAccountId: 'xhb', ledgerId: 'l1', createdAt: dateStrToTs('2026-12-06', 0) };
    const line = formatTxLine(tx, accounts);
    expect(line).toContain('转账');
    expect(line).toContain('从 工商银行储蓄卡尾号7599');
    expect(line).toContain('至 支付宝小荷包');
    expect(line).not.toMatch(/\+2000/);
  });
});
