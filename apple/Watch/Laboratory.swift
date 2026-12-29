import SwiftUI

struct Laboratory: View {
    @EnvironmentObject var r: Recorder
    @EnvironmentObject var link: LinkManager
    @State var sport = Sport.ski
    @State var deleting: URL?
    var body: some View {
        List {
            Picker("实验类型",selection:$sport) { ForEach(Sport.allCases,id:\.self) { Text($0.title).tag($0) } }
            NavigationLink("配置并录制") { Setup(sport:sport,o:Options(lab:true)) }
            Text("仅记录正常、自愿的动作。请勿刻意摔落。原始数据仅存本机。")
            Text("健康 · "+r.health.permission)
            ForEach(r.sensors.capabilities,id:\.self) { Text($0) }
            ForEach(link.labs,id:\.self) { url in
                let w = link.visible.first { $0.id.uuidString == url.deletingPathExtension().lastPathComponent }
                Text((w?.sport.title ?? "实验") + " · " + (w?.localDate ?? ""))
                Text(clock(w?.active ?? 0)+" · \(((try? url.resourceValues(forKeys:[.fileSizeKey]).fileSize) ?? 0)/1024) 千字节")
                Button("传到手机") { link.sendLab(url) }
                Button("删除实验文件",role:.destructive) { deleting = url }
            }
            Text(link.message)
        }.confirmationDialog("永久删除实验文件？",isPresented:Binding(get:{deleting != nil},set:{if !$0 {deleting = nil}}),presenting:deleting) { url in
            Button("删除",role:.destructive) { link.removeLab(url) }
        }
    }
}

struct Experiment: View {
    let w: Workout
    @EnvironmentObject var r: Recorder
    @State var label = "静止"
    @State var markers = 0
    var labels: [String] {
        switch w.sport {
        case .ski: ["静止","步行","缆车上行","下滑","排队","休息"]
        case .climb: ["静止","抬手","开始尝试","向上攀爬","横移","悬挂","完攀","主动下来","未完成","步行"]
        case .golf: ["静止","准备","试挥","击球","木杆","铁杆","挖起杆","推杆","步行","捡球","取杆"]
        case .strength: ["静止","卧推","深蹲","硬拉","弯举","肩推","休息"]
        }
    }
    var body: some View {
        Text("实验录制中").foregroundStyle(.red)
        choices("事件",$label,labels)
        Button("标记 · \(markers)") { r.sensors.mark(label); markers += 1 }
        Button("停止并回顾") { r.review() }
        Text("\(r.sensors.bytes/1024) 千字节")
        ForEach([Sample.Kind.motion,.acceleration,.gyro,.altitude,.absolute,.gps,.heart],id:\.self) { key in
            if let s = r.live.latest[key], let rate = r.live.rates[key] {
                VStack(alignment:.leading) {
                    Text(names[key] ?? "采样").bold()
                    Text(number(rate.hz," 赫兹")+" · 疑缺 \(rate.missing)")
                    Text(s.values.map { String(format:"%.4f",$0) }.joined(separator:"  "))
                }.font(.caption2)
            }
        }
    }
    let names: [Sample.Kind:String] = [.motion:"用户加速度、转速、重力、姿态",.acceleration:"加速度",.gyro:"陀螺仪",.altitude:"相对高度、气压",.absolute:"绝对高度、误差",.gps:"经纬度、水平和垂直误差、速度、高度",.heart:"心率"]
}
