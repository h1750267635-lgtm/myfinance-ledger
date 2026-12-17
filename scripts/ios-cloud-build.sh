#!/usr/bin/env bash
# 在云 Mac / 任意 Mac 上：把 iOS 工程编译为「未签名 .ipa」——回到 Windows 后用 Sideloadly（免费 Apple ID）签名安装。
# 用法（在项目根目录）：bash scripts/ios-cloud-build.sh
# 可选环境变量：WITH_SHORTCUT=0 跳过快捷指令 App Intent（默认 1：把 ProcessScreenshotIntent.swift 也编进去）
#              如果 WITH_SHORTCUT=1 编译报错，重跑 WITH_SHORTCUT=0 bash scripts/ios-cloud-build.sh 先出基础包。
set -euo pipefail
cd "$(dirname "$0")/.."
export WITH_SHORTCUT="${WITH_SHORTCUT:-1}"

echo "== 1/5 环境检查 =="
command -v node >/dev/null || { echo "缺少 node（需要 Node 22.13+，建议 brew install node）"; exit 1; }
node -v; npm -v
command -v pod >/dev/null || { echo "缺少 CocoaPods：sudo gem install cocoapods（或 brew install cocoapods）"; exit 1; }
pod --version
xcodebuild -version
echo "NODE_BINARY=$(command -v node)"

echo "== 2/5 安装 JS 依赖（会自动执行 patch-package 应用 patches/ 下 3 个补丁） =="
npm install

echo "== 3/5 安装 CocoaPods 依赖（生成 ios/MyFinanceLedger.xcworkspace） =="
(cd ios && pod install)

echo "== 4/5 把 iOS 原生模块文件加入主 target（幂等；WITH_SHORTCUT=${WITH_SHORTCUT}） =="
ruby scripts/ios-add-native-files.rb

echo "== 5/5 未签名 Archive → .ipa =="
BUILD_DIR="$(pwd)/build-ios"
rm -rf "$BUILD_DIR"; mkdir -p "$BUILD_DIR"
set -o pipefail
xcodebuild \
  -workspace ios/MyFinanceLedger.xcworkspace \
  -scheme MyFinanceLedger \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -archivePath "$BUILD_DIR/MyFinanceLedger.xcarchive" \
  archive \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" CODE_SIGN_ENTITLEMENTS="" \
  2>&1 | tee "$BUILD_DIR/xcodebuild.log" | tail -40

APP_PATH="$BUILD_DIR/MyFinanceLedger.xcarchive/Products/Applications/MyFinanceLedger.app"
if [ ! -d "$APP_PATH" ]; then
  echo "没找到 $APP_PATH —— 构建失败，完整日志在 $BUILD_DIR/xcodebuild.log"
  exit 1
fi
rm -rf "$BUILD_DIR/Payload"; mkdir -p "$BUILD_DIR/Payload"
cp -R "$APP_PATH" "$BUILD_DIR/Payload/"
(cd "$BUILD_DIR" && zip -qry MyFinanceLedger-unsigned.ipa Payload)
echo ""
echo "== 完成 =="
ls -lh "$BUILD_DIR/MyFinanceLedger-unsigned.ipa"
shasum -a 256 "$BUILD_DIR/MyFinanceLedger-unsigned.ipa"
echo "把 build-ios/MyFinanceLedger-unsigned.ipa 下载回 Windows，用 Sideloadly + 免费 Apple ID 安装（见 README 的 iOS 章节）"
