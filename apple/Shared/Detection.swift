import Foundation

struct SkiDetector {
    struct Thresholds {
        var minDrop = 12.0, window = 8.0, stop = 55.0, minSlope = 0.55, maxGap = 6.0
    }
    var limits = Thresholds()
    private var points = [(t: Double, h: Double)]()
    private var peak: (t: Double,h: Double)?, bottom: (t: Double,h: Double)?
    private var climbingFrom: Double?
    var state = "信号不足", downhill = 0.0, lift = 0.0, rest = 0.0, ascent = 0.0
    var drop: Double? { guard let peak, let bottom else { return nil }; return peak.h - bottom.h }
    var time: Double? { guard let peak, let bottom else { return nil }; return bottom.t - peak.t }
    mutating func end() -> Run? {
        defer { peak = nil; bottom = nil; points.removeAll(); state = "信号不足"; climbingFrom = nil }
        guard let peak, let bottom, let drop, drop >= limits.minDrop else { return nil }
        return Run(start: peak.t, end: bottom.t, level: .unknown, descent: drop, origin: .estimated, confirmed: false)
    }
    mutating func take(_ t: Double, _ height: Double, speed: Double?) -> Run? {
        guard height.isFinite else { return nil }
        let dt = t - (points.last?.t ?? t - 1)
        guard dt > 0 else { return nil }
        if dt > limits.maxGap {
            let result = end()
            points = [(t,height)]
            return result
        }
        if let last = points.last, abs(height - last.h) > max(10,dt*18) { return nil }
        let h = (points.last?.h ?? height)*0.25 + height*0.75
        points.append((t,h))
        points.removeAll { $0.t < t - limits.window }
        guard let base = points.first, t - base.t >= 4 else { return nil }
        let velocity = (h - base.h)/(t-base.t)
        if velocity < -limits.minSlope && (speed == nil || speed! > 2 || velocity < -1.4) {
            if peak == nil { peak = points.max { $0.h < $1.h } }
            if h < (bottom?.h ?? .infinity) { bottom = (t,h) }
            state = "下滑中"; downhill += dt; climbingFrom = nil
        } else if velocity > limits.minSlope {
            if let bottom, h - bottom.h > 6 { return end() }
            if climbingFrom == nil { climbingFrom = base.h }
            if let last = climbingFrom, h > last { ascent += h-last; climbingFrom = h }
            state = "疑似缆车"; lift += dt
        } else {
            state = (speed ?? 0) > 1 ? "移动中" : "停留"
            if state == "停留" { rest += dt }
        }
        if let bottom, t - bottom.t > limits.stop { return end() }
        return nil
    }
}

struct ClimbDetector {
    private var recent = [Double](), base: Double?, peak: Double?, last: Double?
    private var rising = 0, moving = 0, start: Double?, motionTime = -Double.infinity
    var hint = "等待稳定", valid = true
    var height: Double? {
        guard valid, let peak, let base, peak-base >= 1.2, rising >= 3, moving >= 2 else { return nil }
        return peak - base
    }
    mutating func motion(_ t: Double, _ a: Double) { if a > 0.12 { motionTime = t } }
    mutating func begin(_ t: Double) {
        start = t; rising = 0; moving = 0; valid = true
        base = (recent.max() ?? 0) - (recent.min() ?? 0) < 0.6 && recent.count >= 3 ? recent.mean : nil
        peak = base; hint = "尝试中"
    }
    mutating func take(_ t: Double, _ h: Double) {
        guard h.isFinite, t > (last ?? -Double.infinity) else { return }
        if let last, t - last > 5 { valid = false; recent.removeAll() }
        last = t
        recent.append(h)
        recent = Array(recent.suffix(4))
        guard let start else {
            if recent.count >= 3 { hint = h - recent[0] > 0.9 && abs(t-motionTime)<2 ? "可能起攀" : "准备就绪" }
            return
        }
        guard let base, let p = peak, t-start < 240 else { valid = false; return }
        let filtered = recent.suffix(2).reduce(0,+)/Double(min(2,recent.count))
        if filtered > p + 0.08 { rising += 1; peak = filtered }
        if abs(t-motionTime) < 1.5 { moving += 1 }
        if filtered - base > 9 { valid = false }
        if p - filtered > 1 && moving >= 2 {
            hint = abs(t-motionTime) < 1.5 && p-h > 1.6 ? "可能掉落，请确认" : "下降中，请确认"
        } else { hint = filtered - base > 0.7 ? "攀爬中" : "尝试中" }
    }
}

