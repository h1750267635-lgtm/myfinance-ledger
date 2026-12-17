// 记账成功卡片：顶部分类与金额，下方商户名，再下方银行卡
import React from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity } from 'react-native';
import { SuccessCardData } from '../types';
import { theme } from '../theme';

import { useThemedStyles } from '../appearance';
export default function SuccessCard({ data, onClose }: { data: SuccessCardData | null; onClose: () => void }) {
  const styles = useThemedStyles(makeStyles);
  if (!data) return null;
  return (
    <Modal visible={!!data} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.mask}>
        <View style={styles.card}>
          <View style={styles.check}>✓</View>
          <Text style={styles.title}>记账成功</Text>
          <View style={styles.amountRow}>
            <Text style={styles.category}>{data.category}</Text>
            <Text style={styles.amount}>-{data.amount}</Text>
          </View>
          <Text style={styles.merchant}>{data.merchant}</Text>
          <Text style={styles.account}>{data.accountLabel}</Text>
          <Text style={styles.ledger}>账本：{data.ledgerName}</Text>
          <TouchableOpacity style={styles.btn} onPress={onClose}>
            <Text style={styles.btnText}>好的</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = () => StyleSheet.create({
  mask: { flex: 1, backgroundColor: '#0007', justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 360, backgroundColor: theme.card, borderRadius: 20, padding: 24, alignItems: 'center' },
  check: { width: 52, height: 52, borderRadius: 26, backgroundColor: theme.income, color: theme.bg, fontSize: 30, fontWeight: '700', textAlign: 'center', lineHeight: 52, marginBottom: 10 },
  title: { fontSize: 15, color: theme.textSub, marginBottom: 12 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginBottom: 10 },
  category: { fontSize: 18, fontWeight: '700', color: theme.text },
  amount: { fontSize: 30, fontWeight: '800', color: theme.expense },
  merchant: { fontSize: 15, color: theme.text, marginBottom: 6 },
  account: { fontSize: 13, color: theme.textSub, marginBottom: 4 },
  ledger: { fontSize: 11, color: theme.textSub, marginBottom: 18 },
  btn: { backgroundColor: theme.primary, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 40 },
  btnText: { color: theme.onPrimary, fontWeight: '700', fontSize: 15 },
});
