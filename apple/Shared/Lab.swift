import Foundation
import CryptoKit

struct Sample: Codable {
    enum Kind: String, Codable { case motion, acceleration, gyro, altitude, absolute, gps, heart, marker, info }
    var t: Double, kind: Kind, values: [Double], label: String?
    init(_ t: Double, _ kind: Kind, _ values: [Double] = [], _ label: String? = nil) {
        self.t = t; self.kind = kind; self.values = values; self.label = label
    }
}
struct Rate {
    var last: Double?, start: Double?, count = 0, missing = 0, interval: Double?
    var hz: Double? {
        guard let start, let last, last > start else { return nil }
        return Double(count - 1)/(last - start)
    }
    mutating func take(_ t: Double) {
        if let last {
            let gap = t - last
            guard gap > 0 else { return }
            if let dt = interval, gap > 1.8*dt { missing += max(0,Int((gap/dt).rounded())-1) }
            else { interval = 0.9*(interval ?? gap) + 0.1*gap }
        }
        if start == nil { start = t }
        last = t; count += 1
    }
}

// Frames are independently verifiable. A truncated last frame never invalidates earlier frames.
final class LabWriter {
    private let file: FileHandle
    private var pending = [Sample]()
    private(set) var bytes: UInt64 = 0
    init(_ url: URL) throws {
        if !FileManager.default.fileExists(atPath: url.path) {
            try Data("BQS1".utf8).write(to: url, options: .withoutOverwriting)
        }
        file = try FileHandle(forWritingTo: url)
        bytes = try file.seekToEnd()
    }
    func append(_ s: Sample) throws {
        pending.append(s)
        if pending.count >= 256 || s.kind == .marker { try flush() }
    }
    func flush() throws {
        guard !pending.isEmpty else { return }
        let encoder = PropertyListEncoder()
        encoder.outputFormat = .binary
        let payload = try encoder.encode(pending)
        var size = UInt32(payload.count).littleEndian
        var frame = withUnsafeBytes(of: &size) { Data($0) }
        frame.append(contentsOf: SHA256.hash(data: payload))
        frame.append(payload)
        try file.write(contentsOf: frame)
        bytes += UInt64(frame.count)
        pending.removeAll(keepingCapacity: true)
    }
    func close() throws { try flush(); try file.synchronize(); try file.close() }
}
enum Lab {
    static func scan(_ url: URL, consume: (Sample) throws -> Void) throws {
        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        let corrupt = CocoaError(.fileReadCorruptFile)
        guard try file.read(upToCount: 4) == Data("BQS1".utf8) else { throw corrupt }
        while let header = try file.read(upToCount: 36), !header.isEmpty {
            guard header.count == 36 else { throw corrupt }
            let n = Int(header.withUnsafeBytes { $0.loadUnaligned(as: UInt32.self).littleEndian })
            guard n > 0, n < 1_000_000, let data = try file.read(upToCount: n), data.count == n,
                  Data(SHA256.hash(data: data)) == header.suffix(32) else { throw corrupt }
            for s in try PropertyListDecoder().decode([Sample].self, from: data) { try consume(s) }
        }
    }
    static func export(_ url: URL, csv: Bool) throws -> URL {
        let out = FileManager.default.temporaryDirectory.appendingPathComponent(url.deletingPathExtension().lastPathComponent + (csv ? ".csv" : ".jsonl"))
        try Data((csv ? "unix_s,kind,label,values\n" : "").utf8).write(to: out)
        let handle = try FileHandle(forWritingTo: out)
        defer { try? handle.close() }
        try handle.seekToEnd()
        let encoder = JSONEncoder()
        var chunk = Data()
        try scan(url) { sample in
            if csv {
                let label = (sample.label ?? "").replacingOccurrences(of: "\"", with: "\"\"")
                let values = sample.values.map { String($0) }.joined(separator: " ")
                chunk.append(Data("\(sample.t),\(sample.kind.rawValue),\"\(label)\",\"\(values)\"".utf8))
            } else { chunk.append(try encoder.encode(sample)) }
            chunk.append(10)
            if chunk.count >= 65536 { try handle.write(contentsOf: chunk); chunk.removeAll(keepingCapacity: true) }
        }
        try handle.write(contentsOf: chunk)
        return out
    }
}