struct SwingDetector {
    private struct Point {
        let t: Double, x: Double, y: Double, z: Double, a: Double
        var speed: Double { sqrt(x*x+y*y+z*z) }
        func dot(_ p: Self) -> Double { x*p.x+y*p.y+z*p.z }
    }
    private var buffer = [Point](), lastEvent = -Double.infinity
    mutating func take(_ s: Sample, club: String) -> Swing? {
        guard s.kind == .motion, s.values.count >= 6 else { return nil }
        let v = s.values
        let p = Point(t:s.t,x:v[3],y:v[4],z:v[5],a:sqrt(v[0]*v[0]+v[1]*v[1]+v[2]*v[2]))
        if let last = buffer.last {
            guard p.t > last.t else { return nil }
            if p.t-last.t > 0.09 { buffer.removeAll() }
        }
        buffer.append(p)
        buffer.removeAll { p.t-$0.t > 2.4 }
        guard p.t-lastEvent > 1.4, p.speed < 3, buffer.count >= 15,
              let hit = buffer.max(by: { $0.speed < $1.speed }), hit.speed >= 6,
              (0.12...0.6).contains(p.t-hit.t),
              let reverse = buffer.last(where: { $0.t < hit.t && $0.dot(hit) < -0.4*hit.speed }),
              let begin = buffer.first(where: { $0.t < reverse.t && $0.dot(hit) < -1.2*hit.speed }),
              reverse.t-begin.t > 0.18, hit.t-reverse.t < 0.65 else { return nil }
        let back = reverse.t-begin.t, down = hit.t-reverse.t
        let credible = (0.32...1.6).contains(back) && (0.09...0.55).contains(down)
        lastEvent = hit.t
        let peak = buffer.map(\.a).max()
        buffer.removeAll()
        return Swing(time: hit.t, club: club, status: .pending, back: credible ? back : nil,
                     down: credible ? down : nil, rotation: hit.speed, acceleration: peak)
    }
}

struct Analysis {
    var ski = SkiDetector(), climb = ClimbDetector(), golf = SwingDetector()
    var latest = [Sample.Kind:Sample](), rates = [Sample.Kind:Rate]()
    var suggestions = [Run](), candidates = [Swing]()
    var distance: Double?, fastest: Double?, speed: Double?
    mutating func feed(_ s: Sample, sport: Sport, club: String) {
        defer { latest[s.kind] = s }
        rates[s.kind,default:Rate()].take(s.t)
        switch s.kind {
        case .gps where s.values.count >= 6:
            let v = s.values
            guard (0...30).contains(v[2]) else { speed = nil; return }
            speed = (0...50).contains(v[4]) ? v[4] : nil
            if let speed { fastest = max(fastest ?? 0,speed) }
            if let old = latest[.gps], old.values.count >= 6, (0...30).contains(old.values[2]) {
                let dt = s.t-old.t
                let delta = hypot(v[0]-old.values[0], (v[1]-old.values[1])*cos(v[0]*Double.pi/180))*111195
                if dt > 0 && dt < 30 && delta/dt < 50 && delta > 2 { distance = (distance ?? 0)+delta }
            }
        case .altitude where !s.values.isEmpty:
            if sport == .ski {
                let reliableSpeed = abs(s.t - (latest[.gps]?.t ?? -.infinity)) < 5 ? speed : nil
                if let run = ski.take(s.t,s.values[0],speed: reliableSpeed) { suggestions.append(run) }
            }
            if sport == .climb { climb.take(s.t,s.values[0]) }
        case .motion where s.values.count >= 6:
            if sport == .climb { climb.motion(s.t,sqrt(s.values.prefix(3).reduce(0) { $0+$1*$1 })) }
            if sport == .golf, let swing = golf.take(s,club: club) { candidates.append(swing) }
        default: break
        }
    }
    static func replay(_ url: URL, sport: Sport) throws -> Analysis {
        var a = Analysis()
        try Lab.scan(url) { s in
            if s.kind == .marker && s.label == "开始尝试" { a.climb.begin(s.t) }
            a.feed(s,sport:sport,club:"未知球杆")
        }
        if let run = a.ski.end() { a.suggestions.append(run) }
        return a
    }
}
