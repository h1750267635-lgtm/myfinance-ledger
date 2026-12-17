// 非阻塞轻提示（Toast）：保存成功等正向反馈用它，自动消失、不打断连续操作。
// 用法：showToast('已记一笔 -12.50 元');  根部挂载一次 <ToastHost />。
import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { theme } from '../theme';

import { useThemedStyles } from '../appearance';
type Listener = (msg: string) => void;
let listener: Listener | null = null;

export function showToast(message: string): void {
  if (listener) listener(message);
  else console.warn('[AppToast] ToastHost 未挂载：', message);
}

export function ToastHost() {
  const styles = useThemedStyles(makeStyles);
  const [msg, setMsg] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    listener = (m: string) => {
      if (timer.current) clearTimeout(timer.current);
      setMsg(m);
      setVisible(true);
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 240, useNativeDriver: true }).start(() => setVisible(false));
      }, 2200);
    };
    return () => {
      listener = null;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [opacity]);

  if (!visible) return null;
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <Animated.View style={[styles.toast, { opacity }]}>
        <Text style={styles.text} numberOfLines={3}>{msg}</Text>
      </Animated.View>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 84, alignItems: 'center', paddingHorizontal: 24 },
  toast: {
    backgroundColor: theme.primary, borderRadius: 14, paddingVertical: 11, paddingHorizontal: 18,
    maxWidth: 560, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  text: { color: theme.onPrimary, fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
