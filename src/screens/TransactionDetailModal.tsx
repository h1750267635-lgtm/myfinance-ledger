// 账单详情页
// - 底部抽屉（圆角顶、半透明遮罩），顶部居中标题 + 右侧删除
// - 分组圆角卡片、行式布局：实付金额 / 分类 / 备注(含截图附件) | 账单时间 / 付款账户 / 所属账本 | 交易方 / 标签 | 是否报销 / 不计收支 / 不计预算
// - 行内编辑（金额/备注/交易方）在失焦/关闭时自动保存；分类/时间/账户/账本/标签用底部面板选择
// - 仅 source==='screenshot' 的账单展示截图附件区（可查看大图、移除、补加）；普通账单不渲染该区域
// - 全部样式走 makeStyles + useThemedStyles，主题/图标风格切换时同步更新
import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, StyleSheet, Modal, Image, Switch, Pressable, Keyboard,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { launchImageLibrary } from 'react-native-image-picker';
import { theme } from '../theme';
import { useThemedStyles } from '../appearance';
import { CategoryIcon, AccountIcon } from '../components/AppIcon';
import { Transaction, Account, Category, Ledger } from '../types';
import {
  getAccounts, getCategories, getLedgers, accountLabel, updateTransaction, deleteTransaction,
} from '../storage';
import { showDialog } from '../components/AppDialog';
import { showToast } from '../components/AppToast';
import { formatDate } from '../aiCommands';
import { parseAmount, sanitizeAmountInput, money } from '../format';
import { saveReceiptImage, deleteReceiptImage } from '../receiptStore';
import { ModalKeyboardAvoid, ScreenKeyboardAvoid } from '../components/KeyboardAvoid';

interface Props {
  tx: Transaction | null;
  visible: boolean;
  onClose: () => void;
  /** 任意一次自动保存/删除成功后通知父级刷新列表与统计 */
  onChanged: () => void;
}

type TxPatch = Parameters<typeof updateTransaction>[1];
type SheetName = 'category' | 'account' | 'ledger' | 'time' | 'tags';

