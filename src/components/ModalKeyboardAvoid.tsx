// 弹层键盘避让容器：放在 <Modal> 内最外层，把底部弹层 / 居中对话框顶到键盘上方。
// iOS 用 KeyboardAvoidingView(padding)；Android 不设 behavior，交给 Activity 的 adjustResize。
import React from 'react';
import { KeyboardAvoidingView, Platform, StyleProp, ViewStyle } from 'react-native';
import { modalKeyboardBehavior } from '../keyboardPolicy';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function ModalKeyboardAvoid({ children, style }: Props) {
  return (
    <KeyboardAvoidingView
      style={[{ flex: 1 }, style]}
      behavior={modalKeyboardBehavior(Platform.OS)}
    >
      {children}
    </KeyboardAvoidingView>
  );
}
