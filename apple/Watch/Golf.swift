import SwiftUI

struct Golf: View {
    let w: Workout
    @EnvironmentObject var r: Recorder
    func balls(_ n: Int) {
        r.edit { w in
            for _ in 0..<n { w.swings.append(Swing(time:Date().seconds,club:w.options.club,status:.real)) }
        }
    }
    var body: some View {
        if w.options.round { Scorecard(w:w) }
        else {
            Text("\(w.balls) 球").font(.title2.bold()).foregroundStyle(.mint)
            HStack { Button("＋1") { balls(1) }; Button("＋10") { balls(10) } }
        }
        if let s = w.swings.last(where:{$0.status == .pending}) {
            Text("待确认 · 节奏 " + number(s.tempo))
            Text("上杆 " + number(s.back," 秒") + " 下杆 " + number(s.down," 秒")).font(.caption2)
            ForEach([Shot.real,.practice,.ignored],id:\.self) { status in
                Button(status.rawValue) { r.edit { w in
                    if let i = w.swings.firstIndex(where:{$0.id == s.id}) { w.swings[i].status = status }
                }}
            }
        }
        choices("球杆",r.binding(\.options.club,fallback:w.options.club),clubs)
        Text("平均节奏 " + number(w.swings.filter { $0.status != .ignored }.compactMap(\.tempo).mean))
        if !w.swings.isEmpty { Button("撤销最后一杆") { r.edit { _ = $0.swings.popLast() } } }
    }
}

struct Scorecard: View {
    let w: Workout
    @EnvironmentObject var r: Recorder
    @State var draft = 4.0
    @State var undo: Hole?
    @FocusState var focused: Bool
    var hole: Hole { w.card[w.holeIndex] }
    func change(_ op:(inout Hole)->Void) {
        undo = hole
        r.edit { w in op(&w.card[w.holeIndex]) }
    }
    func move(_ delta: Int) {
        focused = false; undo = nil
        r.edit { w in w.holeIndex = max(0,min(w.card.count-1,w.holeIndex+delta)) }
    }
    var body: some View {
        VStack {
            Text("第 \(hole.number) 洞 · 标准杆 \(hole.par.map(String.init) ?? "—")")
            Text("\(Int(draft)) 杆").font(.title.bold()).foregroundStyle(.mint)
                .focusable().focused($focused).digitalCrownRotation($draft,from:1,through:20,by:1,sensitivity:.low,isContinuous:false,isHapticFeedbackEnabled:true)
                .onTapGesture { focused = true }
            HStack {
                Button("－") { draft = max(1,draft-1) }
                Button("＋") { draft = min(20,draft+1) }
            }
            Button(hole.score == nil ? "确认杆数" : "更新杆数") { change { $0.score = Int(draft) } }.tint(.mint)
            Text("已记 " + (hole.score.map(String.init) ?? "—") + " · 合计 " + (w.score.map(String.init) ?? "—")).font(.caption)
            HStack {
                Button("上一洞") { move(-1) }.disabled(w.holeIndex == 0)
                Button("下一洞") { move(1) }.disabled(w.holeIndex == w.card.count-1)
            }
            if let par = hole.par {
                ForEach(-1...2,id:\.self) { delta in
                    Button(["小鸟","标准杆","柏忌","双柏忌"][delta+1]) { draft = Double(par+delta); change { $0.score = par+delta } }
                }
            }
            stat("标准杆",\.par,3...6)
            stat("推杆",\.putts,0...10)
            stat("罚杆",\.penalty,0...10)
            Picker("球道",selection:Binding(get:{hole.fairway},set:{ v in change { $0.fairway = v } })) {
                Text("未知").tag(Bool?.none); Text("命中").tag(true as Bool?); Text("未中").tag(false as Bool?)
            }
            if let undo { Button("撤销修改") { r.edit { w in w.card[w.holeIndex] = undo }; self.undo = nil } }
        }.onChange(of:hole.number,initial:true) { _,_ in draft = Double(hole.score ?? hole.par ?? 4) }
    }
    func stat(_ title:String,_ path:WritableKeyPath<Hole,Int?>,_ range:ClosedRange<Int>) -> some View {
        Picker(title,selection:Binding(get:{hole[keyPath:path]},set:{ v in change { $0[keyPath:path] = v } })) {
            Text("未知").tag(Int?.none)
            ForEach(range,id:\.self) { Text(String($0)).tag($0 as Int?) }
        }
    }
}
