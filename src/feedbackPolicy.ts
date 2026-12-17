// 记账成功后的「反馈方式」统一策略（纯函数，便于单测）
// 规则（需求 4）：
//  - 用户在界面手动记账（首页表单）→ 只给轻量 Toast，不弹系统通知、不弹灵动岛成功卡、不触发 Live Activity；
//  - 应用内「截图记账」（免二次确认自动落账）→ 只用应用内灵动岛成功卡（不再二次确认），不发系统通知；
//  - 后台无感记账（Android 截屏监听 / iOS 快捷指令 URL 导入）→ 系统通知（Android 通知栏）/ Live Activity（iOS），
//    回到 App 时才用应用内灵动岛补提示。

export type RecordSource = 'manual' | 'inapp-screenshot' | 'seamless';

export interface FeedbackPlan {
  /** 系统通知（Android：NotificationManager 通知栏；iOS：Live Activity 灵动岛） */
  systemNotification: boolean;
  /** iOS 实时活动 / 灵动岛 Live Activity */
  liveActivity: boolean;
  /** 应用内悬浮的灵动岛成功卡（DynamicIsland.showIslandSuccess） */
  island: boolean;
  /** 轻量 Toast（AppToast.showToast） */
  toast: boolean;
}

const PLANS: Record<RecordSource, FeedbackPlan> = {
  manual: { systemNotification: false, liveActivity: false, island: false, toast: true },
  'inapp-screenshot': { systemNotification: false, liveActivity: false, island: true, toast: false },
  seamless: { systemNotification: true, liveActivity: true, island: false, toast: false },
};

export function feedbackFor(source: RecordSource): FeedbackPlan {
  return { ...PLANS[source] };
}
