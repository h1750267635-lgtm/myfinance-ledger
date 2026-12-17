#!/usr/bin/env bash
# 在 macOS 上首次初始化 iOS 工程（在项目根目录执行：bash scripts/ios-mac-setup.sh）
# 前提：已安装 Xcode（含命令行工具）、Node 20+、CocoaPods；iPhone 已用数据线或同一 Wi-Fi 连接。
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== 环境检查 =="
command -v node >/dev/null || { echo "缺少 node（需要 Node 22.13+，RN 0.89 要求）"; exit 1; }
node -v; npm -v
command -v pod >/dev/null || { echo "缺少 CocoaPods：sudo gem install cocoapods（或 brew install cocoapods）"; exit 1; }
pod --version
xcodebuild -version || true

echo "== 安装 JS 依赖（会自动执行 patch-package，应用 patches/ 下的 3 个补丁） =="
npm install

echo "== 安装 CocoaPods 依赖（生成 MyFinanceLedger.xcworkspace） =="
(cd ios && pod install)

echo ""
echo "== 完成。接下来 =="
echo "1) 打开 workspace（注意不是 .xcodeproj）：  open ios/MyFinanceLedger.xcworkspace"
echo "2) 按 README 的 iOS 章节操作：Signing 选免费个人 Team、连 iPhone、Run"
