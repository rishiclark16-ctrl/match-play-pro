# Checks an exported IPA before upload: the Apple Watch app must be embedded at
# Payload/App.app/Watch/MatchWatch.app with the iPhone app's version and build, and the
# Info.plist keys App Store Connect validates. Used by the ci_beta lane; also runs on
# its own:  ruby ios/App/fastlane/watch_ipa_check.rb build/MatchGolf.ipa
#
# Reads the IPA with `unzip` and the plists with CFPropertyList (a fastlane
# dependency), so it runs on Linux too.
require "cfpropertylist"
require "open3"

module WatchIpaCheck
  APP_DIR = "Payload/App.app".freeze
  WATCH_DIR = "#{APP_DIR}/Watch".freeze
  WATCH_APP = "#{WATCH_DIR}/MatchWatch.app".freeze
  VERSION_KEYS = %w[CFBundleShortVersionString CFBundleVersion].freeze

  # Returns [errors, warnings, summary]: errors block the upload.
  # app_dir: the iPhone app inside the IPA. Defaults to the Capacitor app's
  # Payload/App.app; the Expo build (native/fastlane) passes its own, e.g. Payload/MATCH.app.
  def self.check(ipa, watch_bundle_id:, app_dir: APP_DIR)
    watch_dir = "#{app_dir}/Watch"
    watch_app = "#{watch_dir}/MatchWatch.app"
    errors = []
    warnings = []
    return [["IPA not found at #{ipa.inspect}"], [], nil] unless ipa && File.file?(ipa)

    entries = list(ipa)
    app = plist(ipa, "#{app_dir}/Info.plist", entries)
    return [["#{app_dir}/Info.plist missing from the IPA"], [], nil] unless app

    watch = plist(ipa, "#{watch_app}/Info.plist", entries)
    unless watch
      found = entries.grep(%r{\A#{Regexp.escape(watch_dir)}/[^/]+\.app/Info\.plist\z}).map { |e| e.split("/")[3] }
      errors << "#{watch_app} is not in the IPA (Watch folder has: #{found.empty? ? 'nothing' : found.join(', ')}). " \
                "The App target must depend on MatchWatch and embed it (Embed Watch Content); run scripts/ios/add-watch-target.rb --check"
      return [errors, warnings, nil]
    end

    if watch["CFBundleIdentifier"] != watch_bundle_id
      errors << "watch CFBundleIdentifier is #{watch['CFBundleIdentifier'].inspect}, want #{watch_bundle_id.inspect}"
    end
    VERSION_KEYS.each do |key|
      next if watch[key].to_s == app[key].to_s && !app[key].to_s.empty?

      errors << "watch #{key} is #{watch[key].inspect} but the iPhone app's is #{app[key].inspect}; App Store Connect rejects a mismatch"
    end
    errors << "watch Info.plist has no WKApplication = true (App Store validation requires it)" unless watch["WKApplication"] == true
    if watch["WKCompanionAppBundleIdentifier"] != app["CFBundleIdentifier"]
      errors << "watch WKCompanionAppBundleIdentifier is #{watch['WKCompanionAppBundleIdentifier'].inspect}, " \
                "want the iPhone app's #{app['CFBundleIdentifier'].inspect}"
    end
    errors << "#{watch_app} is not signed (no _CodeSignature/CodeResources)" unless entries.include?("#{watch_app}/_CodeSignature/CodeResources")
    warnings << "#{watch_app} has no embedded.mobileprovision" unless entries.include?("#{watch_app}/embedded.mobileprovision")
    warnings << "#{watch_app} has no Assets.car (compiled app icon)" unless entries.include?("#{watch_app}/Assets.car")

    summary = "#{app['CFBundleIdentifier']} #{app['CFBundleShortVersionString']} (#{app['CFBundleVersion']}) embeds " \
              "#{watch['CFBundleIdentifier']} #{watch['CFBundleShortVersionString']} (#{watch['CFBundleVersion']})"
    [errors, warnings, summary]
  end

  def self.list(ipa)
    out, status = Open3.capture2("unzip", "-Z1", ipa)
    raise "unzip could not read #{ipa}" unless status.success?

    out.split("\n")
  end

  def self.plist(ipa, path, entries)
    return nil unless entries.include?(path)

    data, status = Open3.capture2("unzip", "-p", ipa, path, binmode: true)
    raise "unzip could not extract #{path}" unless status.success?

    CFPropertyList.native_types(CFPropertyList::List.new(data: data).value)
  end
end

if $PROGRAM_NAME == __FILE__
  errors, warnings, summary = WatchIpaCheck.check(ARGV[0], watch_bundle_id: ARGV[1] || "dev.matchgolf.app.watchkitapp",
                                                  app_dir: ARGV[2] || WatchIpaCheck::APP_DIR)
  warnings.each { |w| warn "warning: #{w}" }
  errors.each { |e| warn "error: #{e}" }
  puts summary if summary
  exit(errors.empty? ? 0 : 1)
end
