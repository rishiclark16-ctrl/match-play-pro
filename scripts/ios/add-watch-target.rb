# Adds (or updates) the MATCH Apple Watch app in ios/App/App.xcodeproj:
#   - target "MatchWatch": a watchOS 10 SwiftUI app (dev.matchgolf.app.watchkitapp),
#     compiled from ios/App/MatchWatch/App/*.swift + Core/*.swift, with its own icon;
#   - embeds it in the iPhone app ("Embed Watch Content"), so every App build and
#     TestFlight archive carries the watch app;
#   - adds WatchBridgePlugin.swift to the iPhone app;
#   - a shared "MatchWatch" scheme for building/running the watch app on its own;
#   - copies MARKETING_VERSION / CURRENT_PROJECT_VERSION from App (Apple requires the
#     watch app's version and build to match the iPhone app's).
#
# Idempotent: run it again after adding Swift files or bumping the version.
#   gem install xcodeproj && ruby scripts/ios/add-watch-target.rb
#   ruby scripts/ios/add-watch-target.rb --check   # exit 1 if the project is out of step (CI)
require 'xcodeproj'

ROOT = File.expand_path('../..', __dir__)
PROJECT_PATH = File.join(ROOT, 'ios/App/App.xcodeproj')
WATCH_DIR = File.join(ROOT, 'ios/App/MatchWatch')
TARGET = 'MatchWatch'
BUNDLE_ID = 'dev.matchgolf.app.watchkitapp'
COMPANION_ID = 'dev.matchgolf.app'
TEAM = 'YPMSN56J9D'
WATCHOS = '10.0'
CHECK = ARGV.include?('--check')

project = Xcodeproj::Project.open(PROJECT_PATH)
app = project.targets.find { |t| t.name == 'App' } or abort('App target not found')
problems = []

# ── Groups and files ──────────────────────────────────────────────────────────
def group_for(parent, name, path)
  parent.children.find { |c| c.isa == 'PBXGroup' && c.display_name == name } ||
    parent.new_group(name, path)
end

def file_ref(group, file_name)
  group.files.find { |f| f.path == file_name } || group.new_reference(file_name)
end

watch_group = group_for(project.main_group, TARGET, 'MatchWatch')
app_group = group_for(watch_group, 'App', 'App')
core_group = group_for(watch_group, 'Core', 'Core')

swift = lambda do |dir|
  Dir.children(File.join(WATCH_DIR, dir)).select { |f| f.end_with?('.swift') }.sort
end
app_files = swift.call('App').map { |f| file_ref(app_group, f) }
core_files = swift.call('Core').map { |f| file_ref(core_group, f) }
assets = watch_group.files.find { |f| f.path == 'Assets.xcassets' } || watch_group.new_reference('Assets.xcassets')

# ── Target ────────────────────────────────────────────────────────────────────
watch = project.targets.find { |t| t.name == TARGET }
if watch.nil?
  problems << "no #{TARGET} target"
  watch = project.new_target(:application, TARGET, :watchos, WATCHOS, project.products_group, :swift)
end

wanted_sources = (app_files + core_files)
existing = watch.source_build_phase.files_references
(wanted_sources - existing).each do |ref|
  problems << "#{ref.path} not compiled into #{TARGET}"
  watch.source_build_phase.add_file_reference(ref, true)
end
(existing - wanted_sources).compact.each do |ref|
  problems << "#{ref.path} compiled into #{TARGET} but no longer on disk"
  watch.source_build_phase.remove_file_reference(ref)
end
unless watch.resources_build_phase.files_references.include?(assets)
  problems << 'watch Assets.xcassets not in resources'
  watch.resources_build_phase.add_file_reference(assets, true)
end

