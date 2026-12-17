// 键盘避让容器。
// - ModalKeyboardAvoid：放在 <Modal> 内最外层，把底部弹层 / 居中对话框顶到键盘上方；
// - ScreenKeyboardAvoid：包在整页 ScrollView 外层的兜底（仅 Android 15+ 生效：targetSdk 36 的
//   edge-to-edge 让 adjustResize 不再缩窗口；iOS 由 ScrollView.automaticallyAdjustKeyboardInsets 负责，
//   Android ≤14 由系统 adjustResize 负责，这两档这里什么都不渲染）。
import React from 'react';
import { KeyboardAvoidingView, Platform, StyleProp, ViewStyle } from 'react-native';
import { modalKeyboardBehavior, screenKeyboardBehavior } from '../keyboardPolicy';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function ModalKeyboardAvoid({ children, style }: Props) {
  return (
    <KeyboardAvoidingView
      style={[{ flex: 1 }, style]}
      behavior={modalKeyboardBehavior(Platform.OS, Number(Platform.Version))}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

export function ScreenKeyboardAvoid({ children }: { children: React.ReactNode }) {
  const behavior = screenKeyboardBehavior(Platform.OS, Number(Platform.Version));
  if (!behavior) return <>{children}</>;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={behavior}>
      {children}
    </KeyboardAvoidingView>
  );
}
