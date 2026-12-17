// 无感记账「使用引导」的纯文案生成（不依赖 react-native，便于单测）。
// 需求 5/6：设置页内给出引导，并按设备自动识别平台/系统版本显示对应内容。
// 注意：不同厂商的「背面手势」设置路径不同且会随系统版本变化，因此不在文案里写死厂商路径，
//      统一引导用户「在系统设置里搜索 背面/轻敲/截屏」；具体厂商路径需按真机核实后再补充。

export type GuidePlatform = 'android' | 'ios' | 'other';

export interface GuideDevice {
  /** Platform.OS：'android' | 'ios' | 'web' | ... */
  os: string;
  /** Android：API level（如 34）；iOS：主版本号（如 17）；其它：0 */
  version: number;
  manufacturer?: string;
  model?: string;
}

export interface GuideStep {
  title: string;
  detail: string;
}

export interface SeamlessGuide {
  platform: GuidePlatform;
  supported: boolean;
  /** 自动识别到的机型信息，如「Android 14 · Xiaomi 23127PN0CC」「iOS 17 · iPhone」 */
  detectedLabel: string;
  /** 一句话说明 */
  summary: string;
  steps: GuideStep[];
  notes: string[];
  /** 需要授予的权限说明（仅 Android） */
  permissionNote?: string;
  /** 不支持时显示的提示 */
  unsupportedText?: string;
}

const ANDROID_NAMES: Record<number, string> = {
  24: '7.0', 25: '7.1', 26: '8.0', 27: '8.1', 28: '9', 29: '10', 30: '11', 31: '12', 32: '12L',
  33: '13', 34: '14', 35: '15', 36: '16',
};

/** Android API level → 系统版本名（未知返回「API xx」） */
export function androidVersionName(api: number): string {
  return ANDROID_NAMES[api] || `API ${api}`;
}

const ANDROID_STEPS: GuideStep[] = [
  {
    title: '把截屏设成顺手的方式',
    detail: '如果手机支持「轻敲背面 / 双击背面」，在系统设置里把它设为「截屏」；没有这个手势也没关系，用电源键、悬浮球、通知栏或三指截屏都可以。',
  },
  {
    title: '打开下面的开关',
    detail: '打开「后台监听新截屏并自动记账」。第一次会申请权限，请允许。',
  },
  {
    title: '在支付结果页截屏',
    detail: '付完款停留在支付详情页，用你的方式截屏。约 1 秒后通知栏会弹出「已自动记账 · 商户 · 金额 · 支付卡片」，不用打开 App。',
  },
];

const ANDROID_NOTES: string[] = [
  '识别不完整（缺商户 / 金额 / 匹配不到银行卡）时不会入账，截图会被丢弃，避免记错账。',
  '自动入账的金额、分类、商户或支付卡片有误：点通知打开 App，到首页「最近账单」点进这笔账单修改或删除（删除会退回余额和统计）。',
  '截屏识别只在本机完成（OCR + 规则），不联网、不上传截图。',
  '关闭开关即停止后台监听（常驻通知消失）；把 App 从最近任务划掉后监听会暂停，下次打开 App 会自动恢复。',
  '支付类 App 如果禁止截屏，后台监听不到，请回到首页用「截图记账」手动处理。',
];

const IOS_STEPS: GuideStep[] = [
  {
    title: '新建快捷指令',
    detail: '打开「快捷指令」App → 新建快捷指令：先添加「截屏」动作，再添加「我的记账 / 截图识别记账」动作（这个动作不用填任何参数，会自动读取你刚截的那张图），命名为「截图识别记账」。',
  },
  {
    title: '绑定轻点背面',
    detail: '设置 → 辅助功能 → 触控 → 轻点背面 → 轻点两下 → 选择刚建好的快捷指令。',
  },
  {
    title: '在支付结果页轻点背面',
    detail: '轻点两下背面会自动截图并交给「我的记账」：App 会自动打开、识别后直接入账，顶部灵动岛 / 实时活动显示结果。',
  },
];

const IOS_NOTES: string[] = [
  '系统不允许 App 自己监听背面敲击、也不能读取其他 App 的屏幕，所以必须通过「快捷指令」实现。',
  '首次运行快捷指令时「我的记账」会请求相册权限（读取刚截的图），请点「允许完全访问」。',
  '动作不带参数、不用在快捷指令里选图片：它会自动读取最近 2 分钟内的一张截图。刚截完请尽快触发。',
  '识别不完整（缺商户 / 金额 / 匹配不到银行卡）时不会入账；记录有误请到首页「最近账单」点进这笔账单修改或删除。',
  '和 Android 一样：在 App 界面里手动「记一笔」不会弹通知；只有这种无感方式才用灵动岛 / 实时活动提示。',
  '想在灵动岛 / 锁屏看到进度：设置 → 我的记账 → 实时活动（需打开）。',
];

function deviceLabel(platform: GuidePlatform, dev: GuideDevice): string {
  const model = (dev.model || '').trim();
  if (platform === 'android') {
    const maker = (dev.manufacturer || '').trim();
    const who = [maker, model].filter(Boolean).join(' ');
    const ver = `Android ${androidVersionName(dev.version)}`;
    return who ? `${ver} · ${who}` : ver;
  }
  if (platform === 'ios') return model ? `iOS ${dev.version} · ${model}` : `iOS ${dev.version}`;
  return '';
}

/** 生成对应平台/机型的无感记账引导 */
export function buildSeamlessGuide(dev: GuideDevice): SeamlessGuide {
  const os = (dev.os || '').toLowerCase();
  const version = Number(dev.version) || 0;

  if (os === 'android') {
    return {
      platform: 'android',
      supported: true,
      detectedLabel: deviceLabel('android', dev),
      summary: '付完款不用手动打开 App 上传截图：截屏后自动识别并入账，只弹一条通知。',
      steps: ANDROID_STEPS.map(s => ({ ...s })),
      notes: [...ANDROID_NOTES],
      permissionNote: version >= 33
        ? '需要允许「通知」和「照片和视频」权限'
        : '需要允许「存储」权限（系统低于 Android 13，无独立通知权限）',
    };
  }

  if (os === 'ios') {
    const supported = version >= 16;
    return {
      platform: 'ios',
      supported,
      detectedLabel: deviceLabel('ios', dev),
      summary: '付完款不用手动打开 App 上传截图：轻点背面触发快捷指令，自动截图并识别入账。',
      steps: supported ? IOS_STEPS.map(s => ({ ...s })) : [],
      notes: supported ? [...IOS_NOTES] : [],
      unsupportedText: supported
        ? undefined
        : `当前 iOS ${version || ''} 版本低于 16，不支持「截图识别记账」快捷指令（App Intents 需要 iOS 16+）；请升级系统后再使用。`,
    };
  }

  return {
    platform: 'other',
    supported: false,
    detectedLabel: '',
    summary: '当前平台暂不支持无感记账。',
    steps: [],
    notes: [],
    unsupportedText: '无感记账目前支持 Android 与 iOS（iOS 16+）。',
  };
}
