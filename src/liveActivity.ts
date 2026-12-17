// 灵动岛「实时活动」的 JS 侧封装（iOS 16.1+ 原生模块：LedgerLiveActivity）。
// Android / 旧版 iOS 上安全降级为 no-op。
// 原生侧实现见 ios/MyFinanceLedger/LiveActivity/（需在 Xcode 中加进 target）。

import { NativeModules, Platform } from 'react-native';

const native = Platform.OS === 'ios' ? (NativeModules as any).LedgerLiveActivity : null;

export interface LedgerActivityState {
  /** 识别中 / 已记账 / 失败 等阶段标识 */
  phase: 'doing' | 'done' | 'failed';
  category: string;
  amount: number;
  merchant: string;
  detail: string;
}

export const liveActivitySupported = () => !!native;

/** 系统设置里是否允许本 App 使用实时活动 */
export async function areLiveActivitiesEnabled(): Promise<boolean> {
  if (!native) return false;
  try { return await native.areActivitiesEnabled(); } catch { return false; }
}

/** 开始一个「记账中」的实时活动；返回 activity id（不支持则返回 ''） */
export async function startLedgerActivity(ledgerName: string): Promise<string> {
  if (!native) return '';
  try { return await native.start({ ledgerName }); } catch { return ''; }
}

export async function updateLedgerActivity(state: Partial<LedgerActivityState>): Promise<void> {
  if (!native) return;
  try {
    await native.update({
      phase: state.phase ?? 'doing',
      category: state.category ?? '',
      amount: state.amount ?? 0,
      merchant: state.merchant ?? '',
      detail: state.detail ?? '',
    });
  } catch { /* 忽略，后台更新失败不应影响记账主流程 */ }
}

/** 结束实时活动（系统会立即从灵动岛移除，锁屏最多再保留几小时） */
export async function endLedgerActivity(): Promise<void> {
  if (!native) return;
  try { await native.end({}); } catch { /* noop */ }
}
