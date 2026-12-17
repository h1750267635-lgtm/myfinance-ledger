// 键盘避让策略（纯函数，便于单元测试）
//
// 结论（实测 + RN 0.89 源码 + Intel 报告）：
// - iOS：系统不会替我们缩窗口，需要 KeyboardAvoidingView（弹层）与
//   ScrollView.automaticallyAdjustKeyboardInsets（滚动区）；后者不仅加 inset，
//   还会把聚焦的输入框滚进可视区（见 RCTScrollViewComponentView.mm）。
// - Android ≤14：Activity 的 windowSoftInputMode=adjustResize 会缩窗口，
//   Modal 弹窗（Dialog）也会跟着键盘缩（已在 LDPlayer / Android 14 实测：AI 指令弹层被顶到键盘上方）。
//   因此这一档不叠加 KeyboardAvoidingView，避免双重位移。
// - Android 15/16：targetSdk 36 会被系统强制 edge-to-edge，adjustResize 只分发 IME insets、不再缩窗口，
//   所以 API >= 35 需要 KeyboardAvoidingView(padding) 兜底（RN 0.86+ 宣称 KAV 支持 edge-to-edge）。
//   这一段是代码推断，未在 Android 15/16 真机验证。
export type KeyboardAvoidBehavior = 'padding' | 'height' | 'position' | undefined;

function isAndroidApiAtLeast(os: string, androidApi: number | undefined, min: number): boolean {
  return os === 'android' && typeof androidApi === 'number' && androidApi >= min;
}

/** 弹层（Modal）里 KeyboardAvoidingView 的 behavior。 */
export function modalKeyboardBehavior(os: string, androidApi?: number): KeyboardAvoidBehavior {
  if (os === 'ios') return 'padding';
  if (isAndroidApiAtLeast(os, androidApi, 35)) return 'padding';
  return undefined;
}

/**
 * 整页 ScrollView 外层 KAV 的 behavior：
 * - iOS：undefined（交给 ScrollView 的 automaticallyAdjustKeyboardInsets，避免双重避让）；
 * - Android ≤14：undefined（交给 adjustResize）；
 * - Android 15+：'padding' 兜底。
 */
export function screenKeyboardBehavior(os: string, androidApi?: number): KeyboardAvoidBehavior {
  return isAndroidApiAtLeast(os, androidApi, 35) ? 'padding' : undefined;
}
