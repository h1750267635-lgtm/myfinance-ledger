// 「灵动岛」状态复现（Android 应用内悬浮层）
// 参考截图：
//  1) 分析中：黑色圆角岛 + 深灰内衬 + 描边「分析中...」胶囊 + 说明文字
//  2) 记账成功：黑色岛头（✓ 记账成功 / 金额）+ 详情卡（商户 / 支付卡片 / 品类 / 时间 / 今日汇总 / 去查看·知道了）
// 用模块级派发（showIslandAnalyzing / showIslandSuccess / hideIsland），根部挂载一次 <IslandHost />。
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { theme } from '../theme';
import { money } from '../format';
import { useThemedStyles } from '../appearance';

const { width: SW } = Dimensions.get('window');

export interface IslandSuccessPayload {
  amount: number;
  merchant?: string;
  category?: string;
  accountLabel?: string;
  /** 今天已记几笔 / 今天共支出（成功卡底部汇总） */
  count?: number;
  totalExpense?: number;
  /** 点「去查看」的回调（一般是打开这笔账单详情） */
  onView?: () => void;
}

type IslandState =
  | { mode: 'analyzing'; subtitle?: string }
  | ({ mode: 'success' } & IslandSuccessPayload)
  | null;

let externalSet: ((s: IslandState) => void) | null = null;
let dismissTimer: ReturnType<typeof setTimeout> | null = null;

function clearDismissTimer() {
  if (dismissTimer) { clearTimeout(dismissTimer); dismissTimer = null; }
}

/** 显示「分析中...」灵动岛（截图识别 OCR 进行中） */
export function showIslandAnalyzing(subtitle?: string): void {
  clearDismissTimer();
  externalSet?.({ mode: 'analyzing', subtitle });
}

/** 显示「记账成功」灵动岛；9 秒后自动收起（点「知道了」也会收起） */
export function showIslandSuccess(p: IslandSuccessPayload): void {
  clearDismissTimer();
  externalSet?.({ mode: 'success', ...p });
  dismissTimer = setTimeout(() => { externalSet?.(null); dismissTimer = null; }, 9000);
}

export function hideIsland(): void {
  clearDismissTimer();
  externalSet?.(null);
}

export function IslandHost() {
  const [state, setState] = useState<IslandState>(null);
  const styles = useThemedStyles(makeStyles);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    externalSet = setState;
    return () => { externalSet = null; clearDismissTimer(); };
  }, []);

  useEffect(() => {
    if (state?.mode === 'analyzing') {
      const loop = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 650, useNativeDriver: true }),
      ]));
      loop.start();
      return () => loop.stop();
    }
    pulse.setValue(0);
    return undefined;
  }, [state, pulse]);

  if (!state) return null;

  const dismiss = () => { clearDismissTimer(); setState(null); };

  if (state.mode === 'analyzing') {
    const dotOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });
    return (
      <View pointerEvents="none" style={styles.host}>
        <View style={styles.island}>
          <View style={styles.analyzeInner}>
            <View style={styles.analyzePill}>
              <Animated.View style={[styles.dot, { opacity: dotOpacity }]} />
              <Text style={styles.analyzePillText}>分析中...</Text>
            </View>
            <Text style={styles.analyzeSub}>{state.subtitle || '呼呼，正在努力分析账单…'}</Text>
          </View>
        </View>
      </View>
    );
  }

  const now = new Date();
  const timeStr = now.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <View pointerEvents="box-none" style={styles.host}>
      <View style={styles.successWrap}>
        {/* 岛头：成功提示 + 金额 */}
        <View style={styles.pill}>
          <View style={styles.pillLeft}>
            <Ionicons name="checkmark-circle" size={18} color="#34D07F" />
            <Text style={styles.pillText}>记账成功</Text>
          </View>
          <Text style={styles.pillAmount}>-¥{money(state.amount)}</Text>
        </View>

        {/* 展开卡：商户 / 支付卡片 / 品类 / 时间 / 今日汇总 / 操作 */}
        <View style={styles.card}>
          <Text style={styles.merchant} numberOfLines={1}>{state.merchant || state.category || '未填写商户'}</Text>
          <View style={styles.chips}>
            {state.accountLabel ? (
              <View style={styles.chip}>
                <Ionicons name="card-outline" size={12} color={theme.textSub} />
                <Text style={styles.chipText} numberOfLines={1}>{state.accountLabel}</Text>
              </View>
            ) : null}
            {state.category ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>{state.category}</Text>
              </View>
            ) : null}
            <Text style={styles.time}>{timeStr}</Text>
          </View>
          <Text style={styles.summary}>
            {typeof state.count === 'number' ? `今天已记 ${state.count} 笔` : '已记入账本'}
            {typeof state.totalExpense === 'number' ? ` · 今天共支出 ¥${money(state.totalExpense)}` : ''}
          </Text>
          <View style={styles.actions}>
            <TouchableOpacity style={[styles.action, styles.actionView]} activeOpacity={0.8}
              onPress={() => { const cb = state.onView; dismiss(); if (cb) setTimeout(cb, 80); }}>
              <Text style={styles.actionViewText}>去查看</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.action, styles.actionOk]} activeOpacity={0.85} onPress={dismiss}>
              <Text style={styles.actionOkText}>知道了</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  host: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', paddingTop: 6, zIndex: 999, elevation: 40 },
  // 分析中（截图 1）
  island: {
    width: '94%', backgroundColor: '#000000', borderRadius: 36, padding: 16,
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 24,
  },
  analyzeInner: { backgroundColor: '#1C1C1E', borderRadius: 24, paddingVertical: 22, paddingHorizontal: 20 },
  analyzePill: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start',
    borderWidth: 1, borderColor: '#7FA7E8', borderRadius: 22, paddingHorizontal: 18, paddingVertical: 8, marginBottom: 16,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#7FD1FF', marginRight: 8 },
  analyzePillText: { color: '#DCE8FF', fontSize: 17, fontWeight: '600' },
  analyzeSub: { color: '#B9BDC6', fontSize: 15 },
  // 记账成功（截图 2）
  successWrap: { width: '92%' },
  pill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#000000', borderRadius: 26, paddingVertical: 14, paddingHorizontal: 20,
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 20,
  },
  pillLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pillText: { color: '#F5F5F5', fontSize: 15, fontWeight: '700' },
  pillAmount: { color: '#F7E7B0', fontSize: 17, fontWeight: '800' },
  card: {
    marginTop: 10, backgroundColor: theme.card, borderRadius: 22, padding: 18,
    borderWidth: 1, borderColor: theme.border,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 14,
  },
  merchant: { color: theme.text, fontSize: 20, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.surface2,
    borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, maxWidth: '78%',
  },
  chipText: { color: theme.textSub, fontSize: 11 },
  time: { color: theme.textSub, fontSize: 11, marginLeft: 'auto' },
  summary: { color: theme.textSub, fontSize: 12, marginTop: 12 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  action: { flex: 1, paddingVertical: 12, borderRadius: 16, alignItems: 'center' },
  actionView: { backgroundColor: theme.surface2 },
  actionViewText: { color: theme.text, fontSize: 14, fontWeight: '700' },
  actionOk: { backgroundColor: theme.primary },
  actionOkText: { color: theme.onPrimary, fontSize: 14, fontWeight: '800' },
});
