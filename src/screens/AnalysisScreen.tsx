// 智能预算 + AI 理财助手 + 多维可视化图表
import React, { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet,
  ActivityIndicator, Modal,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { PieChart, BarChart } from 'react-native-chart-kit';
import { Dimensions } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { theme, categoryColors } from '../theme';
import { useThemedStyles } from '../appearance';
import { showDialog } from '../components/AppDialog';
import { showToast } from '../components/AppToast';
import { ModalKeyboardAvoid, ScreenKeyboardAvoid } from '../components/KeyboardAvoid';
import { money, percent, parseAmount } from '../format';
import { Transaction, Budget } from '../types';
import {
  getTransactions, getSettings, getBudget, upsertBudget, deleteBudget, getCurrentLedgerId,
} from '../storage';
import { analyzeSpending, recommendBudget } from '../ai';

const screenW = Dimensions.get('window').width;

function monthKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** #RRGGBB / #RGB → rgba(r,g,b,a) */
function rgba(hex: string, alpha: number): string {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export default function AnalysisScreen() {
  const styles = useThemedStyles(makeStyles);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budget, setBudget] = useState<Budget | undefined>();
  const [advice, setAdvice] = useState('');
  const [loading, setLoading] = useState(false);
  const [showBudget, setShowBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');
  const [budgetError, setBudgetError] = useState('');
  // 选中的月份 YYYY-MM；'all' 表示全部时间
  const now = new Date();
  const currentMonth = monthKeyOf(now);
  const [selectedMonth, setSelectedMonth] = useState<string>('' + currentMonth);
  const monthKey = selectedMonth === 'all' ? '' : selectedMonth;

  const [selY, selM] = selectedMonth === 'all' ? [0, 0] : selectedMonth.split('-').map(Number);
  const monthLabel = selectedMonth === 'all' ? '全部时间' : `${selY}年${selM}月`;

  const refresh = useCallback(async () => {
    const [txs, cur] = await Promise.all([getTransactions(), getCurrentLedgerId()]);
    // 分析页跟随当前选中的账本
    setTransactions(cur ? txs.filter(t => t.ledgerId === cur) : txs);
    const b = monthKey ? await getBudget(monthKey) : undefined;
    setBudget(b);
    if (b) setBudgetInput(String(b.total));
  }, [monthKey]);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const filtered = selectedMonth === 'all'
    ? transactions
    : transactions.filter(t => {
      const d = new Date(t.createdAt);
      return d.getFullYear() === selY && d.getMonth() + 1 === selM;
    });

  // 「不计收支」的账单不进收支统计（首页本月结余同理）；「不计预算」的另从预算已用里剔除
  const expenses = filtered.filter(t => t.type === 'expense' && !t.excludeFromStats);
  const incomes = filtered.filter(t => t.type === 'income' && !t.excludeFromStats);
  const totalExpense = expenses.reduce((s, t) => s + t.amount, 0);
  const totalIncome = incomes.reduce((s, t) => s + t.amount, 0);
  const budgetSpent = expenses.filter(t => !t.excludeFromBudget).reduce((s, t) => s + t.amount, 0);

  // 分类汇总
  const byCategory: Record<string, number> = {};
  expenses.forEach(t => { byCategory[t.category] = (byCategory[t.category] || 0) + t.amount; });
  const pieData = Object.entries(byCategory)
    .sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([name, value], i) => ({
      name, value,
      color: categoryColors[i % categoryColors.length],
      legendFontColor: theme.textSub,
      legendFontSize: 12,
    }));

  // 近6个月趋势（相对当前月）
  const monthTrend = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const v = transactions.filter(t => {
      const td = new Date(t.createdAt);
      return t.type === 'expense' && !t.excludeFromStats && td.getMonth() === d.getMonth() && td.getFullYear() === d.getFullYear();
    }).reduce((s, t) => s + t.amount, 0);
    return Math.round(v * 100) / 100;
  });
  const monthLabels = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return `${d.getMonth() + 1}月`;
  });

  const budgetUsed = budget && budget.total > 0 ? Math.min((budgetSpent / budget.total) * 100, 100) : 0;
  const daysInMonth = selY ? new Date(selY, selM, 0).getDate() : 30;
  const daysLeft = selectedMonth === currentMonth ? daysInMonth - now.getDate() : daysInMonth;
  const dailyLeft = budget ? Math.max((budget.total - budgetSpent) / Math.max(daysLeft, 1), 0) : 0;

  function shiftMonth(delta: number) {
    const base = selectedMonth === 'all' ? now : new Date(selY, selM - 1, 1);
    const d = new Date(base.getFullYear(), base.getMonth() + delta, 1);
    setSelectedMonth(monthKeyOf(d));
  }

  async function saveBudget() {
    const total = parseAmount(budgetInput);
    if (total === null) { setBudgetError('请输入大于 0 的金额，最多两位小数'); return; }
    setBudgetError('');
    await upsertBudget({ month: monthKey, total, categoryBudgets: budget?.categoryBudgets || {} });
    setShowBudget(false); await refresh();
    showToast(`预算已保存 ¥${money(total)}`);
  }

  function confirmClearBudget() {
    if (!budget || !monthKey) return;
    showDialog('清除这个月的预算？', `将清除 ${selY}年${selM}月 的预算（¥${money(budget.total)}），记账数据不受影响。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '清除', style: 'destructive', onPress: async () => {
          await deleteBudget(monthKey);
          setShowBudget(false); setBudgetInput(''); await refresh();
          showToast('预算已清除');
        },
      },
    ]);
  }

  async function aiRecommend() {
    const settings = await getSettings();
    if (!settings.ai.enabled || !settings.ai.apiKey) {
      showDialog('未配置 AI', '请先在「设置」页启用 AI 并填写 API Key'); return;
    }
    setLoading(true);
    try {
      const rec = await recommendBudget(transactions, settings.ai);
      setBudgetInput(String(rec.total));
      showToast(`AI 建议预算 ¥${money(rec.total)}，已填入`);
    } catch (e) { showDialog('推荐失败', String(e)); }
    finally { setLoading(false); }
  }

  async function runAnalysis() {
    const settings = await getSettings();
    if (!settings.ai.enabled || !settings.ai.apiKey) {
      showDialog('未配置 AI', '请先在「设置」页启用 AI 并填写 API Key'); return;
    }
    setLoading(true); setAdvice('');
    try {
      const result = await analyzeSpending(transactions, budget, settings.ai);
      setAdvice(result);
    } catch (e) { showDialog('分析失败', String(e)); }
    finally { setLoading(false); }
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Text style={styles.title}>📊 财务分析</Text>
          <TouchableOpacity style={styles.rangeBtn} onPress={() => setSelectedMonth(selectedMonth === 'all' ? currentMonth : 'all')}>
            <Text style={styles.rangeText}>{selectedMonth === 'all' ? '回到按月 ▾' : '全部 ▾'}</Text>
          </TouchableOpacity>
        </View>

        {/* 月份切换 */}
        <View style={styles.monthRow}>
          <TouchableOpacity style={styles.monthArrow} onPress={() => shiftMonth(-1)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="chevron-back" size={20} color={theme.text} />
          </TouchableOpacity>
          <Text style={styles.monthLabel}>{monthLabel}</Text>
          <TouchableOpacity style={styles.monthArrow} onPress={() => shiftMonth(1)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="chevron-forward" size={20} color={theme.text} />
          </TouchableOpacity>
        </View>

        {/* 收支概览 */}
        <View style={styles.summaryRow}>
          <View style={[styles.summaryCard, { borderTopColor: theme.income }]}>
            <Text style={styles.summaryLabel}>总收入</Text>
            <Text style={[styles.summaryAmount, { color: theme.income }]}>¥{money(totalIncome)}</Text>
          </View>
          <View style={[styles.summaryCard, { borderTopColor: theme.expense }]}>
            <Text style={styles.summaryLabel}>总支出</Text>
            <Text style={[styles.summaryAmount, { color: theme.expense }]}>¥{money(totalExpense)}</Text>
          </View>
        </View>

        {/* 预算卡片 */}
        <View style={styles.card}>
          {selectedMonth === 'all' ? (
            <>
              <Text style={styles.cardTitle}>🎯 预算</Text>
              <Text style={styles.budgetHint}>预算按月份统计，切换到具体月份可查看或设置预算。</Text>
            </>
          ) : (
            <>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>🎯 {selY}年{selM}月预算</Text>
                <TouchableOpacity onPress={() => { setBudgetError(''); setShowBudget(true); }}>
                  <Text style={styles.editLink}>{budget ? '调整' : '设置'} ›</Text>
                </TouchableOpacity>
              </View>
              {budget ? (
                <>
                  <View style={styles.budgetNums}>
                    <Text style={styles.budgetUsed}>已用 ¥{money(budgetSpent)}</Text>
                    <Text style={styles.budgetTotal}>/ ¥{money(budget.total)}</Text>
                  </View>
                  <View style={styles.progressBg}>
                    <View style={[styles.progressFill, { width: `${budgetUsed}%`, backgroundColor: budgetUsed > 80 ? theme.expense : theme.primary }]} />
                  </View>
                  <Text style={styles.budgetHint}>
                    {budgetSpent > budget.total
                      ? `⚠️ 已超预算 ¥${money(budgetSpent - budget.total)}`
                      : `✅ 剩余 ¥${money(budget.total - budgetSpent)}，日均可用 ¥${money(dailyLeft)}`}
                  </Text>
                </>
              ) : (
                <TouchableOpacity style={styles.setBudgetBtn} onPress={() => { setBudgetError(''); setShowBudget(true); }}>
                  <Text style={styles.setBudgetText}>＋ 设置 {selM}月预算，AI 帮你规划每日支出</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>

        {/* 支出构成饼图 + 自定义图例（百分比精度：小于 1% 显示 <1%） */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🍰 支出构成</Text>
          {pieData.length > 0 ? (
            <>
              <PieChart
                data={pieData}
                width={screenW - 60}
                height={180}
                chartConfig={{ color: (opacity = 1) => `rgba(243,239,230,${opacity})` }}
                accessor="value"
                backgroundColor="transparent"
                paddingLeft="90"
                hasLegend={false}
              />
              <View style={styles.legendWrap}>
                {pieData.map((p, i) => (
                  <View key={i} style={styles.legendRow}>
                    <View style={[styles.legendDot, { backgroundColor: p.color }]} />
                    <Text style={styles.legendName}>{p.name}</Text>
                    <Text style={styles.legendValue}>¥{money(p.value)}</Text>
                    <Text style={styles.legendPct}>{percent(p.value, totalExpense)}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : <Text style={styles.empty}>暂无支出数据</Text>}
        </View>

        {/* 近6月趋势 */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>📈 近 6 个月支出趋势</Text>
          <BarChart
            data={{ labels: monthLabels, datasets: [{ data: monthTrend }] }}
            width={screenW - 60}
            height={180}
            yAxisLabel="¥"
            yAxisSuffix=""
            chartConfig={{
              backgroundColor: theme.card,
              // chart-kit 的柱色/背景渐变不会自动跟随主题：柱色用主题 primary，背景渐变两端都设成卡片色
              backgroundGradientFrom: theme.card,
              backgroundGradientTo: theme.card,
              backgroundGradientFromOpacity: 1,
              backgroundGradientToOpacity: 1,
              color: (opacity = 1) => rgba(theme.primary, opacity),
              labelColor: () => theme.textSub,
              propsForDots: { r: '4' },
            }}
            style={{ borderRadius: 8 }}
          />
        </View>

        {/* AI 理财助手 */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>🤖 AI 理财助手</Text>
          </View>
          <Text style={styles.aiDesc}>智能分析消费模式，给出专属省钱建议</Text>
          <TouchableOpacity style={styles.aiBtn} onPress={runAnalysis} disabled={loading}>
            {loading ? <ActivityIndicator color={theme.onPrimary} /> : <Text style={styles.aiBtnText}>✨ 生成消费分析</Text>}
          </TouchableOpacity>
          {advice ? <View style={styles.adviceBox}><Text style={styles.adviceText}>{advice}</Text></View> : null}
        </View>
      </ScrollView>

      {/* 预算设置弹窗 */}
      <Modal visible={showBudget} transparent animationType="slide" onRequestClose={() => setShowBudget(false)}>
        <ModalKeyboardAvoid>
          <View style={styles.modalMask}>
            <View style={styles.modalBox}>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>{selY}年{selM}月 预算</Text>
            <TextInput
              style={[styles.input, !!budgetError && styles.inputError]}
              value={budgetInput}
              onChangeText={t => { setBudgetError(''); setBudgetInput(t); }}
              placeholderTextColor={theme.textSub}
              placeholder="输入预算金额，最多两位小数"
              keyboardType="decimal-pad"
            />
            {!!budgetError && <Text style={styles.errText}>{budgetError}</Text>}
            <TouchableOpacity style={styles.recommendBtn} onPress={aiRecommend} disabled={loading}>
              <Ionicons name="sparkles" size={16} color={theme.primary} />
              <Text style={styles.recommendText}>让 AI 根据历史消费推荐预算</Text>
            </TouchableOpacity>
            {budget ? (
              <TouchableOpacity onPress={confirmClearBudget} style={styles.clearBtn}>
                <Text style={styles.clearText}>清除这个月的预算</Text>
              </TouchableOpacity>
            ) : null}
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowBudget(false)}><Text style={styles.cancelText}>取消</Text></TouchableOpacity>
              <TouchableOpacity style={styles.okBtn} onPress={saveBudget}><Text style={styles.okText}>保存</Text></TouchableOpacity>
            </View>
          </ScrollView>
            </View>
          </View>
        </ModalKeyboardAvoid>
      </Modal>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  title: { fontSize: 22, fontWeight: '800', color: theme.text },
  rangeBtn: { backgroundColor: theme.card, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  rangeText: { color: theme.textSub, fontSize: 13 },
  monthRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.card, borderRadius: 14, paddingVertical: 8, marginBottom: 12,
  },
  monthArrow: { paddingHorizontal: 18, paddingVertical: 4 },
  monthLabel: { color: theme.text, fontSize: 15, fontWeight: '700', minWidth: 110, textAlign: 'center' },
  summaryRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  summaryCard: { flex: 1, backgroundColor: theme.card, borderRadius: 12, padding: 14, borderTopWidth: 3 },
  summaryLabel: { color: theme.textSub, fontSize: 12 },
  summaryAmount: { fontSize: 20, fontWeight: '800', marginTop: 4 },
  card: { backgroundColor: theme.card, borderRadius: 14, padding: 16, marginBottom: 14 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: theme.text, marginBottom: 10 },
  editLink: { color: theme.primary, fontSize: 13 },
  budgetNums: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 8 },
  budgetUsed: { fontSize: 20, fontWeight: '800', color: theme.text },
  budgetTotal: { fontSize: 13, color: theme.textSub },
  progressBg: { height: 10, backgroundColor: theme.surface2, borderRadius: 5, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 5 },
  budgetHint: { fontSize: 12, color: theme.textSub, marginTop: 8 },
  setBudgetBtn: { backgroundColor: theme.bg, borderRadius: 10, padding: 14, alignItems: 'center' },
  setBudgetText: { color: theme.primary, fontSize: 13 },
  legendWrap: { marginTop: 4 },
  legendRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
  legendDot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  legendName: { flex: 1, color: theme.text, fontSize: 13 },
  legendValue: { color: theme.textSub, fontSize: 12, minWidth: 80, textAlign: 'right' },
  legendPct: { color: theme.textSub, fontSize: 12, minWidth: 56, textAlign: 'right' },
  aiDesc: { color: theme.textSub, fontSize: 12, marginBottom: 12 },
  aiBtn: { backgroundColor: theme.primary, borderRadius: 12, padding: 14, alignItems: 'center' },
  aiBtnText: { color: theme.onPrimary, fontWeight: '700', fontSize: 14 },
  adviceBox: { backgroundColor: theme.bg, borderRadius: 10, padding: 14, marginTop: 12 },
  adviceText: { color: theme.text, fontSize: 13, lineHeight: 22 },
  empty: { textAlign: 'center', color: theme.textSub, padding: 20, fontSize: 13 },
  modalMask: { flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' },
  modalBox: { backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' },
  modalContent: { padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.text, marginBottom: 14 },
  input: { borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: 12, marginBottom: 12, color: theme.text },
  inputError: { borderColor: theme.expense },
  errText: { color: theme.expense, fontSize: 12, marginTop: -6, marginBottom: 10 },
  recommendBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 12, marginBottom: 12 },
  recommendText: { color: theme.primary, fontSize: 13 },
  clearBtn: { alignItems: 'center', paddingVertical: 10, marginBottom: 6 },
  clearText: { color: theme.expense, fontSize: 13 },
  modalActions: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: theme.surface2, alignItems: 'center' },
  cancelText: { color: theme.text },
  okBtn: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: theme.primary, alignItems: 'center' },
  okText: { color: theme.onPrimary, fontWeight: '700' },
});
