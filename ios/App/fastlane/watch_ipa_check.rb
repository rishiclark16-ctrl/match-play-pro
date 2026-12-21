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
  def self.check(ipa, watch_bundle_id:)
    errors = []
    warnings = []
    return [["IPA not found at #{ipa.inspect}"], [], nil] unless ipa && File.file?(ipa)

    entries = list(ipa)
    app = plist(ipa, "#{APP_DIR}/Info.plist", entries)
    return [["#{APP_DIR}/Info.plist missing from the IPA"], [], nil] unless app

    watch = plist(ipa, "#{WATCH_APP}/Info.plist", entries)
    unless watch
      found = entries.grep(%r{\A#{Regexp.escape(WATCH_DIR)}/[^/]+\.app/Info\.plist\z}).map { |e| e.split("/")[3] }
      errors << "#{WATCH_APP} is not in the IPA (Watch folder has: #{found.empty? ? 'nothing' : found.join(', ')}). " \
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
    errors << "#{WATCH_APP} is not signed (no _CodeSignature/CodeResources)" unless entries.include?("#{WATCH_APP}/_CodeSignature/CodeResources")
    warnings << "#{WATCH_APP} has no embedded.mobileprovision" unless entries.include?("#{WATCH_APP}/embedded.mobileprovision")
    warnings << "#{WATCH_APP} has no Assets.car (compiled app icon)" unless entries.include?("#{WATCH_APP}/Assets.car")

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
  errors, warnings, summary = WatchIpaCheck.check(ARGV[0], watch_bundle_id: ARGV[1] || "dev.matchgolf.app.watchkitapp")
  warnings.each { |w| warn "warning: #{w}" }
  errors.each { |e| warn "error: #{e}" }
  puts summary if summary
  exit(errors.empty? ? 0 : 1)
end
