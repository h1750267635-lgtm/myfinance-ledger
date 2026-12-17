// 无感记账（Seamless bookkeeping）
// ---------------------------------------------------------------------------
// • Android：后台「新截屏监听」（原生 ScreenshotWatcher 前台服务）→ 本地 OCR → 解析 → 自动入账；
//   用户在支付结果页截屏（可把系统「轻敲背面」设为截屏）后无需打开 App；结果用通知提示
//   （包含金额 / 商户 / 支付卡片），App 在前台时用应用内灵动岛提示。
// • iOS：系统不允许第三方 App 读「轻点背面」或窥屏。用 快捷指令：
//   设置 → 辅助功能 → 触控 → 轻点背面 → 轻点两下 → 选择快捷指令「截图识别记账」
//   快捷指令：截屏 → 我的记账「截图识别记账」(App Intent)。Intent 把图存到 App Group 并打开
//   myfinanceledger://screenshot?path=...，这里接管：OCR → 自动入账 → 灵动岛成功提示。
//   详细方案/限制见 docs/SEAMLESS-BOOKKEEPING.md。
// ---------------------------------------------------------------------------
import {
  NativeModules, Platform, AppState, PermissionsAndroid, DeviceEventEmitter, Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Transaction } from './types';
import {
  getAccounts, getLedgers, getCurrentLedgerId, getTransactions,
  addTransaction, uid, accountLabel,
} from './storage';
import { recognizeReceiptLocal } from './localOcr';
import { copyReceiptImageFromUri, deleteReceiptImage } from './receiptStore';
import { showIslandSuccess } from './components/DynamicIsland';
import { feedbackFor } from './feedbackPolicy';
import { startLedgerActivity, updateLedgerActivity } from './liveActivity';

const watcher = Platform.OS === 'android' ? (NativeModules as any).ScreenshotWatcher ?? null : null;
const STORAGE_KEY = '@mf/seamless';
const EVENT_NAME = 'ScreenshotWatcher:captured';
const URL_SCHEME_PREFIX = 'myfinanceledger://screenshot';

/** Android 上是否有后台截屏监听能力（iOS 走快捷指令，不需要这个开关） */
export const seamlessListenerSupported = !!watcher;

export async function isSeamlessEnabled(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(STORAGE_KEY)) === '1'; } catch { return false; }
}

async function ensureAndroidPermissions(): Promise<boolean> {
  try {
    const api = Number(Platform.Version);
    const perms: string[] = api >= 33
      ? ['android.permission.POST_NOTIFICATIONS', 'android.permission.READ_MEDIA_IMAGES']
      : ['android.permission.READ_EXTERNAL_STORAGE'];
    const res = await PermissionsAndroid.requestMultiple(perms as any);
    return Object.values(res).every(v => v === PermissionsAndroid.RESULTS.GRANTED);
  } catch { return false; }
}

/**
 * 打开/关闭 Android 后台截屏监听。开启时会申请「通知」+「照片和视频」权限；
 * 需要用户事先在系统里把双击/轻敲背面（或悬浮球等）设为「截屏」。
 */
export async function setSeamlessEnabled(on: boolean): Promise<{ ok: boolean; reason?: string }> {
  if (Platform.OS !== 'android') {
    return { ok: false, reason: 'iOS 请使用「轻点背面 → 快捷指令」方案（见设置页说明）' };
  }
  if (!watcher) return { ok: false, reason: '当前安装包没有后台截屏监听模块' };
  try {
    if (on) {
      const granted = await ensureAndroidPermissions();
      if (!granted) return { ok: false, reason: '需要「通知」和「照片/视频」权限才能后台识别截屏' };
      await watcher.start();
    } else {
      await watcher.stop();
    }
    await AsyncStorage.setItem(STORAGE_KEY, on ? '1' : '0');
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: String(e) };
  }
}

export interface SeamlessImportResult { ok: boolean; reason?: string; tx?: Transaction; }

// 同一条截图 uri 只处理一次（事件 + pending 可能重复到达）
const processed = new Set<string>();

/**
 * 把一张「截图」做成账单：复制到私有目录（详情页展示原图）→ 本地 OCR → 解析
 * → 信息完整（商户 + 金额 + 匹配到银行卡）才自动入账；不完整则丢弃、不猜。
 */
export async function importScreenshotFromUri(uri: string, opts?: { prefix?: string }): Promise<SeamlessImportResult> {
  if (!uri) return { ok: false, reason: '空截图' };
  if (processed.has(uri)) return { ok: false, reason: '已处理过' };
  processed.add(uri);
  if (processed.size > 100) processed.clear();

  let imageUri: string | undefined;
  try {
    imageUri = await copyReceiptImageFromUri(uri, opts?.prefix || 'seamless');
    if (!imageUri) return { ok: false, reason: '无法读取截图' };
    const [accounts, curLedger, ledgers] = await Promise.all([
      getAccounts(), getCurrentLedgerId(), getLedgers(),
    ]);
    const ledgerId = curLedger || ledgers[0]?.id || 'ledger_default';
    // 无感记账不走网络：只做本地 OCR + 本地规则解析/分类（第 4 个参数传 undefined 跳过 AI 小模型复核），
    // 否则后台时网络请求可能挂起，账单要等回到前台才落账。
    const d = await recognizeReceiptLocal(imageUri, accounts, ledgerId, undefined);
    if (!d || !d.merchant || !d.amount || d.amount <= 0 || !d.accountId) {
      await deleteReceiptImage(imageUri);
      return { ok: false, reason: '识别信息不完整（缺商户/金额/匹配银行卡），未自动入账' };
    }
    const tx: Transaction = {
      id: uid(), type: 'expense', amount: d.amount, category: d.category || '其他', note: '',
      merchant: d.merchant, accountId: d.accountId, ledgerId, createdAt: Date.now(),
      source: 'screenshot', imageUri,
    };
    await addTransaction(tx);
    return { ok: true, tx };
  } catch (e) {
    if (imageUri) await deleteReceiptImage(imageUri);
    return { ok: false, reason: String(e) };
  }
}

