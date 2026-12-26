import AppKit

let output = CommandLine.arguments.dropFirst().first ?? "docs/icons"

func color(_ red: CGFloat, _ green: CGFloat, _ blue: CGFloat) -> NSColor {
    NSColor(srgbRed: red, green: green, blue: blue, alpha: 1)
}

let face = color(0.99, 0.97, 0.91)
let ink = color(0.63, 0.16, 0.24)
let gold = color(0.89, 0.63, 0.30)
let deep = color(0.10, 0.24, 0.17)
let green = color(0.24, 0.44, 0.30)

func polygon(_ points: [(CGFloat, CGFloat)], fill: NSColor) {
    let path = NSBezierPath()
    for (index, point) in points.enumerated() {
        let p = NSPoint(x: point.0, y: point.1)
        if index == 0 { path.move(to: p) } else { path.line(to: p) }
    }
    path.close()
    fill.setFill()
    path.fill()
}

func heart(x: CGFloat, y: CGFloat, size: CGFloat) {
    let path = NSBezierPath()
    path.move(to: NSPoint(x: x, y: y - 0.46 * size))
    path.curve(to: NSPoint(x: x, y: y + 0.18 * size),
               controlPoint1: NSPoint(x: x - size, y: y + 0.19 * size),
               controlPoint2: NSPoint(x: x - 0.38 * size, y: y + 0.69 * size))
    path.curve(to: NSPoint(x: x, y: y - 0.46 * size),
               controlPoint1: NSPoint(x: x + 0.38 * size, y: y + 0.69 * size),
               controlPoint2: NSPoint(x: x + size, y: y + 0.19 * size))
    path.close()
    ink.setFill()
    path.fill()
}

func rank(x: CGFloat, y: CGFloat) {
    let attributes: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: 45, weight: .heavy), .foregroundColor: ink
    ]
    ("K" as NSString).draw(at: NSPoint(x: x, y: y), withAttributes: attributes)
}

for size in [32, 180, 192, 512] {
    guard let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
        bytesPerRow: 0, bitsPerPixel: 0),
        let graphics = NSGraphicsContext(bitmapImageRep: bitmap) else { fatalError("PNG context") }
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = graphics
    let ctx = graphics.cgContext
    ctx.scaleBy(x: CGFloat(size) / 512, y: CGFloat(size) / 512)
    NSGradient(starting: green, ending: deep)?.draw(in: NSRect(x: 0, y: 0, width: 512, height: 512), angle: -50)
    ctx.translateBy(x: 256, y: 256)
    ctx.rotate(by: -.pi / 9)
    let card = NSBezierPath(roundedRect: NSRect(x: -105, y: -154, width: 210, height: 308), xRadius: 18, yRadius: 18)
    NSGraphicsContext.saveGraphicsState()
    let shadow = NSShadow()
    shadow.shadowOffset = NSSize(width: -5, height: -8)
    shadow.shadowBlurRadius = 13
    shadow.shadowColor = NSColor.black.withAlphaComponent(0.25)
    shadow.set()
    face.setFill()
    card.fill()
    NSGraphicsContext.restoreGraphicsState()

    rank(x: -86, y: 83)
    heart(x: -70, y: 76, size: 23)
    NSGraphicsContext.saveGraphicsState()
    ctx.rotate(by: .pi)
    rank(x: -86, y: 83)
    heart(x: -70, y: 76, size: 23)
    NSGraphicsContext.restoreGraphicsState()

    polygon([(-58, 25), (-67, 82), (-31, 57), (0, 94), (31, 57), (67, 82), (58, 25)], fill: gold)
    NSBezierPath(roundedRect: NSRect(x: -57, y: 16, width: 114, height: 8), xRadius: 3, yRadius: 3).fill()
    heart(x: 0, y: -37, size: 95)
    NSGraphicsContext.restoreGraphicsState()
    guard let png = bitmap.representation(using: .png, properties: [:]) else { fatalError("PNG encoding") }
    try png.write(to: URL(fileURLWithPath: "\(output)/kokan-\(size).png"))
}
