// 键盘避让策略（纯函数，便于单元测试）
//
// 结论（实测 + RN 0.89 源码）：
// - iOS：系统不会替我们缩窗口，需要 KeyboardAvoidingView（弹层）与
//   ScrollView.automaticallyAdjustKeyboardInsets（滚动区）；后者不仅加 inset，
//   还会把聚焦的输入框滚进可视区。
// - Android：Activity 的 windowSoftInputMode=adjustResize 已经会缩窗口，
//   Modal 弹窗（Dialog）也会跟着键盘缩（已在 LDPlayer / Android 14 实测：AI 指令弹层会被顶到键盘上方）。
//   所以 Android 不再叠加 KeyboardAvoidingView，避免双重位移。
export type KeyboardAvoidBehavior = 'padding' | 'height' | 'position' | undefined;

/** 弹层（Modal）里 KeyboardAvoidingView 的 behavior：iOS 用 padding，其余平台交给系统 adjustResize。 */
export function modalKeyboardBehavior(os: string): KeyboardAvoidBehavior {
  return os === 'ios' ? 'padding' : undefined;
}
