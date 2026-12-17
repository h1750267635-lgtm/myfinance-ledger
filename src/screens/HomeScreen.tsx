// 记账首页：手动记账 / 语音录入金额 / 截图识别落账 / 一句话多笔 / 最近账单
import React, { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet,
  ActivityIndicator, Modal, FlatList, Dimensions,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { launchImageLibrary } from 'react-native-image-picker';
import { theme } from '../theme';
import { useThemedStyles } from '../appearance';
import { showDialog } from '../components/AppDialog';
import { showToast } from '../components/AppToast';
import { ModalKeyboardAvoid, ScreenKeyboardAvoid } from '../components/KeyboardAvoid';
import { parseAmount, sanitizeAmountInput, money } from '../format';
import {
  Transaction, Account, Ledger, Category, ParsedTransaction,
  ReceiptDraft,
} from '../types';
import {
  getTransactions, getAccounts, getLedgers, getCategories,
  addTransaction, deleteTransaction, deleteAccount, getSettings, uid,
  accountLabel, isBankAccount, addLedger, renameLedger, deleteLedger,
  getCurrentLedgerId, setCurrentLedgerId,
} from '../storage';
import { parseMultiTransactions } from '../ai';
import {
  parseAICommand, missingText, matchAccounts, matchTransactions, matchLedgers,
  executeAddBankCard, executeAddAccount, executeAddLedger,
  formatAccountLine, formatTxLine, resolveAccountHint, dateStrToTs, formatDate, AICommand,
} from '../aiCommands';
import { recognizeReceipt, draftIncomplete } from '../receipt';
import { saveReceiptImage, deleteReceiptImage } from '../receiptStore';
import { recognizeReceiptLocal } from '../localOcr';
import { feedbackFor } from '../feedbackPolicy';
import { canAutoBookScreenshot, buildScreenshotTransaction } from '../screenshotFlow';
import { startRecording, stopRecording, transcribe } from '../voice';
import PickerSheet, { PickerOption } from '../components/PickerSheet';
import { CategoryIcon } from '../components/AppIcon';
import { showIslandAnalyzing, hideIsland, showIslandSuccess } from '../components/DynamicIsland';
import TransactionDetailModal from './TransactionDetailModal';

const { width: SW } = Dimensions.get('window');

export default function HomeScreen() {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  // 交易日期：今天 / 昨天 / 自定义
  const [dateMode, setDateMode] = useState<'today' | 'yesterday' | 'custom'>('today');
  const [customDate, setCustomDate] = useState('');
  const [amountError, setAmountError] = useState('');
  const [dateError, setDateError] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>('');
  const [accountId, setAccountId] = useState('');
  const [ledgerId, setLedgerId] = useState('');
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  const [showSplit, setShowSplit] = useState(false);
  const [splitText, setSplitText] = useState('');
  const [splitting, setSplitting] = useState(false);
  const [splitResult, setSplitResult] = useState<ParsedTransaction[] | null>(null);

  // AI 指令（记账 / 添加银行卡 / 添加账户 / 添加账本 / 删除类）
  const [showAI, setShowAI] = useState(false);
  const [aiInput, setAiInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiFeedback, setAiFeedback] = useState('');
  const [aiSplitPreview, setAiSplitPreview] = useState<ParsedTransaction[] | null>(null);

  // 选择器
  const [picker, setPicker] = useState<'ledger' | 'account' | null>(null);
  // 录音
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  // 截图识别
  const [recognizing, setRecognizing] = useState(false);
  const [draft, setDraft] = useState<ReceiptDraft | null>(null);
  const [draftCategory, setDraftCategory] = useState('');
  const [draftAccountId, setDraftAccountId] = useState('');
  /** 「当时截取的那张图」保存到应用私有目录后的 file:// 路径（落账时写入 Transaction.imageUri） */
  const [draftImageUri, setDraftImageUri] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // 账单详情（点击最近账单进入）
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);

  const refresh = useCallback(async () => {
    const [cats, accs, leds, txs] = await Promise.all([
      getCategories(), getAccounts(), getLedgers(), getTransactions(),
    ]);
    setCategories(cats || []);
    setAccounts(accs);
    setLedgers(leds);
    setTransactions(txs);
    if (!accountId && accs.length) setAccountId(accs[0].id);
    if (!ledgerId && leds.length) {
      const saved = await getCurrentLedgerId();
      const target = leds.find(l => l.id === saved) || leds[0];
      setLedgerId(target.id);
    }
    if (!selectedCat) {
      const first = cats.filter(c => c.type === 'expense')[0];
      if (first) setSelectedCat(first.id);
    }
  }, [accountId, ledgerId, selectedCat]);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const cats = categories.filter(c => c.type === type);
  const selectedAccount = accounts.find(a => a.id === accountId);
  const selectedLedger = ledgers.find(l => l.id === ledgerId);

  /** 今日已记笔数 & 今日共支出（灵动岛成功卡底部汇总） */
  function todaySummary(list: Transaction[]) {
    const d = new Date();
    const sameDay = (ts: number) => {
      const t = new Date(ts);
      return t.getFullYear() === d.getFullYear() && t.getMonth() === d.getMonth() && t.getDate() === d.getDate();
    };
    const today = list.filter(t => sameDay(t.createdAt));
    return {
      count: today.length,
      totalExpense: Math.round(today.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0) * 100) / 100,
    };
  }

  async function submit() {
    const amt = parseAmount(amount);
    if (amt === null) { setAmountError('请输入大于 0 的金额，最多两位小数'); return; }
    setAmountError('');
    let createdAt = Date.now();
    if (dateMode === 'yesterday') createdAt = Date.now() - 24 * 3600 * 1000;
    else if (dateMode === 'custom') {
      const ts = dateStrToTs(customDate, NaN);
      if (!isFinite(ts)) { setDateError('日期格式应为 YYYY-MM-DD，例如 2026-12-17'); return; }
      createdAt = ts;
    }
    setDateError('');
    const tx: Transaction = {
      id: uid(), type, amount: amt,
      category: cats.find(c => c.id === selectedCat)?.name || (type === 'income' ? '其他收入' : '其他'),
      note: note.trim(), accountId, ledgerId,
      createdAt, source: 'manual',
    };
    await addTransaction(tx);
    setAmount(''); setNote(''); setDateMode('today'); setCustomDate('');
    await refresh();
    // 界面手动记账：只给轻量 Toast（不弹通知 / 灵动岛成功卡 / Live Activity —— 见 feedbackPolicy）
    const fb = feedbackFor('manual');
    if (fb.toast) showToast(`已记一笔 ${type === 'income' ? '+' : '-'}${money(tx.amount)} 元 · ${tx.category}`);
  }

  async function doSplit() {
    if (!splitText.trim()) { showDialog('提示', '请输入要拆分的内容'); return; }
    const settings = await getSettings();
    if (!settings.ai.enabled || !settings.ai.apiKey) {
      showDialog('未配置 AI', '请先在「设置」页启用 AI 并填写 API Key'); return;
    }
    setSplitting(true);
    try {
      const list = await parseMultiTransactions(splitText, settings.ai);
      if (!list.length) throw new Error('没有识别到收支');
      setSplitResult(list);
    } catch (e) { showDialog('拆分失败', String(e)); }
    finally { setSplitting(false); }
  }

  async function confirmSplit() {
    if (!splitResult) return;
    for (const p of splitResult) {
      await addTransaction({
        id: uid(), type: p.type, amount: p.amount, category: p.category,
        note: p.note, accountId, ledgerId, createdAt: Date.now(), source: 'ai-split',
      });
    }
    setShowSplit(false); setSplitText(''); setSplitResult(null);
    await refresh();
    showToast(`已记入 ${splitResult.length} 笔`);
  }

  // ---- AI 指令：记账 / 添加银行卡 / 添加账户 / 添加账本 / 删除（删除先确认） ----
  function resetAIDialog() {
    setShowAI(false); setAiInput(''); setAiFeedback(''); setAiSplitPreview(null);
  }

  async function runAICommand() {
    const text = aiInput.trim();
    if (!text) { showDialog('提示', '请输入指令'); return; }
    const settings = await getSettings();
    if (!settings.ai.enabled || !settings.ai.apiKey) {
      showDialog('未配置 AI', '请先在「设置」页启用 AI 并填写 API Key'); return;
    }
    setAiBusy(true); setAiFeedback(''); setAiSplitPreview(null);
    try {
      const cmd = await parseAICommand(text, settings.ai);
      await handleAICommand(cmd);
    } catch (e) {
      setAiFeedback('识别失败：' + String(e));
    } finally { setAiBusy(false); }
  }

  async function handleAICommand(cmd: AICommand) {
    try {
      // 字段不完整：直接提示，不做任何写入（删除类也不进入确认流程）
      if (cmd.intent !== 'unknown' && cmd.intent !== 'add_transactions' && cmd.missing.length) {
        const q = cmd.question ? ` ${cmd.question}` : '';
        setAiFeedback(`信息不完整：还缺少 ${missingText(cmd)}。${q}（未做任何修改）`.trim());
        return;
      }
      const [accs, leds, txs] = await Promise.all([getAccounts(), getLedgers(), getTransactions()]);

      switch (cmd.intent) {
        case 'unknown':
          setAiFeedback(cmd.question || '没听懂这条指令，未做任何修改。可以说「午餐30 打车15」记账，或「添加银行卡」「添加账户」「添加账本」「删除某账户/账单/账本」。');
          return;

        case 'add_transactions': {
          const list = cmd.data.transactions || [];
          if (!list.length) {
            setAiFeedback(`信息不完整：还缺少 ${missingText(cmd) || '要记的账目（金额等）'}。（未做任何修改）`);
            return;
          }
          setAiSplitPreview(list);
          setAiFeedback(`识别到 ${list.length} 笔，确认后点「全部记入」。`);
          return;
        }

        case 'add_bank_card':
        case 'add_account':
        case 'add_ledger': {
          const res = cmd.intent === 'add_bank_card' ? await executeAddBankCard(cmd.data)
            : cmd.intent === 'add_account' ? await executeAddAccount(cmd.data)
              : await executeAddLedger(cmd.data);
          setAiFeedback(res.ok ? res.message : `${res.message}（未做任何修改）`);
          if (res.ok) await refresh();
          return;
        }

        case 'delete_account': {
          const matches = matchAccounts(accs, cmd.data);
          if (!matches.length) { setAiFeedback('没有找到匹配的账户，未执行删除。请确认名称或银行卡尾号。'); return; }
          if (matches.length > 1) {
            setAiFeedback(`匹配到 ${matches.length} 个账户，请说得更具体些（未执行删除）：\n${matches.map(m => '· ' + formatAccountLine(m)).join('\n')}`);
            return;
          }
          const target = matches[0];
          showDialog(
            '确认删除账户？',
            `将删除：${formatAccountLine(target)}\n\n删除后不可恢复，确认删除吗？`,
            [
              { text: '取消', style: 'cancel', onPress: () => setAiFeedback('已取消，未删除任何数据。') },
              { text: '确认删除', style: 'destructive', onPress: () => { void doAIDeleteAccount(target); } },
            ],
          );
          return;
        }

        case 'delete_transaction': {
          const matches = matchTransactions(txs, cmd.data);
          if (!matches.length) { setAiFeedback('没有找到匹配的账单，未执行删除。'); return; }
          if (matches.length > 1) {
            setAiFeedback(`匹配到 ${matches.length} 笔账单，请说得更具体些（未执行删除）：\n${matches.slice(0, 6).map(t => '· ' + formatTxLine(t, accs)).join('\n')}${matches.length > 6 ? '\n· …' : ''}`);
            return;
          }
          const target = matches[0];
          showDialog(
            '确认删除这笔账单？',
            `将删除：${formatTxLine(target, accs)}\n\n删除后会同步冲回账户余额，确认删除吗？`,
            [
              { text: '取消', style: 'cancel', onPress: () => setAiFeedback('已取消，未删除任何数据。') },
              { text: '确认删除', style: 'destructive', onPress: () => { void doAIDeleteTransaction(target); } },
            ],
          );
          return;
        }

        case 'delete_ledger': {
          const matches = matchLedgers(leds, cmd.data.name);
          if (!matches.length) { setAiFeedback('没有找到匹配的账本，未执行删除。'); return; }
          if (matches.length > 1) {
            setAiFeedback(`匹配到 ${matches.length} 个账本，请说得更具体些（未执行删除）：\n${matches.map(l => '· ' + l.name).join('\n')}`);
            return;
          }
          const target = matches[0];
          showDialog(
            '确认删除账本？',
            `将删除账本「${target.name}」。\n若账本下还有账单或它是最后一个账本，将无法删除。`,
            [
              { text: '取消', style: 'cancel', onPress: () => setAiFeedback('已取消，未删除任何数据。') },
              { text: '确认删除', style: 'destructive', onPress: () => { void doAIDeleteLedger(target); } },
            ],
          );
          return;
        }
      }
    } catch (e) { setAiFeedback('执行失败：' + String(e)); }
  }

  async function doAIDeleteAccount(target: Account) {
    try {
      await deleteAccount(target.id);
      await refresh();
      setAiFeedback(`已删除账户：${accountLabel(target)}`);
    } catch (e) { setAiFeedback('删除失败：' + String(e)); }
  }

  async function doAIDeleteTransaction(target: Transaction) {
    try {
      await deleteTransaction(target.id);
      await refresh();
      setAiFeedback(`已删除账单：${formatTxLine(target, accounts)}`);
    } catch (e) { setAiFeedback('删除失败：' + String(e)); }
  }

  async function doAIDeleteLedger(target: Ledger) {
    try {
      const res = await deleteLedger(target.id);
      if (!res.ok) { setAiFeedback(`无法删除账本「${target.name}」：${res.reason || '删除失败'}`); return; }
      if (ledgerId === target.id) changeLedger(ledgers.find(x => x.id !== target.id)?.id || '');
      await refresh();
      setAiFeedback(`已删除账本「${target.name}」`);
    } catch (e) { setAiFeedback('删除失败：' + String(e)); }
  }

  async function confirmAISplit() {
    if (!aiSplitPreview || !aiSplitPreview.length) return;
    try {
      const accs = await getAccounts();
      // 先把所有笔的账户与日期解析完；任何一笔有问题 → 整批不记（不猜测）
      const prepared: Transaction[] = [];
      for (let i = 0; i < aiSplitPreview.length; i++) {
        const p = aiSplitPreview[i];
        const no = i + 1;
        const createdAt = dateStrToTs(p.date);
        if (p.type === 'transfer') {
          const fromAcc = resolveAccountHint(accs, p.from);
          const toAcc = resolveAccountHint(accs, p.to);
          if (!fromAcc || !toAcc) {
            setAiFeedback(`第 ${no} 笔转账无法匹配${!fromAcc ? `转出账户「${p.from || '?'}」` : ''}${!fromAcc && !toAcc ? '、' : ''}${!toAcc ? `转入账户「${p.to || '?'}」` : ''}，整批未记入。请检查账户名称后重试。`);
            return;
          }
          if (fromAcc.id === toAcc.id) {
            setAiFeedback(`第 ${no} 笔转账的转出与转入是同一个账户，整批未记入。`);
            return;
          }
          prepared.push({
            id: uid(), type: 'transfer', amount: p.amount, category: '转账', note: p.note,
            accountId: fromAcc.id, toAccountId: toAcc.id, ledgerId, createdAt, source: 'ai-split',
          });
        } else {
          let accId = accountId;
          if (p.account) {
            const hit = resolveAccountHint(accs, p.account);
            if (!hit) {
              setAiFeedback(`第 ${no} 笔无法匹配账户「${p.account}」，整批未记入。请检查账户名称后重试。`);
              return;
            }
            accId = hit.id;
          }
          prepared.push({
            id: uid(), type: p.type, amount: p.amount, category: p.category, note: p.note,
            accountId: accId, ledgerId, createdAt, source: 'ai-split',
          });
        }
      }
      for (const t of prepared) await addTransaction(t);
      setAiSplitPreview(null);
      await refresh();
      setAiFeedback(`已记入 ${prepared.length} 笔。`);
    } catch (e) { setAiFeedback('记入失败：' + String(e)); }
  }

  // ---- 语音录入金额 ----
  function voiceNotReady() {
    const goSettings = () => navigation.navigate('设置');
    showDialog('语音记账还没准备好', '需要先在「设置」里开启语音转写并填写语音接口密钥，才能开始录音。', [
      { text: '手动输入', style: 'cancel' },
      { text: '去设置', onPress: goSettings },
    ]);
  }

  async function toggleVoice() {
    if (!recording) {
      // 预检：未启用或未配置语音转写时，不启动录音
      const pre = await getSettings();
      if (!pre.speech.enabled || !pre.speech.apiKey) { voiceNotReady(); return; }
    }
    if (recording) {
      setRecording(false); setTranscribing(true);
      try {
        const path = await stopRecording();
        const settings = await getSettings();
        const text = await transcribe(path, settings.speech);
        const m = text.match(/(\d+(?:\.\d{1,2})?)/);
        if (m) { setAmount(m[1]); showToast(`语音识别成功，已填入 ¥${m[1]}`); }
        else showDialog('没有识别到金额', '没有听清具体金额，可以再说一次，或手动输入金额。');
      } catch {
        showDialog('语音转写暂时不可用', '可能是网络或语音服务配置的问题。你可以去「设置」检查，或直接手动输入金额。', [
          { text: '手动输入', style: 'cancel' },
          { text: '去设置', onPress: () => navigation.navigate('设置') },
        ]);
      } finally { setTranscribing(false); }
    } else {
      setRecording(true);
      try { await startRecording(); }
      catch { setRecording(false); showDialog('无法开始录音', '没有获得麦克风权限或录音服务不可用。你可以去「设置」检查权限，或直接手动输入金额。', [
        { text: '手动输入', style: 'cancel' },
        { text: '去设置', onPress: () => navigation.navigate('设置') },
      ]); }
    }
  }

  // ---- 截图识别：本地 OCR 优先（离线免费）；不完整且已配置 AI 时回退视觉模型 ----
  async function pickScreenshot() {
    const settings = await getSettings();
    launchImageLibrary({ mediaType: 'photo', quality: 0.8, includeBase64: true, maxWidth: 1080, maxHeight: 1600 }, async (resp) => {
      if (resp.didCancel || !resp.assets?.[0]) return;
      const asset = resp.assets[0];
      if (!asset.uri) { showDialog('读取失败', '无法读取图片'); return; }
      setRecognizing(true);
      // 灵动岛「分析中...」状态（复现参考截图 1）
      showIslandAnalyzing('正在努力分析这张账单…');
      let islandHandled = false;   // 免确认自动落账后：先收起「分析中」，再展示成功卡
      try {
        let d: ReceiptDraft | null = null;
        // 1) 本地 OCR（Apple Vision / ML Kit，离线）
        try {
          d = await recognizeReceiptLocal(asset.uri, accounts, ledgerId, settings.ai);
        } catch { d = null; }
        // 2) 本地 OCR 无结果/不完整 → 已配置 AI 时回退视觉模型
        if ((!d || draftIncomplete(d)) && settings.ai.enabled && settings.ai.apiKey && asset.base64) {
          try {
            const v = await recognizeReceipt(asset.base64, settings.ai, accounts, ledgerId);
            // 视觉模型结果补全本地缺失字段
            if (d) {
              d = {
                ...d,
                merchant: v.merchant || d.merchant,
                amount: v.amount || d.amount,
                cardTail: v.cardTail || d.cardTail,
                accountId: v.accountId || d.accountId,
                category: v.category || d.category,
                rawText: v.rawText || d.rawText,
              };
            } else d = v;
          } catch { /* 视觉模型失败：保留本地结果或提示 */ }
        }
        if (!d) {
          showDialog('识别失败', '本地识别未取得可用结果，且未配置可用的视觉模型。请手动记账或到「设置」配置 AI。');
          return;
        }
        const found: ReceiptDraft = d;
        // 保存「当时截取的那张图」到应用私有目录，路径随账单保存，详情页可查看（仅截图记账的账单有）
        const savedUri = await saveReceiptImage(asset.base64, 'receipt');

        // 识别完整（商户 + 金额 + 已匹配银行卡）→ 截图识别免二次确认：直接落账，不打开补录面板
        if (canAutoBookScreenshot(found)) {
          try {
            const acc = accounts.find(a => a.id === found.accountId)!;
            const tx = buildScreenshotTransaction(found, {
              id: uid(),
              accountId: found.accountId!,
              ledgerId: found.ledgerId || ledgerId,
              category: found.category || '其他',
              imageUri: savedUri,
              createdAt: Date.now(),
            });
            await addTransaction(tx);
            await refresh();
            const fb = feedbackFor('inapp-screenshot');
            if (fb.island) {
              hideIsland();
              islandHandled = true;
              const all = await getTransactions();
              const st = todaySummary(all);
              showIslandSuccess({
                amount: tx.amount,
                merchant: tx.merchant || '',
                category: tx.category,
                accountLabel: accountLabel(acc),
                count: st.count,
                totalExpense: st.totalExpense,
                onView: () => setDetailTx(tx),
              });
            } else if (fb.toast) {
              showToast(`已记一笔 -${money(tx.amount)} 元 · ${tx.category}`);
            }
          } catch (e) {
            if (savedUri) void deleteReceiptImage(savedUri);
            showDialog('落账失败', String(e));
          }
          return;
        }

        // 识别不完整 → 走原补录面板（缺商户 / 金额 / 未匹配到银行卡，不能自动落账，避免记错账）
        setDraftImageUri(savedUri || null);
        setDraft(found);
        setDraftCategory(found.category || '其他');
        setDraftAccountId(found.accountId || '');
        if (draftIncomplete(found)) {
          showDialog('请补全信息', '截图信息不完整（缺少商户/金额/银行卡或无法匹配账户），请手动补全后再落账，未自动扣款。');
        }
      } catch (e) {
        showDialog('识别失败', String(e));
      } finally {
        if (!islandHandled) hideIsland();
        setRecognizing(false);
      }
    });
  }

  /** 放弃这次截图识别：清理刚保存的原图，避免留下孤儿文件 */
  function cancelDraft() {
    if (draftImageUri) void deleteReceiptImage(draftImageUri);
    setDraftImageUri(null);
    setDraft(null);
  }

  async function confirmDraft() {
    if (!draft) return;
    if (!draft.merchant) { showDialog('缺少商户', '请手动补录商户名后再落账'); return; }
    if (!draft.amount || draft.amount <= 0) { showDialog('缺少金额', '请手动补录金额后再落账'); return; }
    if (!draftAccountId) { showDialog('请选择银行卡', '无法自动匹配支付银行卡，请手动选择后再落账（未自动扣款）'); return; }
    setConfirming(true);
    try {
      const acc = accounts.find(a => a.id === draftAccountId)!;
      // 交易方 = 识别到的商户；备注留空（详情页可在「备注」里补）；
      // imageUri = 当时截取的那张图（应用私有目录副本）；金额为真实验支出，支付方式为识别到的银行卡
      const tx: Transaction = {
        id: uid(), type: 'expense', amount: draft.amount,
        category: draftCategory, note: '', merchant: draft.merchant,
        accountId: draftAccountId, ledgerId: draft.ledgerId,
        createdAt: Date.now(), source: 'screenshot',
        imageUri: draftImageUri || undefined,
      };
      await addTransaction(tx);
      setDraft(null);
      setDraftImageUri(null);
      await refresh();
      // 截图记账（应用内）：应用内灵动岛成功卡；不发系统通知（只有后台无感记账才发通知）
      const fb = feedbackFor('inapp-screenshot');
      if (fb.island) {
        const all = await getTransactions();
        const st = todaySummary(all);
        showIslandSuccess({
          amount: tx.amount,
          merchant: tx.merchant,
          category: tx.category,
          accountLabel: accountLabel(acc),
          count: st.count,
          totalExpense: st.totalExpense,
          onView: () => setDetailTx(tx),
        });
      } else if (fb.toast) {
        showToast(`已记一笔 -${money(tx.amount)} 元 · ${tx.category}`);
      }
    } catch (e) { showDialog('落账失败', String(e)); }
    finally { setConfirming(false); }
  }

  function longPressTx(tx: Transaction) {
    showDialog('删除这笔？', `${tx.category} ${tx.amount}元`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: async () => { await deleteTransaction(tx.id); await refresh(); } },
    ]);
  }

  // 切换账本后，首页统计与账单明细只显示该账本的数据
  const ledgerTransactions = transactions.filter(t => t.ledgerId === ledgerId);
  const nowDate = new Date();
  const monthTotal = ledgerTransactions
    .filter(t => {
      if (t.excludeFromStats) return false; // 「不计收支」的账单不计入本月结余
      const d = new Date(t.createdAt);
      return d.getMonth() === nowDate.getMonth() && d.getFullYear() === nowDate.getFullYear();
    })
    .reduce((s, t) => s + (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0), 0);

  const ledgerOptions: PickerOption[] = ledgers.map(l => ({
    id: l.id, label: l.name, icon: l.icon,
    sub: `结余 ¥${(l.balance || 0).toFixed(2)}`,
    moreActions: [
      { label: '重命名账本', onPress: () => promptRenameLedger(l) },
      { label: '删除账本', destructive: true, onPress: () => confirmDeleteLedger(l) },
    ],
  }));
  const accountOptions: PickerOption[] = accounts.map(a => ({
    id: a.id, label: accountLabel(a), icon: a.icon,
    sub: `余额 ¥${a.balance.toFixed(2)}`,
  }));

  const [ledgerDialog, setLedgerDialog] = useState<{ mode: 'add' | 'rename'; id?: string; name: string } | null>(null);

  function changeLedger(id: string) {
    setLedgerId(id);
    setCurrentLedgerId(id);
  }

  function promptRenameLedger(l: Ledger) {
    setLedgerDialog({ mode: 'rename', id: l.id, name: l.name });
  }

  function confirmDeleteLedger(l: Ledger) {
    showDialog('删除账本', `确定删除「${l.name}」？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除', style: 'destructive', onPress: async () => {
          const res = await deleteLedger(l.id);
          if (!res.ok) { showDialog('无法删除', res.reason || '删除失败'); return; }
          if (ledgerId === l.id) changeLedger(ledgers.find(x => x.id !== l.id)?.id || '');
          await refresh();
        },
      },
    ]);
  }

  function promptAddLedger() {
    setPicker(null);
    setLedgerDialog({ mode: 'add', name: '' });
  }

  async function submitLedgerDialog() {
    if (!ledgerDialog) return;
    const name = ledgerDialog.name.trim();
    if (!name) { showDialog('提示', '请输入账本名称'); return; }
    if (ledgerDialog.mode === 'add') {
      const id = await addLedger(name);
      changeLedger(id);
    } else if (ledgerDialog.id) {
      await renameLedger(ledgerDialog.id, name);
    }
    setLedgerDialog(null);
    await refresh();
  }

  return (
    <View style={styles.root}>
      <ScreenKeyboardAvoid>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 16 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
        <View style={styles.header}>
          <Text style={styles.headerLabel}>本月结余</Text>
          {/* 金额固定用 headerAmount（浅金）——深色 headerBg 上高对比，不再出现与背景同色导致“空白” */}
          <Text style={styles.headerAmount}>
            {monthTotal > 0 ? '+' : monthTotal < 0 ? '-' : ''}{Math.abs(monthTotal).toFixed(2)}
          </Text>
          <Text style={styles.headerSub}>{selectedLedger?.name || '全部账本'}</Text>
        </View>

        <View style={styles.segment}>
          {(['expense', 'income'] as const).map(t => (
            <TouchableOpacity key={t} style={[styles.segmentBtn, type === t && styles.segmentActive]}
              onPress={() => { setType(t); setSelectedCat(''); }}>
              <Text style={[styles.segmentText, type === t && styles.segmentTextActive]}>{t === 'expense' ? '支出' : '收入'}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={[styles.amountBox, !!amountError && styles.inputError]}>
          <Text style={styles.currency}>¥</Text>
          <TextInput style={styles.amountInput} value={amount}
            onChangeText={t => { setAmountError(''); setAmount(sanitizeAmountInput(t)); }}
            placeholder="0.00" placeholderTextColor={theme.textSub} keyboardType="decimal-pad" />
          {transcribing ? <ActivityIndicator color={theme.primary} /> : null}
        </View>
        {!!amountError && <Text style={styles.errText}>{amountError}</Text>}

        {/* 交易日期：今天 / 昨天 / 自定义 */}
        <View style={styles.dateRow}>
          <Text style={styles.dateLabel}>日期</Text>
          <TouchableOpacity style={[styles.dateChip, dateMode === 'today' && styles.dateChipActive]}
            onPress={() => { setDateMode('today'); setDateError(''); }}>
            <Text style={[styles.dateChipText, dateMode === 'today' && styles.dateChipTextActive]}>今天</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.dateChip, dateMode === 'yesterday' && styles.dateChipActive]}
            onPress={() => { setDateMode('yesterday'); setDateError(''); }}>
            <Text style={[styles.dateChipText, dateMode === 'yesterday' && styles.dateChipTextActive]}>昨天</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.dateChip, dateMode === 'custom' && styles.dateChipActive]}
            onPress={() => { setDateMode('custom'); setDateError(''); }}>
            <Text style={[styles.dateChipText, dateMode === 'custom' && styles.dateChipTextActive]}>自定义</Text>
          </TouchableOpacity>
          {dateMode === 'custom' ? (
            <TextInput style={[styles.dateCustomInput, !!dateError && styles.inputError]} value={customDate}
              onChangeText={t => { setDateError(''); setCustomDate(t); }}
              placeholder={formatDate(Date.now())} placeholderTextColor={theme.textSub} autoCapitalize="none" autoCorrect={false} />
          ) : (
            <Text style={styles.dateNow}>{dateMode === 'today' ? '今天' : '昨天'} {formatDate(Date.now() - (dateMode === 'yesterday' ? 86400000 : 0)).slice(5)}</Text>
          )}
        </View>
        {!!dateError && <Text style={styles.errText}>{dateError}</Text>}

        {/* 账本 / 银行卡 真实可切换 */}
        <TouchableOpacity style={styles.pickerRow} onPress={() => setPicker('ledger')}>
          <Text style={styles.pickerLabel}>📒 账本</Text>
          <Text style={styles.pickerValue}>{selectedLedger?.name || '选择账本'} ›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.pickerRow} onPress={() => setPicker('account')}>
          <Text style={styles.pickerLabel}>💳 支付方式</Text>
          <Text style={[styles.pickerValue, isBankAccount(selectedAccount || { id: '', name: '', icon: '', balance: 0, color: '' }) && styles.pickerBank]}>
            {selectedAccount ? accountLabel(selectedAccount) : '选择账户'} ›
          </Text>
        </TouchableOpacity>

        <Text style={styles.sectionTitle}>选择分类</Text>
        <View style={styles.catGrid}>
          {cats.map(c => (
            <TouchableOpacity key={c.id}
              style={[styles.catItem, selectedCat === c.id && { borderColor: theme.primary, backgroundColor: theme.primaryLight }]}
              onPress={() => setSelectedCat(c.id)}>
              <CategoryIcon name={c.name} emoji={c.icon} size={24} />
              <Text style={[styles.catName, selectedCat === c.id && { color: theme.primary }]}>{c.name}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TextInput style={styles.noteInput} value={note} onChangeText={setNote}
          placeholder="备注（可选）" placeholderTextColor={theme.textSub} />

        <TouchableOpacity style={styles.saveBtn} onPress={submit}><Text style={styles.saveBtnText}>记一笔</Text></TouchableOpacity>

        <View style={styles.quickRow}>
          <TouchableOpacity style={styles.quickBtn} onPress={() => setShowSplit(true)}>
            <Text style={styles.quickIcon}>✨</Text><Text style={styles.quickText}>一句话记多笔</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickBtn} onPress={() => setShowAI(true)}>
            <Text style={styles.quickIcon}>🤖</Text><Text style={styles.quickText}>AI 指令</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.quickBtn, recording && styles.quickBtnActive]} onPress={toggleVoice} disabled={transcribing}>
            <Text style={styles.quickIcon}>{recording ? '⏹️' : '🎤'}</Text>
            <Text style={styles.quickText}>{recording ? '停止录音' : transcribing ? '转写中…' : '语音录金额'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickBtn} onPress={pickScreenshot} disabled={recognizing}>
            <Text style={styles.quickIcon}>📷</Text><Text style={styles.quickText}>{recognizing ? '识别中…' : '截图记账'}</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 20 }]}>最近账单</Text>
        {ledgerTransactions.length === 0 ? (
          <Text style={styles.empty}>还没有记录，记下第一笔吧～</Text>
        ) : (
          <FlatList data={ledgerTransactions.slice(0, 30)} keyExtractor={t => t.id} scrollEnabled={false}
            renderItem={({ item }) => {
              const cat = categories.find(c => c.name === item.category);
              const acc = accounts.find(a => a.id === item.accountId);
              return (
                <TouchableOpacity style={styles.txRow} onPress={() => setDetailTx(item)} onLongPress={() => longPressTx(item)}>
                  <View style={styles.txIconBox}>
                    <CategoryIcon name={item.category} emoji={cat?.icon || (item.type === 'transfer' ? '💸' : '📝')} size={22} />
                  </View>
                  <View style={styles.txInfo}>
                    <Text style={styles.txCat}>{item.category}{item.source === 'screenshot' ? ' · 截图' : ''}</Text>
                    <Text style={styles.txNote}>{item.merchant || item.note || new Date(item.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>
                    {item.type === 'transfer'
                      ? <Text style={styles.txAccount}>{acc ? accountLabel(acc) : '?'} → {accounts.find(a => a.id === item.toAccountId) ? accountLabel(accounts.find(a => a.id === item.toAccountId)!) : '?'}</Text>
                      : (acc ? <Text style={styles.txAccount}>{accountLabel(acc)}</Text> : null)}
                  </View>
                  <Text style={[styles.txAmount, { color: item.type === 'income' ? theme.income : item.type === 'transfer' ? theme.goldSoft : theme.text }]}>
                    {item.type === 'income' ? '+' : item.type === 'expense' ? '-' : ''}{item.amount.toFixed(2)}
                  </Text>
                </TouchableOpacity>
              );
            }} />
        )}
      </ScrollView>
      </ScreenKeyboardAvoid>

      {/* 选择器 */}
      <PickerSheet visible={picker === 'ledger'} title="选择账本" options={ledgerOptions} selectedId={ledgerId}
        onSelect={changeLedger} onClose={() => setPicker(null)}
        onAdd={promptAddLedger} addLabel="添加账本" />
      <PickerSheet visible={picker === 'account'} title="选择支付方式" options={accountOptions} selectedId={accountId}
        onSelect={setAccountId} onClose={() => setPicker(null)} />

      {/* 账本 添加/重命名 弹窗（跨平台，不依赖 iOS 专有的 Alert.prompt） */}
      <Modal visible={!!ledgerDialog} transparent animationType="fade" onRequestClose={() => setLedgerDialog(null)}>
        <ModalKeyboardAvoid>
          <View style={styles.modalMask}>
            <View style={styles.modalBox}>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>{ledgerDialog?.mode === 'add' ? '添加账本' : '重命名账本'}</Text>
            <TextInput
              style={styles.splitInput}
              value={ledgerDialog?.name || ''}
              onChangeText={v => ledgerDialog && setLedgerDialog({ ...ledgerDialog, name: v })}
              placeholder="输入账本名称"
              placeholderTextColor={theme.textSub}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setLedgerDialog(null)}><Text style={styles.modalCancelText}>取消</Text></TouchableOpacity>
              <TouchableOpacity style={styles.modalOk} onPress={submitLedgerDialog}><Text style={styles.modalOkText}>保存</Text></TouchableOpacity>
            </View>
          </ScrollView>
            </View>
          </View>
        </ModalKeyboardAvoid>
      </Modal>

      {/* 一句话多笔 */}
      <Modal visible={showSplit} animationType="slide" transparent onRequestClose={() => setShowSplit(false)}>
        <ModalKeyboardAvoid>
          <View style={styles.modalMask}>
            <View style={styles.modalBox}>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>✨ 一句话记多笔</Text>
            <Text style={styles.modalHint}>例如：午餐30 打车15 今天发工资5000</Text>
            <TextInput style={styles.splitInput} value={splitText} onChangeText={setSplitText}
              placeholderTextColor={theme.textSub} placeholder="输入你想记的内容…" multiline />
            {splitting && <ActivityIndicator color={theme.primary} style={{ margin: 12 }} />}
            {splitResult && (
              <View style={styles.splitResult}>
                <Text style={styles.splitResultTitle}>识别到 {splitResult.length} 笔：</Text>
                {splitResult.map((r, i) => (
                  <Text key={i} style={styles.splitLine}>{r.type === 'income' ? '+' : '-'}{r.amount} · {r.category} {r.note ? `· ${r.note}` : ''}</Text>
                ))}
              </View>
            )}
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setShowSplit(false)}><Text style={styles.modalCancelText}>取消</Text></TouchableOpacity>
              {splitResult ? (
                <TouchableOpacity style={styles.modalOk} onPress={confirmSplit}><Text style={styles.modalOkText}>全部记入</Text></TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.modalOk} onPress={doSplit} disabled={splitting}><Text style={styles.modalOkText}>AI 拆分</Text></TouchableOpacity>
              )}
            </View>
          </ScrollView>
            </View>
          </View>
        </ModalKeyboardAvoid>
      </Modal>

      {/* AI 指令：记账 / 添加银行卡 / 添加账户 / 添加账本 / 删除（删除先确认） */}
      <Modal visible={showAI} animationType="slide" transparent onRequestClose={resetAIDialog}>
        <ModalKeyboardAvoid>
          <View style={styles.modalMask}>
            <View style={styles.modalBox}>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>🤖 AI 指令</Text>
            <Text style={styles.modalHint}>
              可记账、添加银行卡/账户/账本；删除前会先弹确认。{'\n'}
              例：午餐30 打车15 · 添加尾号2306的招商银行信用卡，当前欠款1200 · 添加支付宝小荷包账户，金额500
            </Text>
            <TextInput style={styles.splitInput} value={aiInput} onChangeText={setAiInput}
              placeholderTextColor={theme.textSub} placeholder="说出你的指令…" multiline />
            {aiBusy && <ActivityIndicator color={theme.primary} style={{ margin: 12 }} />}
            {aiFeedback ? (
              <View style={styles.splitResult}>
                <Text style={styles.aiFeedback}>{aiFeedback}</Text>
              </View>
            ) : null}
            {aiSplitPreview && (
              <View style={styles.splitResult}>
                <Text style={styles.splitResultTitle}>识别到 {aiSplitPreview.length} 笔：</Text>
                {aiSplitPreview.map((r, i) => (
                  <Text key={i} style={styles.splitLine}>
                    {r.type === 'income' ? '+' : r.type === 'expense' ? '-' : '⇄ '}{r.amount} · {r.category}
                    {r.type === 'transfer' ? ` · ${r.from || '?'} → ${r.to || '?'}` : (r.account ? ` · ${r.account}` : '')}
                    {r.date ? ` · ${r.date}` : ''}
                    {r.note ? ` · ${r.note}` : ''}
                  </Text>
                ))}
              </View>
            )}
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancel} onPress={resetAIDialog}><Text style={styles.modalCancelText}>关闭</Text></TouchableOpacity>
              {aiSplitPreview ? (
                <TouchableOpacity style={styles.modalOk} onPress={confirmAISplit}><Text style={styles.modalOkText}>全部记入</Text></TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.modalOk} onPress={runAICommand} disabled={aiBusy}><Text style={styles.modalOkText}>AI 识别</Text></TouchableOpacity>
              )}
            </View>
          </ScrollView>
            </View>
          </View>
        </ModalKeyboardAvoid>
      </Modal>

      {/* 截图识别预览与确认（多卡/不全时用户选择补录） */}
      <Modal visible={!!draft} animationType="slide" transparent onRequestClose={cancelDraft}>
        <ModalKeyboardAvoid>
          <View style={styles.modalMask}>
            <View style={styles.modalBox}>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>📷 截图识别确认</Text>
            <Text style={styles.modalHint}>请核对后再落账，信息不全不会自动扣款；这张截图会随账单保存，可在账单详情里查看</Text>
            <View style={styles.draftRow}><Text style={styles.draftLabel}>商户</Text>
              <TextInput style={styles.draftInput} value={draft?.merchant || ''}
                onChangeText={v => draft && setDraft({ ...draft, merchant: v })} placeholder="如 某某炒面" placeholderTextColor={theme.textSub} /></View>
            <View style={styles.draftRow}><Text style={styles.draftLabel}>金额</Text>
              <TextInput style={styles.draftInput} value={draft?.amount ? String(draft.amount) : ''}
                onChangeText={v => draft && setDraft({ ...draft, amount: parseFloat(v) || 0 })} placeholder="金额" placeholderTextColor={theme.textSub} keyboardType="decimal-pad" /></View>
            <View style={styles.draftRow}><Text style={styles.draftLabel}>分类</Text>
              <TextInput style={styles.draftInput} value={draftCategory} onChangeText={setDraftCategory} placeholderTextColor={theme.textSub} placeholder="如 餐饮" /></View>
            <Text style={styles.draftLabel}>支付方式（银行卡）</Text>
            <FlatList data={accounts} keyExtractor={a => a.id} scrollEnabled={false}
              renderItem={({ item }) => (
                <TouchableOpacity style={[styles.draftCard, draftAccountId === item.id && styles.draftCardActive]}
                  onPress={() => setDraftAccountId(item.id)}>
                  <Text style={styles.draftCardText}>{accountLabel(item)} · 余额 ¥{item.balance.toFixed(2)}</Text>
                </TouchableOpacity>
              )} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancel} onPress={cancelDraft}><Text style={styles.modalCancelText}>取消</Text></TouchableOpacity>
              <TouchableOpacity style={styles.modalOk} onPress={confirmDraft} disabled={confirming}>
                <Text style={styles.modalOkText}>{confirming ? '落账中…' : '确认落账'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
            </View>
          </View>
        </ModalKeyboardAvoid>
      </Modal>

      {/* 成功卡片 */}

      {/* 账单详情页（点击最近账单进入） */}
      <TransactionDetailModal
        tx={detailTx}
        visible={!!detailTx}
        onClose={() => setDetailTx(null)}
        onChanged={() => { void refresh(); }}
      />
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  header: { backgroundColor: theme.headerBg, borderWidth: 1, borderColor: theme.headerBorder, borderRadius: 16, padding: 20, alignItems: 'center', marginBottom: 16 },
  headerLabel: { color: theme.headerLabel, fontSize: 13 },
  headerAmount: { color: theme.headerAmount, fontSize: 34, fontWeight: '800', marginVertical: 4 },
  headerSub: { color: theme.headerSub, fontSize: 12 },
  segment: { flexDirection: 'row', backgroundColor: theme.surface2, borderRadius: 12, padding: 4, marginBottom: 16 },
  segmentBtn: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: 'center' },
  segmentActive: { backgroundColor: theme.primaryLight, shadowColor: theme.shadow, shadowOpacity: 1, elevation: 2 },
  segmentText: { color: theme.textSub, fontWeight: '600' },
  segmentTextActive: { color: theme.primary },
  amountBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 14, paddingHorizontal: 18, marginBottom: 12, height: 70, borderWidth: 1.5, borderColor: 'transparent' },
  inputError: { borderColor: theme.expense },
  errText: { color: theme.expense, fontSize: 12, marginTop: -6, marginBottom: 10 },
  dateRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  dateLabel: { color: theme.textSub, fontSize: 13, marginRight: 2 },
  dateChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: theme.card, borderWidth: 1.5, borderColor: 'transparent' },
  dateChipActive: { borderColor: theme.primary, backgroundColor: theme.primaryLight },
  dateChipText: { color: theme.textSub, fontSize: 13 },
  dateChipTextActive: { color: theme.primary, fontWeight: '700' },
  dateCustomInput: { flex: 1, minWidth: 120, backgroundColor: theme.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, color: theme.text, fontSize: 13, borderWidth: 1.5, borderColor: 'transparent' },
  dateNow: { color: theme.textSub, fontSize: 12 },
  currency: { fontSize: 24, color: theme.text, fontWeight: '600' },
  amountInput: { flex: 1, fontSize: Math.min(30, SW * 0.075), fontWeight: '700', color: theme.text, marginLeft: 8 },
  pickerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: theme.card, borderRadius: 10, padding: 12, marginBottom: 8 },
  pickerLabel: { color: theme.textSub, fontSize: 13 },
  pickerValue: { color: theme.text, fontSize: 13, fontWeight: '600' },
  pickerBank: { color: theme.goldSoft },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: theme.text, marginBottom: 10 },
  // 4 列 × (22% + 左右各 1% 外边距) = 96%：补 justifyContent:'center'，把剩余 4% 均分两侧，整组居中
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginBottom: 14 },
  // 图标槽（AppIcon 内统一 size*1.6）+ 文字整体在卡片内垂直居中；固定 minHeight 保证各风格/各行高度一致
  catItem: {
    width: '22%', alignItems: 'center', justifyContent: 'center', minHeight: 86,
    paddingVertical: 12, margin: '1%', borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: theme.card,
  },
  catIcon: { fontSize: 24 },
  catName: { fontSize: 12, color: theme.textSub, marginTop: 4, textAlign: 'center' },
  noteInput: { backgroundColor: theme.card, borderRadius: 12, padding: 14, fontSize: 14, color: theme.text, marginBottom: 12 },
  saveBtn: { backgroundColor: theme.primary, borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  saveBtnText: { color: theme.onPrimary, fontSize: 17, fontWeight: '700' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 6, marginTop: 12 },
  quickBtn: { width: '48.5%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: theme.card, borderRadius: 12, padding: 10 },
  quickBtnActive: { backgroundColor: theme.primaryLight },
  quickIcon: { fontSize: 16 },
  quickText: { color: theme.text, fontSize: 11, fontWeight: '600', textAlign: 'center' },
  txRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 10, padding: 12, marginBottom: 8 },
  txIconBox: { width: 36, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  txInfo: { flex: 1 },
  txCat: { fontSize: 14, fontWeight: '600', color: theme.text },
  txNote: { fontSize: 11, color: theme.textSub, marginTop: 2 },
  txAccount: { fontSize: 10, color: theme.textSub, marginTop: 2 },
  txAmount: { fontSize: 15, fontWeight: '700' },
  empty: { textAlign: 'center', color: theme.textSub, padding: 30, fontSize: 13 },
  modalMask: { flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' },
  modalBox: { backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' },
  modalContent: { padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.text, marginBottom: 6 },
  modalHint: { fontSize: 12, color: theme.textSub, marginBottom: 12 },
  splitInput: { borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: 12, minHeight: 80, color: theme.text, textAlignVertical: 'top' },
  splitResult: { marginTop: 12, backgroundColor: theme.bg, borderRadius: 10, padding: 12 },
  splitResultTitle: { fontWeight: '700', color: theme.text, marginBottom: 6 },
  splitLine: { color: theme.textSub, fontSize: 13, paddingVertical: 2 },
  aiFeedback: { color: theme.text, fontSize: 13, lineHeight: 20 },
  draftRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  draftLabel: { fontSize: 13, color: theme.textSub, width: 56 },
  draftInput: { flex: 1, borderWidth: 1, borderColor: theme.border, borderRadius: 10, padding: 10, color: theme.text },
  draftCard: { padding: 10, borderRadius: 8, backgroundColor: theme.bg, marginBottom: 6 },
  draftCardActive: { backgroundColor: theme.primaryLight },
  draftCardText: { fontSize: 13, color: theme.text },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  modalCancel: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: theme.surface2, alignItems: 'center' },
  modalCancelText: { color: theme.text },
  modalOk: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: theme.primary, alignItems: 'center' },
  modalOkText: { color: theme.onPrimary, fontWeight: '700' },
});