async function showSuccessIsland(tx: Transaction): Promise<void> {
  try {
    const all = await getTransactions();
    const accounts = await getAccounts();
    const d = new Date();
    const sameDay = (ts: number) => {
      const t = new Date(ts);
      return t.getFullYear() === d.getFullYear() && t.getMonth() === d.getMonth() && t.getDate() === d.getDate();
    };
    const today = all.filter(t => sameDay(t.createdAt));
    const acc = accounts.find(a => a.id === tx.accountId);
    showIslandSuccess({
      amount: tx.amount,
      merchant: tx.merchant || tx.note || '',
      category: tx.category,
      accountLabel: acc ? accountLabel(acc) : '',
      count: today.length,
      totalExpense: Math.round(today.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0) * 100) / 100,
    });
  } catch { /* 提示失败不影响记账 */ }
}

/** Android：收到后台服务的截屏事件 */
async function handleCaptured(uri: string | undefined, allowWhileActive: boolean): Promise<void> {
  if (!uri) return;
  // 用户正在使用本 App（比如给本 App 截图）时不自动入账；pending 补处理除外
  if (!allowWhileActive && AppState.currentState === 'active') return;
  if (!(await isSeamlessEnabled())) return;
  const res = await importScreenshotFromUri(uri, { prefix: 'seamless' });
  if (!res.ok || !res.tx) {
    console.warn('[Seamless] skipped:', res.reason);
    return;
  }
  const tx = res.tx;
  // 只有「后台无感记账」才发系统通知；用户手动记账 / 应用内截图走别的反馈（见 feedbackPolicy）
  const fb = feedbackFor('seamless');
  if (fb.systemNotification) {
    try {
      const accounts = await getAccounts();
      const acc = accounts.find(a => a.id === tx.accountId);
      await watcher?.notifyRecorded(tx.amount, tx.merchant || '', acc ? accountLabel(acc) : '');
    } catch { /* 通知失败：账单已入账 */ }
  }
  // App 已回到前台（pending 补处理）才用应用内灵动岛提示；后台时不弹应用内卡
  if (allowWhileActive && fb.island) await showSuccessIsland(tx);
}

/** iOS：快捷指令 App Intent 打开 myfinanceledger://screenshot?path=<App Group 里的图片路径> */
async function handleScreenshotUrl(url: string | null | undefined): Promise<void> {
  if (!url || !url.startsWith(URL_SCHEME_PREFIX)) return;
  const q = url.split('?')[1] || '';
  const m = q.match(/(?:^|&)path=([^&]*)/);
  const path = m ? decodeURIComponent(m[1]) : '';
  if (!path) return;
  const res = await importScreenshotFromUri(path, { prefix: 'receipt' });
  if (!res.ok || !res.tx) return;
  const tx = res.tx;
  // iOS 无感记账：用 Live Activity（灵动岛 / 实时活动）作为「通知」，不再二次确认
  const fb = feedbackFor('seamless');
  if (fb.liveActivity && Platform.OS === 'ios') {
    try {
      await startLedgerActivity('我的记账');
      await updateLedgerActivity({
        phase: 'done', category: tx.category, amount: tx.amount,
        merchant: tx.merchant || '', detail: '已自动记账',
      });
    } catch { /* Live Activity 失败不影响已入账 */ }
  }
  // App 此时已被快捷指令唤到前台 → 应用内灵动岛成功卡
  if (fb.systemNotification) await showSuccessIsland(tx);
}

let started = false;

/**
 * 根部挂载一次：Android 注册截屏事件监听 + 启动时补处理 pending + 恢复监听服务；
 * iOS 监听 URL Scheme（含冷启动 getInitialURL）。
 */
export function startSeamlessBridge(): () => void {
  if (started) return () => { };
  started = true;
  const subs: { remove?: () => void }[] = [];

  if (Platform.OS === 'android' && watcher) {
    subs.push(DeviceEventEmitter.addListener(EVENT_NAME, (e: { uri?: string }) => {
      void handleCaptured(e?.uri, false);
    }));
    void (async () => {
      try {
        const pending: string = await watcher.getPending();
        if (pending) {
          await watcher.clearPending();
          await handleCaptured(pending, true);
        }
        if (await isSeamlessEnabled()) await watcher.start();
      } catch { /* 忽略启动异常 */ }
    })();
  } else if (Platform.OS === 'ios') {
    void Linking.getInitialURL().then(handleScreenshotUrl).catch(() => { });
    const sub = Linking.addEventListener('url', (e: { url: string }) => { void handleScreenshotUrl(e.url); });
    subs.push(sub);
  }

  return () => {
    started = false;
    subs.forEach(s => { try { s.remove?.(); } catch { /* ignore */ } });
  };
}
