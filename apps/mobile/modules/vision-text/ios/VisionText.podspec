Pod::Spec.new do |s|
  s.name           = 'VisionText'
  s.version        = '1.0.0'
  s.summary        = 'Receipt text recognition with Apple Vision'
  s.description    = 'Reads the printed lines of a photo, with their positions, using Apple Vision'
  s.license        = 'UNLICENSED'
  s.author         = 'Smetka'
  s.homepage       = 'https://smetka.mk'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }

  s.source_files = '**/*.{h,m,swift}'
end
