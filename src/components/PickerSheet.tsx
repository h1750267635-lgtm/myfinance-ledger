// 通用底部选择弹窗：用于账本 / 银行卡的真实切换
// 账本/账户下拉交互：当前项带 ✓，每项可带「…」更多操作，底部有「＋ 添加」入口
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, FlatList } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { theme } from '../theme';
import { useThemedStyles } from '../appearance';
import { showDialog } from './AppDialog';

export interface PickerOption {
  id: string;
  label: string;
  sub?: string;
  icon?: string;
  /** 该行的「…」更多操作（如账本的重命名/删除） */
  moreActions?: { label: string; onPress: () => void; destructive?: boolean }[];
}

export default function PickerSheet({
  visible, title, options, selectedId, onSelect, onClose, onAdd, addLabel,
}: {
  visible: boolean;
  title: string;
  options: PickerOption[];
  selectedId?: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  /** 底部「＋ 添加」入口（如 添加账本） */
  onAdd?: () => void;
  addLabel?: string;
}) {
  const styles = useThemedStyles(makeStyles);

  function openMore(item: PickerOption) {
    const acts = item.moreActions || [];
    if (!acts.length) return;
    showDialog(item.label, undefined, [
      ...acts.map(a => ({ text: a.label, style: (a.destructive ? 'destructive' : 'default') as any, onPress: a.onPress })),
      { text: '取消', style: 'cancel' as any },
    ]);
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.mask}>
        <View style={styles.box}>
          <View style={styles.head}>
            <Text style={styles.title}>{title}</Text>
            <TouchableOpacity onPress={onClose}><Ionicons name="close" size={24} color={theme.textSub} /></TouchableOpacity>
          </View>
          <FlatList
            data={options}
            keyExtractor={o => o.id}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.row, item.id === selectedId && styles.rowActive]}
                onPress={() => { onSelect(item.id); onClose(); }}
              >
                <Text style={styles.icon}>{item.id === selectedId ? '✓' : (item.icon || '•')}</Text>
                <View style={styles.info}>
                  <Text style={[styles.label, item.id === selectedId && styles.labelActive]}>{item.label}</Text>
                  {item.sub ? <Text style={styles.sub}>{item.sub}</Text> : null}
                </View>
                {item.moreActions && item.moreActions.length > 0 ? (
                  <TouchableOpacity hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} onPress={() => openMore(item)}>
                    <Ionicons name="ellipsis-horizontal" size={20} color={theme.textSub} />
                  </TouchableOpacity>
                ) : null}
                {item.id === selectedId ? <Ionicons name="checkmark-circle" size={22} color={theme.primary} style={{ marginLeft: 8 }} /> : null}
              </TouchableOpacity>
            )}
          />
          {onAdd ? (
            <TouchableOpacity style={styles.addRow} onPress={onAdd}>
              <Text style={styles.addText}>＋ {addLabel || title.replace('选择', '')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = () => StyleSheet.create({
  mask: { flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' },
  box: { backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: '75%' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  title: { fontSize: 17, fontWeight: '800', color: theme.text },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderRadius: 10 },
  rowActive: { backgroundColor: theme.primaryLight },
  icon: { fontSize: 20, marginRight: 12, width: 26, textAlign: 'center', color: theme.primary, fontWeight: '700' },
  info: { flex: 1 },
  label: { fontSize: 14, color: theme.text },
  labelActive: { fontWeight: '700', color: theme.primary },
  sub: { fontSize: 11, color: theme.textSub, marginTop: 2 },
  addRow: { marginTop: 8, paddingVertical: 14, alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
  addText: { color: theme.primary, fontSize: 14, fontWeight: '700' },
});
