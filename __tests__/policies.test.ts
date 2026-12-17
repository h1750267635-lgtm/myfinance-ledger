// 本轮「点阵图标 / 截图免确认 / 通知策略 / 机型引导」的纯逻辑单测
import { feedbackFor } from '../src/feedbackPolicy';
import { canAutoBookScreenshot, buildScreenshotTransaction } from '../src/screenshotFlow';
import { buildSeamlessGuide, androidVersionName } from '../src/seamlessGuideText';
import { DOT_MASKS, categoryDotMask, accountDotMask, DOT_FALLBACK } from '../src/components/dotMasks';
import { modalKeyboardBehavior, screenKeyboardBehavior } from '../src/keyboardPolicy';
import type { ReceiptDraft } from '../src/types';

const draft = (over: Partial<ReceiptDraft> = {}): ReceiptDraft => ({
  merchant: '荣星家悦超市', amount: 19.8, accountId: 'acc_bank', category: '购物',
  ledgerId: 'ledger_default', rawText: '', ...over,
});

describe('反馈策略：通知只在无感记账时出现', () => {
  it('手动记账：只 Toast，不弹通知 / 灵动岛 / Live Activity', () => {
    expect(feedbackFor('manual')).toEqual({ systemNotification: false, liveActivity: false, island: false, toast: true });
  });
  it('应用内截图记账（免确认）：只用应用内灵动岛成功卡，不发系统通知', () => {
    expect(feedbackFor('inapp-screenshot')).toEqual({ systemNotification: false, liveActivity: false, island: true, toast: false });
  });
  it('后台无感记账：系统通知 + Live Activity，不弹应用内灵动岛 / Toast', () => {
    expect(feedbackFor('seamless')).toEqual({ systemNotification: true, liveActivity: true, island: false, toast: false });
  });
});

describe('截图识别免二次确认：canAutoBookScreenshot / buildScreenshotTransaction', () => {
  it('商户 + 金额 > 0 + 已匹配银行卡 → 可自动落账', () => {
    expect(canAutoBookScreenshot(draft())).toBe(true);
  });
  it('缺任一关键字段 → 不可自动落账（回到补录面板）', () => {
    expect(canAutoBookScreenshot(null)).toBe(false);
    expect(canAutoBookScreenshot(undefined)).toBe(false);
    expect(canAutoBookScreenshot(draft({ merchant: '' }))).toBe(false);
    expect(canAutoBookScreenshot(draft({ merchant: '   ' }))).toBe(false);
    expect(canAutoBookScreenshot(draft({ amount: 0 }))).toBe(false);
    expect(canAutoBookScreenshot(draft({ amount: undefined }))).toBe(false);
    expect(canAutoBookScreenshot(draft({ accountId: undefined }))).toBe(false);
  });
  it('生成的账单：支出、金额两位小数、交易方=商户、备注空、source=screenshot、带原图路径', () => {
    const tx = buildScreenshotTransaction(draft({ amount: 9.9 }), {
      id: 'tx1', accountId: 'acc_icbc_7599', ledgerId: 'ledger_default', category: '购物',
      imageUri: 'file:///data/receipts/a.jpg', createdAt: 1700000000000,
    });
    expect(tx).toMatchObject({
      id: 'tx1', type: 'expense', amount: 9.9, category: '购物', note: '', merchant: '荣星家悦超市',
      accountId: 'acc_icbc_7599', ledgerId: 'ledger_default', createdAt: 1700000000000,
      source: 'screenshot', imageUri: 'file:///data/receipts/a.jpg',
    });
    expect(buildScreenshotTransaction(draft(), { id: 't', accountId: 'a', ledgerId: 'l', category: '其他' }).imageUri).toBeUndefined();
  });
});

