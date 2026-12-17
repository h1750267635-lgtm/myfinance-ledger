# 把 iOS 原生模块的 Swift/ObjC 文件加入主 target（幂等，只在 Mac 上执行；xcodeproj gem 由 CocoaPods 一起装好）
# 用法：WITH_SHORTCUT=1 ruby scripts/ios-add-native-files.rb
#   - 始终加入：ReceiptStoreModule.swift / ReceiptStoreModule.m（截图原图保存，账单详情里显示截图）
#   - WITH_SHORTCUT=1 时再加：LiveActivity/ProcessScreenshotIntent.swift（快捷指令动作「截图识别记账」→ 打开 myfinanceledger://）
#   - 不加入 LedgerLiveActivityModule* / LedgerLiveActivityWidget.swift（要系统灵动岛 / Live Activity 需要另建 Widget Extension target，先跳过）
require 'xcodeproj'

project_path = File.expand_path('../ios/MyFinanceLedger.xcodeproj', __dir__)
proj = Xcodeproj::Project.open(project_path)
target = proj.targets.find { |t| t.name == 'MyFinanceLedger' }
abort '[ios-add-native-files] 找不到主 target MyFinanceLedger' unless target
group = proj.main_group.groups.find { |g| g.path == 'MyFinanceLedger' } || proj.main_group

files = ['ReceiptStoreModule.swift', 'ReceiptStoreModule.m']
files << 'LiveActivity/ProcessScreenshotIntent.swift' if ENV['WITH_SHORTCUT'] == '1'

added = []
files.each do |rel|
  dir = File.dirname(rel)
  base = File.basename(rel)
  parent = group
  if dir != '.'
    parent = group.groups.find { |g| g.path == dir } || group.new_group(dir, dir)
  end
  ref = parent.files.find { |f| f.path == base } || parent.new_reference(base)
  unless target.source_build_phase.files_references.include?(ref)
    target.source_build_phase.add_file_reference(ref)
    added << rel
  end
end
proj.save
if added.empty?
  puts '[ios-add-native-files] 原生文件已在 target 中，无需改动'
else
  puts "[ios-add-native-files] 已加入主 target: #{added.join(', ')}"
end
