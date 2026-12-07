// B-roll 클립 창고: faces in each clip strip, found on this Mac (Apple Vision, no upload). A clip with a face stays on the computer that
// keeps the videos and never reaches the OS (family videos, other people). usage: swift faces.swift strip1.jpg strip2.jpg …
// Prints one line per image: <faces> <largest face height, 0~1 of the frame> <path>
import Foundation
import Vision

for path in CommandLine.arguments.dropFirst() {
  let request = VNDetectFaceRectanglesRequest()
  let handler = VNImageRequestHandler(url: URL(fileURLWithPath: path), options: [:])
  do {
    try handler.perform([request])
    let found = (request.results ?? []).filter { $0.confidence >= 0.6 }
    let top = found.map { Double($0.boundingBox.height) }.max() ?? 0
    print("\(found.count) \(String(format: "%.3f", top)) \(path)")
  } catch {
    print("-1 1.000 \(path)")
  }
}