describe('无感记账引导：自动识别平台/版本/机型', () => {
  it('Android 14：显示 Android 引导 + 通知/照片权限提示 + 机型', () => {
    const g = buildSeamlessGuide({ os: 'android', version: 34, manufacturer: 'Xiaomi', model: '23127PN0CC' });
    expect(g.platform).toBe('android');
    expect(g.supported).toBe(true);
    expect(g.detectedLabel).toContain('Android 14');
    expect(g.detectedLabel).toContain('Xiaomi');
    expect(g.steps).toHaveLength(3);
    expect(g.permissionNote).toContain('通知');
    expect(g.permissionNote).toContain('照片和视频');
    expect(g.steps[2].detail).toContain('支付');
    expect(g.notes.some(n => n.includes('不会入账'))).toBe(true);
  });
  it('Android 10（API 29）：权限文案换成「存储」，版本名 Android 10', () => {
    const g = buildSeamlessGuide({ os: 'android', version: 29 });
    expect(g.detectedLabel).toBe('Android 10');
    expect(g.permissionNote).toContain('存储');
    expect(g.permissionNote).not.toContain('照片和视频');
  });
  it('iOS 17：显示快捷指令 + 轻点背面引导，不显示 Android 权限提示与开关文案', () => {
    const g = buildSeamlessGuide({ os: 'ios', version: 17, model: 'iPhone' });
    expect(g.platform).toBe('ios');
    expect(g.supported).toBe(true);
    expect(g.detectedLabel).toBe('iOS 17 · iPhone');
    expect(g.permissionNote).toBeUndefined();
    expect(g.steps.map(s => s.title + s.detail).join('')).toContain('快捷指令');
    expect(g.steps.map(s => s.title + s.detail).join('')).toContain('轻点背面');
    expect(g.steps).toHaveLength(3);
  });
  it('iOS 15 以下：不支持 App Intent，给出升级提示', () => {
    const g = buildSeamlessGuide({ os: 'ios', version: 15 });
    expect(g.supported).toBe(false);
    expect(g.steps).toHaveLength(0);
    expect(g.unsupportedText).toContain('iOS 16');
  });
  it('其它平台：不支持', () => {
    const g = buildSeamlessGuide({ os: 'web', version: 0 });
    expect(g.platform).toBe('other');
    expect(g.supported).toBe(false);
  });
  it('androidVersionName', () => {
    expect(androidVersionName(33)).toBe('13');
    expect(androidVersionName(36)).toBe('16');
    expect(androidVersionName(99)).toBe('API 99');
  });
});

describe('点阵图标数据：7×7 字符画完整合法', () => {
  it('每个图案都是 7 行 × 7 列，且只有 . 和 #', () => {
    for (const [name, mask] of Object.entries(DOT_MASKS)) {
      expect(mask).toHaveLength(7);
      for (const row of mask) {
        expect(row).toHaveLength(7);
        expect(row).toMatch(/^[.#]{7}$/);
        expect(name.length).toBeGreaterThan(0);
      }
      // 至少有一个点，且不是全满（避免空图案/实心块）
      const dots = mask.join('').split('').filter(c => c === '#').length;
      expect(dots).toBeGreaterThan(0);
      expect(dots).toBeLessThan(49);
    }
  });
  it('分类/账户映射：未知分类回退「其他」；银行卡/现金/钱包分别取对应图案', () => {
    expect(categoryDotMask('不存在的分类')).toBe(DOT_FALLBACK);
    expect(categoryDotMask('餐饮')).toBe(DOT_MASKS['餐饮']);
    expect(accountDotMask('bank', '工商银行储蓄卡尾号7599')).toBe(accountDotMask(undefined, '某银行'));
    expect(accountDotMask('bank', 'X')).not.toBe(accountDotMask('wallet', '支付宝'));
    expect(accountDotMask('cash', '现金')).not.toBe(accountDotMask('wallet', '微信'));
  });
});

describe('键盘避让策略：按平台 / Android API 档位选择避让方式', () => {
  it('iOS：弹层用 padding；整页 ScrollView 不叠加（交给 automaticallyAdjustKeyboardInsets）', () => {
    expect(modalKeyboardBehavior('ios')).toBe('padding');
    expect(screenKeyboardBehavior('ios')).toBeUndefined();
  });
  it('Android ≤14：都不叠加 KeyboardAvoidingView（交给 adjustResize，避免双重位移）', () => {
    expect(modalKeyboardBehavior('android')).toBeUndefined();
    expect(modalKeyboardBehavior('android', 34)).toBeUndefined();
    expect(screenKeyboardBehavior('android', 34)).toBeUndefined();
  });
  it('Android 15+（API 35+，edge-to-edge 让 adjustResize 失效）：弹层与整页都用 padding 兜底', () => {
    expect(modalKeyboardBehavior('android', 35)).toBe('padding');
    expect(screenKeyboardBehavior('android', 35)).toBe('padding');
    expect(modalKeyboardBehavior('android', 36)).toBe('padding');
    expect(screenKeyboardBehavior('android', 36)).toBe('padding');
  });
  it('web 不处理', () => {
    expect(modalKeyboardBehavior('web')).toBeUndefined();
    expect(screenKeyboardBehavior('web')).toBeUndefined();
  });
});
