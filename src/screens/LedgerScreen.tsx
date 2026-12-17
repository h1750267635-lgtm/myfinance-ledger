// 账本与资产管理：多账本 + 资产账户余额管理
import React, { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet,
  Modal, FlatList,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { theme } from '../theme';
import { AccountIcon } from '../components/AppIcon';
import { useThemedStyles } from '../appearance';
import { showDialog } from '../components/AppDialog';
import { ModalKeyboardAvoid, ScreenKeyboardAvoid } from '../components/KeyboardAvoid';
import { Account, Ledger } from '../types';
import {
  getAccounts, addAccount, deleteAccount, accountLabel,
  getLedgers, saveLedgers, getTransactions, uid,
} from '../storage';

export default function LedgerScreen() {
  const styles = useThemedStyles(makeStyles);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [txCount, setTxCount] = useState(0);
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [showAddLedger, setShowAddLedger] = useState(false);
  const [accName, setAccName] = useState('');
  const [accBalance, setAccBalance] = useState('');
  const [isBank, setIsBank] = useState(false);
  const [bankName, setBankName] = useState('');
  const [cardType, setCardType] = useState('储蓄卡');
  const [cardTail, setCardTail] = useState('');
  const [ledName, setLedName] = useState('');

  const refresh = useCallback(async () => {
    const [a, l, t] = await Promise.all([getAccounts(), getLedgers(), getTransactions()]);
    setAccounts(a); setLedgers(l); setTxCount(t.length);
  }, []);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const totalAssets = accounts.reduce((s, a) => s + a.balance, 0);

  async function createAccount() {
    const bal = parseFloat(accBalance) || 0;
    if (isBank) {
      if (!bankName.trim()) { showDialog('提示', '请输入银行名称'); return; }
      const tail = cardTail.replace(/\D/g, '').slice(-4);
      if (tail.length !== 4) { showDialog('提示', '请输入卡号后 4 位'); return; }
      const name = `${bankName.trim()}${cardType}尾号${tail}`;
      await addAccount({
        id: uid(), name, icon: '🏦', balance: Math.round(bal * 100) / 100,
        color: theme.primary, kind: 'bank', bankName: bankName.trim(), cardType, cardTail: tail,
      });
    } else {
      if (!accName.trim()) { showDialog('提示', '请输入账户名称'); return; }
      const icons = ['💵', '💳', '🏦', '💰', '🪙', '📱'];
      await addAccount({
        id: uid(), name: accName.trim(), icon: icons[accounts.length % icons.length],
        balance: Math.round(bal * 100) / 100, color: theme.primary, kind: 'cash',
      });
    }
    setAccName(''); setAccBalance(''); setBankName(''); setCardTail(''); setIsBank(false); setShowAddAccount(false);
    await refresh();
  }

  async function createLedger() {
    if (!ledName.trim()) { showDialog('提示', '请输入账本名称'); return; }
    const list = [...ledgers, {
      id: uid(), name: ledName.trim(), icon: '📒',
      color: ['#FF7043', '#42A5F5', '#7E57C2', '#26A69A'][ledgers.length % 4],
    }];
    await saveLedgers(list);
    setLedName(''); setShowAddLedger(false);
    await refresh();
  }

  function confirmDeleteAccount(acc: Account) {
    showDialog('删除账户', `确定删除「${acc.name}」？该操作不可恢复。`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: async () => { await deleteAccount(acc.id); await refresh(); } },
    ]);
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.assetCard}>
          <Text style={styles.assetLabel}>总资产</Text>
          <Text style={styles.assetAmount}>¥ {totalAssets.toFixed(2)}</Text>
          <Text style={styles.assetSub}>共 {accounts.length} 个账户 · {txCount} 笔记录</Text>
        </View>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>💳 我的账户</Text>
          <TouchableOpacity onPress={() => setShowAddAccount(true)}>
            <Ionicons name="add-circle" size={26} color={theme.primary} />
          </TouchableOpacity>
        </View>
        <FlatList
          data={accounts}
          keyExtractor={a => a.id}
          scrollEnabled={false}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.accRow} onLongPress={() => confirmDeleteAccount(item)}>
              <View style={styles.accIconBox}><AccountIcon account={item} size={22} /></View>
              <View style={styles.accInfo}>
                <Text style={styles.accName}>{accountLabel(item)}</Text>
                <Text style={styles.accBalanceLabel}>当前余额</Text>
              </View>
              <Text style={[styles.accBalance, { color: item.balance < 0 ? theme.expense : theme.income }]}>
                ¥{item.balance.toFixed(2)}
              </Text>
            </TouchableOpacity>
          )}
        />

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>📒 我的账本</Text>
          <TouchableOpacity onPress={() => setShowAddLedger(true)}>
            <Ionicons name="add-circle" size={26} color={theme.primary} />
          </TouchableOpacity>
        </View>
        {ledgers.map(l => (
          <View key={l.id} style={styles.ledgerRow}>
            <Text style={styles.ledgerIcon}>{l.icon}</Text>
            <Text style={styles.ledgerName}>{l.name}</Text>
            <Text style={styles.ledgerBadge}>账本</Text>
          </View>
        ))}
        <Text style={styles.tip}>💡 长按账户可删除 · 账本数量无限制</Text>
      </ScrollView>

      {/* 新增账户 */}
      <Modal visible={showAddAccount} transparent animationType="slide" onRequestClose={() => setShowAddAccount(false)}>
        <ModalKeyboardAvoid>
          <View style={styles.modalMask}>
            <View style={styles.modalBox}>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>新增资产账户</Text>
            <TouchableOpacity style={styles.bankToggle} onPress={() => setIsBank(!isBank)}>
              <Text style={styles.bankToggleText}>{isBank ? '🏦 银行卡 ✓' : '💵 普通账户（点此切换为银行卡）'}</Text>
            </TouchableOpacity>
            {isBank ? (
              <>
                <TextInput style={styles.input} value={bankName} onChangeText={setBankName} placeholderTextColor={theme.textSub} placeholder="银行名称，如 工商银行" />
                <TextInput style={styles.input} value={cardType} onChangeText={setCardType} placeholderTextColor={theme.textSub} placeholder="卡类型，如 储蓄卡 / 信用卡" />
                <TextInput style={styles.input} value={cardTail} onChangeText={setCardTail} placeholderTextColor={theme.textSub} placeholder="卡号后 4 位，如 7599" keyboardType="numeric" maxLength={4} />
              </>
            ) : (
              <TextInput style={styles.input} value={accName} onChangeText={setAccName} placeholderTextColor={theme.textSub} placeholder="账户名称，如 现金 / 支付宝" />
            )}
            <TextInput style={styles.input} value={accBalance} onChangeText={setAccBalance} placeholderTextColor={theme.textSub} placeholder="初始余额（默认 0）" keyboardType="decimal-pad" />
            {isBank ? <Text style={styles.bankPreview}>将显示为：{bankName || '银行'}{cardType}尾号{cardTail || '****'}</Text> : null}
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowAddAccount(false)}><Text style={styles.cancelText}>取消</Text></TouchableOpacity>
              <TouchableOpacity style={styles.okBtn} onPress={createAccount}><Text style={styles.okText}>保存</Text></TouchableOpacity>
            </View>
          </ScrollView>
            </View>
          </View>
        </ModalKeyboardAvoid>
      </Modal>

      {/* 新增账本 */}
      <Modal visible={showAddLedger} transparent animationType="slide" onRequestClose={() => setShowAddLedger(false)}>
        <ModalKeyboardAvoid>
          <View style={styles.modalMask}>
            <View style={styles.modalBox}>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>新增账本</Text>
            <TextInput style={styles.input} value={ledName} onChangeText={setLedName} placeholderTextColor={theme.textSub} placeholder="账本名称，如 旅行基金" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowAddLedger(false)}><Text style={styles.cancelText}>取消</Text></TouchableOpacity>
              <TouchableOpacity style={styles.okBtn} onPress={createLedger}><Text style={styles.okText}>保存</Text></TouchableOpacity>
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
  assetCard: { backgroundColor: theme.headerBg, borderWidth: 1, borderColor: theme.headerBorder, borderRadius: 16, padding: 20, alignItems: 'center', marginBottom: 20 },
  assetLabel: { color: theme.headerLabel, fontSize: 13 },
  assetAmount: { color: theme.headerAmount, fontSize: 32, fontWeight: '800', marginVertical: 4 },
  assetSub: { color: theme.headerSub, fontSize: 12 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: theme.text },
  accRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 12, padding: 14, marginBottom: 8 },
  accIconBox: { width: 38, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  accInfo: { flex: 1 },
  accName: { fontSize: 15, fontWeight: '600', color: theme.text },
  accBalanceLabel: { fontSize: 11, color: theme.textSub, marginTop: 2 },
  accBalance: { fontSize: 16, fontWeight: '700' },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 12, padding: 14, marginBottom: 8 },
  ledgerIcon: { fontSize: 24, marginRight: 12 },
  ledgerName: { flex: 1, fontSize: 15, fontWeight: '600', color: theme.text },
  ledgerBadge: { fontSize: 11, color: theme.textSub, backgroundColor: theme.bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  tip: { textAlign: 'center', color: theme.textSub, fontSize: 12, marginTop: 16 },
  modalMask: { flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' },
  modalBox: { backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' },
  modalContent: { padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.text, marginBottom: 14 },
  input: { borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: 12, marginBottom: 12, color: theme.text },
  bankToggle: { backgroundColor: theme.primaryLight, borderRadius: 10, padding: 12, marginBottom: 12 },
  bankToggleText: { color: theme.primary, fontWeight: '700', fontSize: 13 },
  bankPreview: { fontSize: 12, color: theme.textSub, marginBottom: 8 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cancelBtn: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: theme.surface2, alignItems: 'center' },
  cancelText: { color: theme.text },
  okBtn: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: theme.primary, alignItems: 'center' },
  okText: { color: theme.onPrimary, fontWeight: '700' },
});