/** 'YYYY-MM-DD' + 'HH:mm' → 本地时间时间戳（无效返回 null） */
function parseDateTime(dateStr: string, timeStr: string): number | null {
  const dm = dateStr.trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  const tm = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!dm || !tm) return null;
  const y = Number(dm[1]), mo = Number(dm[2]), d = Number(dm[3]);
  const hh = Number(tm[1]), mm = Number(tm[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return null;
  const dt = new Date(y, mo - 1, d, hh, mm, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt.getTime();
}

/** 金额输入框宽度：按字符估算（数字约 13px、小数点约 6.5px，字号 22），避免 ¥ 与数字之间留大片空白 */
function amountWidth(s: string): number {
  let w = 4;
  for (const ch of s) w += ch === '.' ? 6.5 : 13;
  return Math.max(26, Math.ceil(w));
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const hhmm = (ts: number) => { const d = new Date(ts); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fullDate = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`; };
const fullDateTime = (ts: number) => `${fullDate(ts)} ${hhmm(ts)}`;

export default function TransactionDetailModal({ tx, visible, onClose, onChanged }: Props) {
  const styles = useThemedStyles(makeStyles);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [ledgerId, setLedgerId] = useState('');
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [ts, setTs] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [reimburse, setReimburse] = useState(false);
  const [excludeFromStats, setExcludeFromStats] = useState(false);
  const [excludeFromBudget, setExcludeFromBudget] = useState(false);
  const [imageUri, setImageUri] = useState<string | undefined>(undefined);

  const [amountError, setAmountError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [viewer, setViewer] = useState(false);
  // 时间选择草稿
  const [timeDate, setTimeDate] = useState('');
  const [timeTime, setTimeTime] = useState('');
  const [timeError, setTimeError] = useState('');
  // 标签草稿
  const [tagsDraft, setTagsDraft] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  // 已保存值（用于判断失焦时是否真的改动过，避免重复保存）
  const saved = useRef({
    amount: '', merchant: '', note: '', category: '', accountId: '', ledgerId: '',
    createdAt: 0, tags: [] as string[],
  });

  useEffect(() => {
    if (!visible || !tx) return;
    setCategory(tx.category);
    setAmount(money(tx.amount));
    setAccountId(tx.accountId);
    setLedgerId(tx.ledgerId);
    setMerchant(tx.merchant || '');
    setNote(tx.note || '');
    setTs(tx.createdAt);
    setTags(tx.tags || []);
    setReimburse(!!tx.reimburse);
    setExcludeFromStats(!!tx.excludeFromStats);
    setExcludeFromBudget(!!tx.excludeFromBudget);
    setImageUri(tx.imageUri);
    setAmountError(''); setTimeError('');
    setSheet(null); setViewer(false);
    saved.current = {
      amount: String(tx.amount), merchant: (tx.merchant || '').trim(), note: (tx.note || '').trim(),
      category: tx.category, accountId: tx.accountId, ledgerId: tx.ledgerId,
      createdAt: tx.createdAt, tags: tx.tags || [],
    };
    (async () => {
      try {
        const [accs, cats, leds] = await Promise.all([getAccounts(), getCategories(), getLedgers()]);
        setAccounts(accs); setCategories(cats); setLedgers(leds);
      } catch { /* 读取失败：保留空列表，选择面板会为空 */ }
    })();
  }, [visible, tx]);

  if (!tx) return null;

  const isTransfer = tx.type === 'transfer';
  const isIncome = tx.type === 'income';
  const isScreenshot = tx.source === 'screenshot';
  const acc = accounts.find(a => a.id === accountId);
  const toAcc = accounts.find(a => a.id === tx.toAccountId);
  const ledger = ledgers.find(l => l.id === ledgerId);
  const fromAcc = accounts.find(a => a.id === tx.accountId);
  const cats = categories.filter(c => c.type === (isIncome ? 'income' : 'expense'));
  const catEmoji = categories.find(c => c.name === category)?.icon || '🏷️';
  const todayStr = formatDate(Date.now());
  const yesterdayStr = formatDate(Date.now() - 86400000);

  // ---------- 自动保存 ----------
  async function persist(patch: TxPatch, announce = true): Promise<boolean> {
    if (!tx) return false;
    setSaving(true);
    try {
      const res = await updateTransaction(tx.id, patch);
      if (!res.ok) { showDialog('保存失败', res.reason || '请稍后重试'); return false; }
      onChanged();
      if (announce) showToast('已保存');
      return true;
    } catch (e) {
      showDialog('保存失败', String(e));
      return false;
    } finally { setSaving(false); }
  }

  async function saveNote() {
    const v = (note || '').trim();
    if (v === saved.current.note) return;
    if (await persist({ note: v })) saved.current.note = v;
  }
  async function saveMerchant() {
    const v = (merchant || '').trim();
    if (v === saved.current.merchant) return;
    if (await persist({ merchant: v })) saved.current.merchant = v;
  }
  async function saveAmount() {
    const amt = parseAmount(amount);
    if (amt === null) { setAmountError('金额需要是大于 0 的数字，最多两位小数'); return; }
    setAmountError('');
    if (String(amt) === saved.current.amount) { setAmount(money(amt)); return; }
    if (await persist({ amount: amt })) { saved.current.amount = String(amt); setAmount(money(amt)); }
  }
  /** 关闭抽屉/点遮罩/返回键时，把行内输入框里还没失焦保存的改动补存 */
  async function flushPending() {
    if (!tx || isTransfer) return;
    const patch: TxPatch = {};
    const n = (note || '').trim();
    if (n !== saved.current.note) patch.note = n;
    const m = (merchant || '').trim();
    if (m !== saved.current.merchant) patch.merchant = m;
    const amt = parseAmount(amount);
    if (amt !== null && String(amt) !== saved.current.amount) patch.amount = amt;
    if (Object.keys(patch).length) await persist(patch, false);
  }
  async function close() {
    await flushPending();
    onClose();
  }

  // ---------- 选择面板 ----------
  async function chooseCategory(c: Category) {
    setSheet(null);
    if (c.name === saved.current.category) return;
    const prev = saved.current.category;
    setCategory(c.name);
    if (await persist({ category: c.name })) saved.current.category = c.name;
    else setCategory(prev);
  }
  async function chooseAccount(a: Account) {
    setSheet(null);
    if (a.id === saved.current.accountId) return;
    setAccountId(a.id);
    if (await persist({ accountId: a.id })) saved.current.accountId = a.id;
  }
  async function chooseLedger(l: Ledger) {
    setSheet(null);
    if (l.id === saved.current.ledgerId) return;
    setLedgerId(l.id);
    if (await persist({ ledgerId: l.id })) saved.current.ledgerId = l.id;
  }
  function openTimeSheet() {
    Keyboard.dismiss();
    setTimeDate(formatDate(ts));
    setTimeTime(hhmm(ts));
    setTimeError('');
    setSheet('time');
  }
  async function saveTime() {
    const newTs = parseDateTime(timeDate, timeTime);
    if (newTs === null) {
      setTimeError('请输入有效的日期与时间，例如 2026-12-17 与 14:19');
      return;
    }
    if (newTs === saved.current.createdAt) { setSheet(null); return; }
    const prev = saved.current.createdAt;
    setSheet(null);
    setTs(newTs);
    if (await persist({ createdAt: newTs })) saved.current.createdAt = newTs;
    else setTs(prev);
  }
  function openTagsSheet() {
    Keyboard.dismiss();
    setTagsDraft(tags.slice());
    setTagInput('');
    setSheet('tags');
  }
  function addTagDraft() {
    const t = tagInput.trim().slice(0, 12);
    if (!t) return;
    if (tagsDraft.includes(t)) { setTagInput(''); return; }
    if (tagsDraft.length >= 8) { showToast('最多 8 个标签'); return; }
    setTagsDraft([...tagsDraft, t]);
    setTagInput('');
  }
  async function saveTags() {
    const next = tagsDraft.slice(0, 8);
    setSheet(null);
    if (JSON.stringify(next) === JSON.stringify(saved.current.tags)) return;
    setTags(next);
    if (await persist({ tags: next })) saved.current.tags = next;
  }
  async function toggleFlag(patch: TxPatch) {
    if (!(await persist(patch, false))) { /* 失败提示已在 persist 内弹出；回滚状态 */ }
  }

  // ---------- 截图附件（仅截图记账账单） ----------
  function pickAttachImage() {
    launchImageLibrary({ mediaType: 'photo', quality: 0.8, includeBase64: true, maxWidth: 1080, maxHeight: 1600 }, async (resp) => {
      if (resp.didCancel || !resp.assets?.[0]?.base64) return;
      const savedUri = await saveReceiptImage(resp.assets[0].base64, 'receipt');
      if (!savedUri) { showDialog('无法保存图片', '当前设备暂不支持把截图保存到应用内。'); return; }
      if (await persist({ imageUri: savedUri })) { setImageUri(savedUri); }
      else { void deleteReceiptImage(savedUri); }
    });
  }
  async function removeImage() {
    if (!imageUri) return;
    const old = imageUri;
    if (await persist({ imageUri: '' })) { setImageUri(undefined); void deleteReceiptImage(old); }
  }

  function confirmDelete() {
    if (!tx) return;
    const desc = isTransfer
      ? `转账 ¥${money(tx.amount)}：${fromAcc ? accountLabel(fromAcc) : '?'} → ${toAcc ? accountLabel(toAcc) : '?'}`
      : `${tx.category} ¥${money(tx.amount)}${acc ? ' · ' + accountLabel(acc) : ''}`;
    showDialog(
      '确认删除这笔账单？',
      `将删除：${desc}\n\n删除后会把这笔金额恢复回账户余额，且不可撤销。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除', style: 'destructive', onPress: async () => {
            try {
              await deleteTransaction(tx.id);
              if (imageUri) void deleteReceiptImage(imageUri);
              onChanged();
              onClose();
              showToast('已删除，该笔金额已恢复回账户余额');
            } catch (e) { showDialog('删除失败', String(e)); }
          },
        },
      ],
    );
  }

  const Chevron = () => <Ionicons name="chevron-forward" size={16} color={theme.textSub} style={{ marginLeft: 2 }} />;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={close} />
        <View style={styles.sheet}>
          {/* 顶部：居中标题 + 右侧删除（参考图） */}
          <View style={styles.header}>
            <Text style={styles.headerSide} numberOfLines={1}>{saving ? '保存中…' : ''}</Text>
            <Text style={styles.headerTitle}>账单详情</Text>
            <TouchableOpacity style={styles.trashBtn} onPress={confirmDelete} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <Ionicons name="trash-outline" size={22} color={theme.text} />
            </TouchableOpacity>
          </View>

          <ScreenKeyboardAvoid>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
            {isTransfer ? (
              <>
                <View style={styles.card}>
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>转账金额</Text>
                    <Text style={styles.transferAmount}>¥{money(tx.amount)}</Text>
                  </View>
                  <View style={styles.divider} />
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>转出账户</Text>
                    <View style={styles.rowValueWrap}>
                      {fromAcc ? <AccountIcon account={fromAcc} size={18} /> : null}
                      <Text style={styles.rowValue} numberOfLines={1}>{fromAcc ? accountLabel(fromAcc) : '?'}</Text>
                    </View>
                  </View>
                  <View style={styles.divider} />
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>转入账户</Text>
                    <View style={styles.rowValueWrap}>
                      {toAcc ? <AccountIcon account={toAcc} size={18} /> : null}
                      <Text style={styles.rowValue} numberOfLines={1}>{toAcc ? accountLabel(toAcc) : '?'}</Text>
                    </View>
                  </View>
                  <View style={styles.divider} />
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>账单时间</Text>
                    <Text style={styles.rowValue}>{fullDateTime(ts)}</Text>
                  </View>
                  <View style={styles.divider} />
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>所属账本</Text>
                    <View style={styles.rowValueWrap}>
                      <Text style={styles.ledgerEmoji}>{ledger?.icon || '📒'}</Text>
                      <Text style={styles.rowValue} numberOfLines={1}>{ledger?.name || '—'}</Text>
                    </View>
                  </View>
                </View>
                <Text style={styles.footNote}>转账记录不支持编辑金额与账户（可删除后重新记）。</Text>
              </>
            ) : (
              <>
                {/* 卡 1：实付金额 / 分类 / 备注（+截图） */}
                <View style={styles.card}>
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>{isIncome ? '收入金额' : '实付金额'}</Text>
                    <View style={styles.amountRight}>
                      <Text style={styles.amountSign}>{isIncome ? '+' : '−'}</Text>
                      <Text style={styles.amountYen}>¥</Text>
                      <TextInput
                        style={[styles.amountInput, { width: amountWidth(amount) }]}
                        value={amount}
                        onChangeText={t => { setAmountError(''); setAmount(sanitizeAmountInput(t)); }}
                        onBlur={saveAmount}
                        keyboardType="decimal-pad"
                        selectTextOnFocus
                        maxLength={10}
                      />
                    </View>
                  </View>
                  {!!amountError && <Text style={styles.errText}>{amountError}</Text>}
                  <View style={styles.divider} />
                  <TouchableOpacity style={styles.row} onPress={() => { Keyboard.dismiss(); setSheet('category'); }} activeOpacity={0.6}>
                    <Text style={styles.rowLabel}>分类</Text>
                    <View style={styles.rowValueWrap}>
                      <CategoryIcon name={category} emoji={catEmoji} size={20} />
                      <Text style={styles.rowValue}>{category || '选择分类'}</Text>
                      <Chevron />
                    </View>
                  </TouchableOpacity>
                  <View style={styles.divider} />
                  <View style={styles.noteBlock}>
                    <Text style={styles.rowLabel}>备注</Text>
                    <TextInput
                      style={styles.noteInput}
                      value={note}
                      onChangeText={setNote}
                      onBlur={saveNote}
                      placeholder="添加备注…"
                      placeholderTextColor={theme.textSub}
                      multiline
                    />
                    {/* 截图记账账单：展示当时那张截图（普通账单不渲染这个区域） */}
                    {isScreenshot && (
                      <View style={styles.attachRow}>
                        {imageUri ? (
                          <View style={styles.thumbWrap}>
                            <TouchableOpacity onPress={() => setViewer(true)} activeOpacity={0.85}>
                              <Image source={{ uri: imageUri }} style={styles.thumb} resizeMode="cover" />
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.thumbRemove} onPress={removeImage} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                              <Ionicons name="close" size={12} color="#FFFFFF" />
                            </TouchableOpacity>
                          </View>
                        ) : null}
                        <TouchableOpacity style={styles.addTile} onPress={pickAttachImage} activeOpacity={0.7}>
                          <Ionicons name="add" size={26} color={theme.textSub} />
                        </TouchableOpacity>
                      </View>
                    )}
                    {isScreenshot && !imageUri ? (
                      <Text style={styles.hintText}>这笔截图账单当时没有保存原图，可以点 ＋ 补上。</Text>
                    ) : null}
                  </View>
                </View>

                {/* 卡 2：账单时间 / 付款账户 / 所属账本 */}
                <View style={styles.card}>
                  <TouchableOpacity style={styles.row} onPress={openTimeSheet} activeOpacity={0.6}>
                    <Text style={styles.rowLabel}>账单时间</Text>
                    <View style={styles.rowValueWrap}>
                      <Text style={styles.rowValue}>{fullDateTime(ts)}</Text>
                      <Chevron />
                    </View>
                  </TouchableOpacity>
                  <View style={styles.divider} />
                  <TouchableOpacity style={styles.row} onPress={() => { Keyboard.dismiss(); setSheet('account'); }} activeOpacity={0.6}>
                    <Text style={styles.rowLabel}>付款账户</Text>
                    <View style={styles.rowValueWrap}>
                      {acc ? <AccountIcon account={acc} size={18} /> : null}
                      <Text style={styles.rowValue} numberOfLines={1}>{acc ? accountLabel(acc) : '选择账户'}</Text>
                      <Chevron />
                    </View>
                  </TouchableOpacity>
                  <View style={styles.divider} />
                  <TouchableOpacity style={styles.row} onPress={() => { Keyboard.dismiss(); setSheet('ledger'); }} activeOpacity={0.6}>
                    <Text style={styles.rowLabel}>所属账本</Text>
                    <View style={styles.rowValueWrap}>
                      <Text style={styles.ledgerEmoji}>{ledger?.icon || '📒'}</Text>
                      <Text style={styles.rowValue} numberOfLines={1}>{ledger?.name || '选择账本'}</Text>
                      <Chevron />
                    </View>
                  </TouchableOpacity>
                </View>

                {/* 卡 3：交易方 / 标签 */}
                <View style={styles.card}>
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>交易方</Text>
                    <TextInput
                      style={[styles.rowValue, styles.inlineInput]}
                      value={merchant}
                      onChangeText={setMerchant}
                      onBlur={saveMerchant}
                      placeholder="添加"
                      placeholderTextColor={theme.textSub}
                    />
                  </View>
                  <View style={styles.divider} />
                  <TouchableOpacity style={styles.row} onPress={openTagsSheet} activeOpacity={0.6}>
                    <Text style={styles.rowLabel}>标签</Text>
                    <View style={styles.rowValueWrap}>
                      <Text style={[styles.rowValue, !tags.length && styles.placeholderText]} numberOfLines={1}>
                        {tags.length ? tags.join('，') : '添加'}
                      </Text>
                      <Chevron />
                    </View>
                  </TouchableOpacity>
                </View>

                {/* 卡 4：是否报销 / 不计收支 / 不计预算 */}
                <View style={styles.card}>
                  <View style={styles.switchRow}>
                    <Text style={styles.switchLabel}>是否报销</Text>
                    <Switch value={reimburse} onValueChange={v => { setReimburse(v); void toggleFlag({ reimburse: v }); }}
                      trackColor={{ false: theme.border, true: theme.primary }} thumbColor={reimburse ? theme.onPrimary : theme.textSub} />
                  </View>
                  <View style={styles.divider} />
                  <View style={styles.switchRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.switchLabel}>不计收支</Text>
                      <Text style={styles.switchHint}>不统计进收支、结余与预算</Text>
                    </View>
                    <Switch value={excludeFromStats} onValueChange={v => { setExcludeFromStats(v); void toggleFlag({ excludeFromStats: v }); }}
                      trackColor={{ false: theme.border, true: theme.primary }} thumbColor={excludeFromStats ? theme.onPrimary : theme.textSub} />
                  </View>
                  <View style={styles.divider} />
                  <View style={styles.switchRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.switchLabel}>不计预算</Text>
                      <Text style={styles.switchHint}>不占用当月预算，但仍计入收支</Text>
                    </View>
                    <Switch value={excludeFromBudget} onValueChange={v => { setExcludeFromBudget(v); void toggleFlag({ excludeFromBudget: v }); }}
                      trackColor={{ false: theme.border, true: theme.primary }} thumbColor={excludeFromBudget ? theme.onPrimary : theme.textSub} />
                  </View>
                </View>

                <Text style={styles.footNote}>金额、备注、交易方修改后会自动保存；分类、账单时间、付款账户、所属账本在面板中选择后立即生效。切换账户/金额会自动同步账户余额与账本结余。</Text>
              </>
            )}
            <View style={{ height: 24 }} />
          </ScrollView>
          </ScreenKeyboardAvoid>
        </View>

        {/* ---- 分类选择 ---- */}
        <Modal visible={sheet === 'category'} transparent animationType="slide" onRequestClose={() => setSheet(null)} statusBarTranslucent>
          <View style={styles.sheetRoot}>
            <Pressable style={styles.sheetBackdrop} onPress={() => setSheet(null)} />
            <View style={styles.sheetPanel}>
              <Text style={styles.sheetTitle}>选择分类</Text>
              <ScrollView style={styles.sheetScroll} showsVerticalScrollIndicator={false}>
                <View style={styles.catGrid}>
                  {cats.map(c => {
                    const active = category === c.name;
                    return (
                      <TouchableOpacity key={c.id} style={[styles.catChip, active && styles.catChipActive]} onPress={() => chooseCategory(c)}>
                        <CategoryIcon name={c.name} emoji={c.icon} size={16} />
                        <Text style={[styles.catChipText, active && styles.catChipTextActive]}>{c.name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* ---- 付款账户选择 ---- */}
        <Modal visible={sheet === 'account'} transparent animationType="slide" onRequestClose={() => setSheet(null)} statusBarTranslucent>
          <View style={styles.sheetRoot}>
            <Pressable style={styles.sheetBackdrop} onPress={() => setSheet(null)} />
            <View style={styles.sheetPanel}>
              <Text style={styles.sheetTitle}>付款账户</Text>
              <ScrollView style={styles.sheetScroll} showsVerticalScrollIndicator={false}>
                {accounts.map(a => {
                  const active = accountId === a.id;
                  return (
                    <TouchableOpacity key={a.id} style={[styles.sheetRow, active && styles.sheetRowActive]} onPress={() => chooseAccount(a)}>
                      <AccountIcon account={a} size={20} />
                      <Text style={styles.sheetRowName} numberOfLines={1}>{accountLabel(a)}</Text>
                      <Text style={styles.sheetRowSub}>¥{money(a.balance)}</Text>
                      <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? theme.primary : theme.textSub} style={{ marginLeft: 8 }} />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* ---- 所属账本选择 ---- */}
        <Modal visible={sheet === 'ledger'} transparent animationType="slide" onRequestClose={() => setSheet(null)} statusBarTranslucent>
          <View style={styles.sheetRoot}>
            <Pressable style={styles.sheetBackdrop} onPress={() => setSheet(null)} />
            <View style={styles.sheetPanel}>
              <Text style={styles.sheetTitle}>所属账本</Text>
              <ScrollView style={styles.sheetScroll} showsVerticalScrollIndicator={false}>
                {ledgers.map(l => {
                  const active = ledgerId === l.id;
                  return (
                    <TouchableOpacity key={l.id} style={[styles.sheetRow, active && styles.sheetRowActive]} onPress={() => chooseLedger(l)}>
                      <Text style={styles.sheetEmoji}>{l.icon || '📒'}</Text>
                      <Text style={styles.sheetRowName} numberOfLines={1}>{l.name}</Text>
                      <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? theme.primary : theme.textSub} />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* ---- 账单时间 ---- */}
        <Modal visible={sheet === 'time'} transparent animationType="slide" onRequestClose={() => setSheet(null)} statusBarTranslucent>
          <ModalKeyboardAvoid>
          <View style={styles.sheetRoot}>
            <Pressable style={styles.sheetBackdrop} onPress={() => setSheet(null)} />
            <View style={styles.sheetPanel}>
              <Text style={styles.sheetTitle}>账单时间</Text>
              <View style={styles.quickRow}>
                <TouchableOpacity style={styles.quickChip} onPress={() => { setTimeDate(todayStr); setTimeError(''); }}>
                  <Text style={styles.quickChipText}>今天</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.quickChip} onPress={() => { setTimeDate(yesterdayStr); setTimeError(''); }}>
                  <Text style={styles.quickChipText}>昨天</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.fieldLabel}>日期（YYYY-MM-DD）</Text>
              <TextInput style={[styles.sheetInput, !!timeError && styles.inputError]} value={timeDate}
                onChangeText={t => { setTimeError(''); setTimeDate(t); }} placeholder="2026-12-17" placeholderTextColor={theme.textSub}
                autoCapitalize="none" autoCorrect={false} />
              <Text style={styles.fieldLabel}>时间（HH:mm）</Text>
              <TextInput style={[styles.sheetInput, !!timeError && styles.inputError]} value={timeTime}
                onChangeText={t => { setTimeError(''); setTimeTime(t); }} placeholder="14:19" placeholderTextColor={theme.textSub}
                autoCapitalize="none" autoCorrect={false} />
              {!!timeError && <Text style={styles.errText}>{timeError}</Text>}
              <View style={styles.sheetActions}>
                <TouchableOpacity style={styles.sheetCancel} onPress={() => setSheet(null)}><Text style={styles.sheetCancelText}>取消</Text></TouchableOpacity>
                <TouchableOpacity style={styles.sheetOk} onPress={saveTime}><Text style={styles.sheetOkText}>保存</Text></TouchableOpacity>
              </View>
            </View>
          </View>
          </ModalKeyboardAvoid>
        </Modal>

        {/* ---- 标签 ---- */}
        <Modal visible={sheet === 'tags'} transparent animationType="slide" onRequestClose={() => setSheet(null)} statusBarTranslucent>
          <ModalKeyboardAvoid>
          <View style={styles.sheetRoot}>
            <Pressable style={styles.sheetBackdrop} onPress={() => setSheet(null)} />
            <View style={styles.sheetPanel}>
              <Text style={styles.sheetTitle}>标签</Text>
              <View style={styles.tagWrap}>
                {tagsDraft.length === 0 ? <Text style={styles.placeholderText}>还没有标签，添加一个吧（最多 8 个）</Text> : tagsDraft.map(t => (
                  <View key={t} style={styles.tagChip}>
                    <Text style={styles.tagChipText}>{t}</Text>
                    <TouchableOpacity onPress={() => setTagsDraft(tagsDraft.filter(x => x !== t))} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}>
                      <Ionicons name="close-circle" size={16} color={theme.primary} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <TextInput style={[styles.sheetInput, { flex: 1 }]} value={tagInput} onChangeText={setTagInput}
                  placeholder="输入标签，如 差旅" placeholderTextColor={theme.textSub} maxLength={12} onSubmitEditing={addTagDraft} returnKeyType="done" />
                <TouchableOpacity style={styles.tagAddBtn} onPress={addTagDraft}><Text style={styles.tagAddText}>添加</Text></TouchableOpacity>
              </View>
              <View style={styles.sheetActions}>
                <TouchableOpacity style={styles.sheetCancel} onPress={() => setSheet(null)}><Text style={styles.sheetCancelText}>取消</Text></TouchableOpacity>
                <TouchableOpacity style={styles.sheetOk} onPress={saveTags}><Text style={styles.sheetOkText}>保存</Text></TouchableOpacity>
              </View>
            </View>
          </View>
          </ModalKeyboardAvoid>
        </Modal>

        {/* ---- 截图大图查看 ---- */}
        <Modal visible={viewer} transparent animationType="fade" onRequestClose={() => setViewer(false)} statusBarTranslucent>
          <View style={styles.viewerRoot}>
            {imageUri ? <Image source={{ uri: imageUri }} style={styles.viewerImage} resizeMode="contain" /> : null}
            <TouchableOpacity style={styles.viewerClose} onPress={() => setViewer(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.viewerHint}>当时截取的账单截图 · 点击右上角关闭</Text>
          </View>
        </Modal>
      </View>
    </Modal>
  );
}

const makeStyles = () => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { backgroundColor: theme.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, height: '90%', overflow: 'hidden' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingTop: 16, paddingBottom: 10, minHeight: 58,
  },
  headerSide: { width: 64, color: theme.textSub, fontSize: 12 },
  headerTitle: { color: theme.text, fontSize: 18, fontWeight: '800' },
  trashBtn: { width: 64, alignItems: 'flex-end' },
  scroll: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 24 },
  card: { backgroundColor: theme.card, borderRadius: 18, paddingHorizontal: 16, marginBottom: 12 },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  rowLabel: { color: theme.textSub, fontSize: 15 },
  rowValueWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, marginLeft: 12, justifyContent: 'flex-end' },
  rowValue: { color: theme.text, fontSize: 15, fontWeight: '500', flexShrink: 1 },
  inlineInput: { flex: 1, textAlign: 'right', paddingVertical: 4, marginLeft: 16 },
  placeholderText: { color: theme.textSub, fontWeight: '400' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: theme.border },
  amountRight: { flexDirection: 'row', alignItems: 'center' },
  amountSign: { color: theme.primary, fontSize: 20, fontWeight: '700' },
  amountYen: { color: theme.primary, fontSize: 16, fontWeight: '700', marginLeft: 2 },
  amountInput: { color: theme.primary, fontSize: 22, fontWeight: '800', textAlign: 'right', paddingVertical: 2, marginLeft: 4, paddingHorizontal: 0 },
  transferAmount: { color: theme.primary, fontSize: 20, fontWeight: '800' },
  errText: { color: theme.expense, fontSize: 12, paddingBottom: 8 },
  noteBlock: { paddingTop: 14, paddingBottom: 10 },
  noteInput: { color: theme.text, fontSize: 15, lineHeight: 22, paddingVertical: 8, minHeight: 42, textAlignVertical: 'top' },
  attachRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  thumbWrap: { width: 84, height: 84, borderRadius: 10 },
  thumb: { width: 84, height: 84, borderRadius: 10, backgroundColor: theme.surface2 },
  thumbRemove: {
    position: 'absolute', top: -7, right: -7, width: 22, height: 22, borderRadius: 11, backgroundColor: '#1B1B1D',
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: theme.card,
  },
  addTile: {
    width: 84, height: 84, borderRadius: 10, borderWidth: 1, borderColor: theme.border,
    alignItems: 'center', justifyContent: 'center', backgroundColor: theme.card,
  },
  hintText: { color: theme.textSub, fontSize: 11, marginTop: 8 },
  ledgerEmoji: { fontSize: 17 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 60, paddingVertical: 8 },
  switchLabel: { color: theme.text, fontSize: 15 },
  switchHint: { color: theme.textSub, fontSize: 11, marginTop: 3 },
  footNote: { color: theme.textSub, fontSize: 11, lineHeight: 17, paddingHorizontal: 6, marginBottom: 4 },
  // ---- 底部选择面板 ----
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheetPanel: { backgroundColor: theme.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 26, maxHeight: '78%' },
  sheetTitle: { color: theme.text, fontSize: 17, fontWeight: '800', marginBottom: 14, textAlign: 'center' },
  sheetScroll: { maxHeight: 380 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 6, borderRadius: 12 },
  sheetRowActive: { backgroundColor: theme.primaryLight },
  sheetRowName: { flex: 1, color: theme.text, fontSize: 15, marginLeft: 10 },
  sheetRowSub: { color: theme.textSub, fontSize: 12 },
  sheetEmoji: { fontSize: 20, width: 24, textAlign: 'center' },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 9,
    borderRadius: 12, backgroundColor: theme.bg, borderWidth: 1.5, borderColor: 'transparent',
  },
  catChipActive: { borderColor: theme.primary, backgroundColor: theme.primaryLight },
  catChipText: { color: theme.text, fontSize: 14 },
  catChipTextActive: { color: theme.primary, fontWeight: '700' },
  fieldLabel: { color: theme.textSub, fontSize: 12, marginBottom: 6, marginTop: 10 },
  inputError: { borderColor: theme.expense },
  sheetInput: { borderWidth: 1, borderColor: theme.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: theme.text, fontSize: 14, backgroundColor: theme.bg },
  quickRow: { flexDirection: 'row', gap: 8 },
  quickChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: theme.bg },
  quickChipText: { color: theme.textSub, fontSize: 13 },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  sheetCancel: { flex: 1, paddingVertical: 13, borderRadius: 14, backgroundColor: theme.surface2, alignItems: 'center' },
  sheetCancelText: { color: theme.text, fontWeight: '700' },
  sheetOk: { flex: 1, paddingVertical: 13, borderRadius: 14, backgroundColor: theme.primary, alignItems: 'center' },
  sheetOkText: { color: theme.onPrimary, fontWeight: '800' },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6, minHeight: 30 },
  tagChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.primaryLight, borderRadius: 14, paddingLeft: 10, paddingRight: 6, paddingVertical: 6 },
  tagChipText: { color: theme.primary, fontSize: 13, fontWeight: '600' },
  tagAddBtn: { backgroundColor: theme.primary, borderRadius: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  tagAddText: { color: theme.onPrimary, fontSize: 14, fontWeight: '700' },
  // ---- 截图大图 ----
  viewerRoot: { flex: 1, backgroundColor: 'rgba(0,0,0,0.96)', justifyContent: 'center', alignItems: 'center' },
  viewerImage: { width: '100%', height: '82%' },
  viewerClose: {
    position: 'absolute', top: 48, right: 20, width: 38, height: 38, borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center',
  },
  viewerHint: { position: 'absolute', bottom: 40, color: '#C9C9CF', fontSize: 12 },
});