app_settings = app.build_configurations.first.build_settings
watch_settings = {
  'PRODUCT_BUNDLE_IDENTIFIER' => BUNDLE_ID,
  'PRODUCT_NAME' => '$(TARGET_NAME)',
  'INFOPLIST_KEY_CFBundleDisplayName' => 'MATCH',
  'INFOPLIST_KEY_WKCompanionAppBundleIdentifier' => COMPANION_ID,
  # The watch signs in through the phone, so it needs the iPhone app.
  'INFOPLIST_KEY_WKRunsIndependentlyOfCompanionApp' => 'NO',
  'INFOPLIST_KEY_UISupportedInterfaceOrientations' => 'UIInterfaceOrientationPortrait UIInterfaceOrientationPortraitUpsideDown',
  'GENERATE_INFOPLIST_FILE' => 'YES',
  'ASSETCATALOG_COMPILER_APPICON_NAME' => 'AppIcon',
  'SDKROOT' => 'watchos',
  'TARGETED_DEVICE_FAMILY' => '4',
  'WATCHOS_DEPLOYMENT_TARGET' => WATCHOS,
  'SKIP_INSTALL' => 'YES',
  'SWIFT_VERSION' => '5.0',
  'SWIFT_EMIT_LOC_STRINGS' => 'YES',
  'ENABLE_PREVIEWS' => 'YES',
  'DEVELOPMENT_TEAM' => TEAM,
  'CODE_SIGN_STYLE' => 'Automatic',
  'LD_RUNPATH_SEARCH_PATHS' => ['$(inherited)', '@executable_path/Frameworks'],
  'MARKETING_VERSION' => app_settings['MARKETING_VERSION'],
  'CURRENT_PROJECT_VERSION' => app_settings['CURRENT_PROJECT_VERSION'],
}
# Set by the xcodeproj template, but there's no AccentColor asset (the views set their tint).
UNWANTED = %w[ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME].freeze
watch.build_configurations.each do |config|
  UNWANTED.each do |key|
    next unless config.build_settings.key?(key)
    problems << "#{TARGET} #{config.name} has #{key}"
    config.build_settings.delete(key)
  end
  watch_settings.each do |key, value|
    next if config.build_settings[key] == value
    problems << "#{TARGET} #{config.name} #{key} = #{config.build_settings[key].inspect}, want #{value.inspect}"
    config.build_settings[key] = value
  end
end

attrs = project.root_object.attributes['TargetAttributes'] ||= {}
attrs[watch.uuid] ||= {}
if attrs[watch.uuid]['DevelopmentTeam'] != TEAM
  attrs[watch.uuid].merge!('CreatedOnToolsVersion' => '16.0', 'DevelopmentTeam' => TEAM, 'ProvisioningStyle' => 'Automatic')
end

# ── Embed in the iPhone app ───────────────────────────────────────────────────
unless app.dependencies.any? { |d| d.target == watch }
  problems << 'App does not depend on MatchWatch'
  app.add_dependency(watch)
end
embed = app.copy_files_build_phases.find { |p| p.name == 'Embed Watch Content' }
if embed.nil?
  problems << 'no Embed Watch Content phase'
  embed = app.new_copy_files_build_phase('Embed Watch Content')
  embed.dst_subfolder_spec = '16' # products directory
  embed.dst_path = '$(CONTENTS_FOLDER_PATH)/Watch'
end
unless embed.files_references.include?(watch.product_reference)
  problems << 'watch app not embedded'
  build_file = embed.add_file_reference(watch.product_reference, true)
  build_file.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
end

# ── iPhone side of WatchConnectivity ──────────────────────────────────────────
phone_group = project.main_group.children.find { |c| c.display_name == 'App' && c.isa == 'PBXGroup' } or abort('App group not found')
bridge = file_ref(phone_group, 'WatchBridgePlugin.swift')
unless app.source_build_phase.files_references.include?(bridge)
  problems << 'WatchBridgePlugin.swift not in App'
  app.source_build_phase.add_file_reference(bridge, true)
end

# ── Shared scheme ─────────────────────────────────────────────────────────────
scheme_path = File.join(Xcodeproj::XCScheme.shared_data_dir(PROJECT_PATH), "#{TARGET}.xcscheme")
unless File.exist?(scheme_path)
  problems << 'no MatchWatch scheme'
  unless CHECK
    scheme = Xcodeproj::XCScheme.new
    scheme.configure_with_targets(watch, nil, launch_target: true)
    scheme.save_as(PROJECT_PATH, TARGET, true)
  end
end

if CHECK
  if problems.empty?
    puts 'MatchWatch target is in step with ios/App/MatchWatch and the App version'
  else
    warn "ios/App/App.xcodeproj is out of step with the watch app:\n  - #{problems.join("\n  - ")}\nRun: ruby scripts/ios/add-watch-target.rb"
    exit 1
  end
else
  project.save
  puts problems.empty? ? 'Already up to date' : "Updated:\n  - #{problems.join("\n  - ")}"
end
