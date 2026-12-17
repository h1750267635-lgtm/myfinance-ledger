// 统一的主题弹窗（黑金风格），替代 Android 默认白色 Alert 对话框。
// 用法：showDialog('标题', '说明文字', [{ text:'取消', style:'cancel' }, { text:'确认删除', style:'destructive', onPress }])
//      showDialog('标题', '说明文字')  // 自动带一个「知道了」按钮
// 需要在 App 根部挂载一次 <DialogHost />。
import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { theme } from '../theme';

import { useThemedStyles } from '../appearance';
export interface DialogButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

export interface DialogOptions {
  title: string;
  message?: string;
  buttons?: DialogButton[];
}

type Listener = (opts: DialogOptions) => void;
let listener: Listener | null = null;

/** 打开一个主题弹窗；参数与 Alert.alert 一致（title, message?, buttons?） */
export function showDialog(title: string, message?: string, buttons?: DialogButton[]): void {
  if (listener) listener({ title, message, buttons });
  else console.warn('[AppDialog] DialogHost 未挂载，弹窗被忽略：', title);
}

/** 弹窗宿主：挂在 App 根部（只在最外层挂一次） */
export function DialogHost() {
  const styles = useThemedStyles(makeStyles);
  const [opts, setOpts] = useState<DialogOptions | null>(null);

  useEffect(() => {
    listener = (o) => setOpts(o);
    return () => { listener = null; };
  }, []);

  const buttons = opts?.buttons && opts.buttons.length ? opts.buttons : [{ text: '知道了', style: 'default' as const }];

  function press(b: DialogButton) {
    setOpts(null);
    // 等弹窗关闭后再执行回调，避免与 Modal 的关闭冲突
    if (b.onPress) setTimeout(() => { try { b.onPress!(); } catch (e) { /* 回调异常不应卡住弹窗 */ } }, 0);
  }

  return (
    <Modal visible={!!opts} transparent animationType="fade" onRequestClose={() => setOpts(null)} statusBarTranslucent>
      <View style={styles.mask}>
        <View style={styles.card}>
          <Text style={styles.title}>{opts?.title || ''}</Text>
          {opts?.message ? (
            <ScrollView style={styles.msgWrap} showsVerticalScrollIndicator={false}>
              <Text style={styles.message}>{opts.message}</Text>
            </ScrollView>
          ) : null}
          <View style={styles.actions}>
            {buttons.map((b, i) => {
              const st = b.style || 'default';
              return (
                <TouchableOpacity
                  key={i}
                  activeOpacity={0.75}
                  style={[
                    styles.btn,
                    st === 'default' && styles.btnPrimary,
                    st === 'cancel' && styles.btnCancel,
                    st === 'destructive' && styles.btnDestructive,
                  ]}
                  onPress={() => press(b)}
                >
                  <Text style={[
                    styles.btnText,
                    st === 'default' && styles.btnTextPrimary,
                    st === 'cancel' && styles.btnTextCancel,
                    st === 'destructive' && styles.btnTextDestructive,
                  ]}>{b.text}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = () => StyleSheet.create({
  mask: { flex: 1, backgroundColor: '#000A', justifyContent: 'center', alignItems: 'center', padding: 28 },
  card: {
    width: '100%', maxWidth: 380, backgroundColor: theme.card, borderRadius: 20,
    paddingHorizontal: 22, paddingTop: 22, paddingBottom: 18,
    borderWidth: 1, borderColor: theme.headerBorder,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 12,
  },
  title: { color: theme.headerAmount, fontSize: 18, fontWeight: '800', marginBottom: 10, textAlign: 'center' },
  msgWrap: { maxHeight: 320, marginBottom: 18 },
  message: { color: theme.text, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  btn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1 },
  btnPrimary: { backgroundColor: theme.primary, borderColor: theme.primary },
  btnCancel: { backgroundColor: theme.surface2, borderColor: theme.border },
  btnDestructive: { backgroundColor: theme.expense, borderColor: theme.expense },
  btnText: { fontSize: 15, fontWeight: '700' },
  btnTextPrimary: { color: theme.onPrimary },
  btnTextCancel: { color: theme.text },
  btnTextDestructive: { color: '#FFFFFF' },
});
