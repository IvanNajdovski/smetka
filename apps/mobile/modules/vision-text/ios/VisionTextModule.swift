import ExpoModulesCore
import ImageIO
import Vision

struct VisionFrameRecord: Record {
  @Field var left: Double = 0
  @Field var top: Double = 0
  @Field var right: Double = 0
  @Field var bottom: Double = 0
}

struct VisionLineRecord: Record {
  @Field var text: String = ""
  @Field var frame: VisionFrameRecord = VisionFrameRecord()
}

internal final class UnreadablePhotoException: Exception {
  override var reason: String {
    "The photo could not be opened"
  }
}

public class VisionTextModule: Module {
  public func definition() -> ModuleDefinition {
    Name("VisionText")

    // runs off the main thread, like every AsyncFunction
    AsyncFunction("recognizeLines") { (url: URL) -> [VisionLineRecord] in
      guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
        let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
      else {
        throw UnreadablePhotoException()
      }
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
      let rawOrientation = (properties?[kCGImagePropertyOrientation] as? NSNumber)?.uint32Value ?? 1
      let orientation = CGImagePropertyOrientation(rawValue: rawOrientation) ?? .up

      // 5 to 8 are the quarter turns: upright, the sides are swapped
      let isTurned = orientation.rawValue >= 5
      let width = Double(isTurned ? image.height : image.width)
      let height = Double(isTurned ? image.width : image.height)

      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      // product names and codes aren't dictionary words
      request.usesLanguageCorrection = false
      // no Macedonian model: Russian and Ukrainian read its Cyrillic, English the Latin names
      let supported = try request.supportedRecognitionLanguages()
      let wanted = ["ru-RU", "uk-UA", "en-US"].filter { supported.contains($0) }
      if !wanted.isEmpty {
        request.recognitionLanguages = wanted
      }

      try VNImageRequestHandler(cgImage: image, orientation: orientation, options: [:]).perform([request])

      return (request.results ?? []).compactMap { observation in
        guard let text = observation.topCandidates(1).first?.string else {
          return nil
        }
        // Vision counts 0 to 1 from the bottom left; the app wants pixels from the top left
        let box = observation.boundingBox
        var frame = VisionFrameRecord()
        frame.left = Double(box.minX) * width
        frame.right = Double(box.maxX) * width
        frame.top = (1 - Double(box.maxY)) * height
        frame.bottom = (1 - Double(box.minY)) * height
        var line = VisionLineRecord()
        line.text = text
        line.frame = frame
        return line
      }
    }
  }
}
