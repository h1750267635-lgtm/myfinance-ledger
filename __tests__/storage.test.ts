// 存储层余额逻辑单测：记账 / 编辑（金额、账户）/ 删除 后的余额与账本结余
jest.mock('@react-native-async-storage/async-storage', () => {
  let store: Record<string, string> = {};
  const mock = {
    getItem: jest.fn((k: string) => Promise.resolve(store[k] ?? null)),
    setItem: jest.fn((k: string, v: string) => { store[k] = v; return Promise.resolve(); }),
    removeItem: jest.fn((k: string) => { delete store[k]; return Promise.resolve(); }),
    clear: jest.fn(() => { store = {}; return Promise.resolve(); }),
    __reset: () => { store = {}; },
  };
  return { __esModule: true, default: mock, ...mock };
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  initStorage, getAccounts, getLedgers, getTransactions,
  addTransaction, updateTransaction, deleteTransaction, addLedger,
  upsertBudget, deleteBudget, getBudget,
} from '../src/storage';
import type { Transaction } from '../src/types';

const ICBC = 'acc_icbc_7599';   // 默认余额 5000
const CASH = 'acc_cash';        // 默认余额 0
const ALIPAY = 'acc_alipay';    // 默认余额 0
const LEDGER = 'ledger_default';

function tx(over: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx1', type: 'expense', amount: 20, category: '餐饮',
    accountId: ICBC, ledgerId: LEDGER, createdAt: Date.now(), ...over,
  };
}
async function bal(id: string) { return (await getAccounts()).find(a => a.id === id)!.balance; }
async function ledgerBal() { return (await getLedgers()).find(l => l.id === LEDGER)!.balance || 0; }

beforeEach(async () => {
  (AsyncStorage as any).__reset();
  await initStorage();
});

describe('新增账单', () => {
  it('支出 20：账户 5000→4980，账本结余 -20', async () => {
    await addTransaction(tx());
    expect(await bal(ICBC)).toBe(4980);
    expect(await ledgerBal()).toBe(-20);
  });
  it('收入 100：账户 5000→5100，账本结余 +100', async () => {
    await addTransaction(tx({ id: 'inc1', type: 'income', amount: 100, category: '工资' }));
    expect(await bal(ICBC)).toBe(5100);
    expect(await ledgerBal()).toBe(100);
  });
});

describe('删除账单并恢复余额', () => {
  it('需求示例：原余额 1100 → 记支出 20 变 1080 → 删除后恢复 1100', async () => {
    await addTransaction(tx({ id: 'base', type: 'income', amount: 1100, category: '工资' }));
    expect(await bal(ICBC)).toBe(6100);
    await addTransaction(tx({ id: 'spend', amount: 20 }));
    expect(await bal(ICBC)).toBe(6080);
    await deleteTransaction('spend');
    expect(await bal(ICBC)).toBe(6100);
    expect(await ledgerBal()).toBe(1100);
    expect((await getTransactions()).find(t => t.id === 'spend')).toBeUndefined();
  });
  it('删除收入：把收入金额扣回', async () => {
    await addTransaction(tx({ id: 'inc', type: 'income', amount: 100, category: '工资' }));
    expect(await bal(ICBC)).toBe(5100);
    await deleteTransaction('inc');
    expect(await bal(ICBC)).toBe(5000);
    expect(await ledgerBal()).toBe(0);
  });
  it('转账：只移动余额（转出 -、转入 +），删除后两边都恢复，账本结余不变', async () => {
    const tr = tx({ id: 'tr', type: 'transfer', amount: 2000, category: '转账', accountId: ICBC, toAccountId: ALIPAY });
    await addTransaction(tr);
    expect(await bal(ICBC)).toBe(3000);
    expect(await bal(ALIPAY)).toBe(2000);
    expect(await ledgerBal()).toBe(0);
    await deleteTransaction('tr');
    expect(await bal(ICBC)).toBe(5000);
    expect(await bal(ALIPAY)).toBe(0);
  });
});

describe('编辑账单并同步余额', () => {
  it('改金额 20→50：余额 4980→4950，账本结余 -20→-50', async () => {
    await addTransaction(tx());
    expect(await bal(ICBC)).toBe(4980);
    const res = await updateTransaction('tx1', { amount: 50 });
    expect(res.ok).toBe(true);
    expect(await bal(ICBC)).toBe(4950);
    expect(await ledgerBal()).toBe(-50);
    expect((await getTransactions())[0]).toMatchObject({ amount: 50, category: '餐饮', accountId: ICBC });
  });
  it('改品类不影响余额', async () => {
    await addTransaction(tx());
    const res = await updateTransaction('tx1', { category: '购物' });
    expect(res.ok).toBe(true);
    expect(await bal(ICBC)).toBe(4980);
    expect((await getTransactions())[0].category).toBe('购物');
  });
  it('换支付账户：旧账户借回、新账户扣减（4980→5000 且 0→-20）', async () => {
    await addTransaction(tx());
    const res = await updateTransaction('tx1', { accountId: CASH });
    expect(res.ok).toBe(true);
    expect(await bal(ICBC)).toBe(5000);
    expect(await bal(CASH)).toBe(-20);
    expect((await getTransactions())[0].accountId).toBe(CASH);
  });
  it('金额与账户同时改：一次算清（20→30，ICBC→CASH）', async () => {
    await addTransaction(tx());
    const res = await updateTransaction('tx1', { amount: 30, accountId: CASH, category: '娱乐' });
    expect(res.ok).toBe(true);
    expect(await bal(ICBC)).toBe(5000);
    expect(await bal(CASH)).toBe(-30);
    expect(await ledgerBal()).toBe(-30);
    expect((await getTransactions())[0]).toMatchObject({ amount: 30, accountId: CASH, category: '娱乐' });
  });
  it('金额非法（<=0）→ ok:false，且余额不变', async () => {
    await addTransaction(tx());
    const res = await updateTransaction('tx1', { amount: 0 });
    expect(res.ok).toBe(false);
    expect(await bal(ICBC)).toBe(4980);
    expect((await getTransactions())[0].amount).toBe(20);
  });
  it('账单不存在 → ok:false', async () => {
    expect((await updateTransaction('nope', { amount: 5 })).ok).toBe(false);
  });
  it('转账记录不可编辑', async () => {
    await addTransaction(tx({ id: 'tr', type: 'transfer', amount: 100, category: '转账', accountId: ICBC, toAccountId: ALIPAY }));
    const res = await updateTransaction('tr', { amount: 200 });
    expect(res.ok).toBe(false);
    expect(await bal(ICBC)).toBe(4900);
  });
  it('收入改金额 100→150 方向正确（余额增加 50）', async () => {
    await addTransaction(tx({ id: 'inc', type: 'income', amount: 100, category: '工资' }));
    const res = await updateTransaction('inc', { amount: 150 });
    expect(res.ok).toBe(true);
    expect(await bal(ICBC)).toBe(5150);
    expect(await ledgerBal()).toBe(150);
  });
});

describe('编辑：日期 / 商户 / 备注', () => {
  it('改日期：createdAt 落到指定日期，余额不变', async () => {
    await addTransaction(tx());
    const ts = new Date(2026, 11, 6, 12, 0, 0).getTime();
    const res = await updateTransaction('tx1', { createdAt: ts });
    expect(res.ok).toBe(true);
    const d = new Date((await getTransactions())[0].createdAt);
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 12, 6]);
    expect(await bal(ICBC)).toBe(4980);
  });
  it('改商户/备注，可清空；不影响余额', async () => {
    await addTransaction(tx({ merchant: '旧商户', note: '旧备注' }));
    await updateTransaction('tx1', { merchant: '荣星家悦超市', note: '体验测试-午餐' });
    let t = (await getTransactions())[0];
    expect(t.merchant).toBe('荣星家悦超市');
    expect(t.note).toBe('体验测试-午餐');
    await updateTransaction('tx1', { merchant: '', note: '' });
    t = (await getTransactions())[0];
    expect(t.merchant).toBe('');
    expect(t.note).toBe('');
    expect(await bal(ICBC)).toBe(4980);
  });
});

describe('预算清除', () => {
  it('设置某月预算后可清除', async () => {
    await upsertBudget({ month: '2026-12', total: 3000, categoryBudgets: {} });
    expect((await getBudget('2026-12'))?.total).toBe(3000);
    await deleteBudget('2026-12');
    expect(await getBudget('2026-12')).toBeUndefined();
  });
});

describe('账单详情改版新增的编辑能力（换账本 / 截图 / 标签 / 标记）', () => {
  it('换所属账本：旧账本结余撤销、新账本结余入账，账户余额不变', async () => {
    const lid = await addLedger('旅行账本');
    await addTransaction(tx());
    expect(await ledgerBal()).toBe(-20);
    const res = await updateTransaction('tx1', { ledgerId: lid });
    expect(res.ok).toBe(true);
    expect(await ledgerBal()).toBe(0);
    expect((await getLedgers()).find(l => l.id === lid)!.balance).toBe(-20);
    expect(await bal(ICBC)).toBe(4980);
  });
  it('未知账本被拒绝，不产生任何余额变动', async () => {
    await addTransaction(tx());
    const res = await updateTransaction('tx1', { ledgerId: 'no_such_ledger' });
    expect(res.ok).toBe(false);
    expect(await ledgerBal()).toBe(-20);
    expect(await bal(ICBC)).toBe(4980);
  });
  it('标签去空/去重/最多 8 个；报销、不计收支、不计预算标记可保存', async () => {
    await addTransaction(tx());
    const res = await updateTransaction('tx1', {
      tags: [' 差旅 ', '差旅', '', '报销', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      reimburse: true, excludeFromStats: true, excludeFromBudget: true,
    });
    expect(res.ok).toBe(true);
    const t = (await getTransactions())[0];
    expect(t.tags).toEqual(['差旅', '报销', 'a', 'b', 'c', 'd', 'e', 'f']);
    expect(t.reimburse).toBe(true);
    expect(t.excludeFromStats).toBe(true);
    expect(t.excludeFromBudget).toBe(true);
    await updateTransaction('tx1', { excludeFromStats: false });
    const t2 = (await getTransactions())[0];
    expect(t2.excludeFromStats).toBe(false);
    expect(t2.excludeFromBudget).toBe(true);
    expect(t2.tags).toHaveLength(8);
  });
  it('截图原图路径：落账时保存、后续编辑保留、置空即移除', async () => {
    await addTransaction(tx({ source: 'screenshot', imageUri: 'file:///data/user/0/x/files/receipts/a.jpg' }));
    let t = (await getTransactions())[0];
    expect(t.source).toBe('screenshot');
    expect(t.imageUri).toBe('file:///data/user/0/x/files/receipts/a.jpg');
    await updateTransaction('tx1', { note: '补充备注' });
    t = (await getTransactions())[0];
    expect(t.imageUri).toBe('file:///data/user/0/x/files/receipts/a.jpg');
    await updateTransaction('tx1', { imageUri: '' });
    t = (await getTransactions())[0];
    expect(t.imageUri).toBeUndefined();
    expect(t.note).toBe('补充备注');
  });
});
