export type Period = 'states' | 'three'
export type Point = [number,number]
export type Route = [Point,Point,...Point[]]
export type Event = {
  year:number; title:string; text:string
  target:string; at:Point
  routes?:Route[]
  phase?:string
}
export const topics = {states:'春秋战国',three:'汉末三国'}

// Locations are approximate modern anchors. A route encodes the direction of
// the event, not the historical course of a road or the positions of troops.
const ying:Point=[112.18,30.43], chengdu:Point=[104.06,30.67], jiangling:Point=[112.2,30.34]
const luoyang:Point=[112.48,34.68], handan:Point=[114.49,36.61], ji:Point=[116.4,39.9]
const jianye:Point=[118.8,32.06], hanzhong:Point=[107.03,33.07], xinzheng:Point=[113.74,34.4]
const yangdi:Point=[113.47,34.15], daliang:Point=[114.31,34.8], linzi:Point=[118.3,36.8]
const ye:Point=[114.6,36.33], chibi:Point=[113.6,29.88]
export const chapters:Record<Period,Event[]> = {
  states:[
    {year:-632,title:'城濮之战',target:'城濮',at:[115.4,35.27],routes:[[[111.4,35.6],[114.2,35.7],[115.4,35.27]],[[114.8,33.6],[115.4,35.27]]],text:'晋、楚在中原交锋。晋军获胜，晋文公随后会盟诸侯。此时北方的晋，还没有分成韩、赵、魏。'},
    {year:-506,title:'吴军入郢',target:'郢',at:ying,routes:[[[119.4,32.1],[115,31.4],ying]],text:'吴军在柏举击败楚军，攻入楚都郢。楚王出逃，后来得以复国。这次突袭没有让整片楚地永久易主。'},
    {year:-473,title:'越灭吴',target:'吴都',at:[120.62,31.31],routes:[[[120.58,30],[120.62,31.31]]],text:'勾践率越军灭吴。看太湖周边，原先隔水相争的吴、越，现在由越国占据上风。'},
    {year:-403,title:'三家分晋',target:'周王室 · 洛邑',at:luoyang,text:'周天子正式承认韩、赵、魏为诸侯。原晋国的主要土地已被三家分掌，晋君仍保有少量封地。'},
    {year:-375,title:'韩灭郑',target:'新郑',at:xinzheng,routes:[[yangdi,xinzheng]],text:'韩国攻灭郑国，迁都新郑，势力伸入中原腹地。注意这里的韩与后来的汉朝并非同一个政权。'},
    {year:-316,title:'秦取巴蜀',target:'成都',at:chengdu,routes:[[[107.4,34.4],[106.1,32.4],chengdu],[chengdu,[106.55,29.56]]],text:'秦军越过秦岭，先后兼并蜀、巴。四川盆地成为秦国的后方，秦也由此取得顺江东进的条件。'},
    {year:-286,title:'齐吞宋地',target:'睢阳',at:[115.65,34.4],routes:[[linzi,[116.8,35.5],[115.65,34.4]]],text:'齐国向西南扩张，灭掉宋国。宋地处在齐、魏、楚之间，随后几国又围绕这片地区反复争夺。'},
    {year:-278,title:'白起拔郢',target:'郢',at:ying,routes:[[[111.6,32.6],[111.8,31.4],ying]],text:'秦军攻克楚都郢，在江汉地区设南郡。楚王东迁，楚国的政治中心逐渐移向淮河流域。'},
    {year:-260,title:'长平之战',target:'长平',at:[112.93,35.8],routes:[[[111.3,35.1],[112.93,35.8]],[handan,[112.93,35.8]]],text:'为争夺上党，秦赵两军在长平决战。赵军惨败，但邯郸尚在，赵国又延续了三十多年。'},
    {year:-230,title:'秦灭韩',target:'新郑',at:xinzheng,routes:[[luoyang,xinzheng]],text:'内史腾攻韩，韩王安被俘。六国中，地处秦国东出通道的韩国最先灭亡。'},
    {year:-228,title:'秦破邯郸',target:'邯郸',at:handan,routes:[[[112.9,36.1],handan]],text:'赵都邯郸失守。公子嘉退往北方的代地继续抵抗，地图上还留着这块赵国余部。'},
    {year:-226,title:'燕王退守辽东',target:'蓟',at:ji,routes:[[handan,[115.6,38.5],ji]],text:'秦军攻破燕都蓟。燕王喜东退，燕的主要据点转移到辽东。'},
    {year:-225,title:'水攻大梁',target:'大梁',at:daliang,routes:[[[113.5,35.3],daliang]],text:'王贲引水灌大梁，魏王投降。至此，韩、赵、魏原先占据的中原腹地大多落入秦手。'},
    {year:-223,title:'秦灭楚',target:'寿春',at:[116.78,32.58],routes:[[[113.9,33.5],[115.2,32.8],[116.78,32.58]]],text:'王翦、蒙武攻破楚军，楚国灭亡。楚都早已从江汉地区迁到淮河边的寿春。'},
    {year:-222,title:'燕、代相继覆亡',target:'襄平',at:[123.17,41.27],routes:[[ji,[119.8,40.1],[123.17,41.27]],[[115.5,39.4],[114.56,39.84]]],text:'秦军进抵辽东，俘燕王喜，随后攻取代地。战国七雄中，只剩齐国还在秦国之外。'},
    {year:-221,title:'六国归秦',target:'临淄',at:linzi,routes:[[[116.9,38.1],[117.7,37.3],linzi]],text:'秦军从原燕地南下，齐王投降。六国兼并之战结束。图中不包含此后秦朝向岭南和北方的扩张。'},
  ],
  three:[
    {year:200,title:'官渡之战',target:'官渡',at:[114.05,34.85],routes:[[ye,[114.2,35.7],[114.05,34.85]],[[113.85,34.03],[114.05,34.85]]],text:'袁绍南下，曹操以少胜多。会战结束时，河北仍在袁氏手中，北方的统一还要再等几年。'},
    {year:204,title:'曹操攻取邺城',target:'邺',at:ye,routes:[[[114.2,35.6],ye]],text:'袁绍死后，诸子争位。曹操乘机攻下邺城，在黄河以北取得了重要据点。'},
    {year:207,title:'北方大势初定',target:'柳城',at:[120.42,41.57],routes:[[ye,ji,[119,41.4],[120.42,41.57]]],text:'曹操北征乌桓，袁氏残余势力瓦解。再往南，还有刘表控制的荆州和孙权据守的江东。'},
    {year:208,title:'赤壁之战',target:'赤壁一带',at:chibi,routes:[[[112.14,32.04],jiangling,chibi],[[115.9,29.7],[114.6,30.4],chibi]],text:'曹操南下，刘琮投降。孙权与刘备联手在赤壁击退曹军，长江中游的归属重新成为悬念。'},
    {year:209,title:'刘备取荆南',target:'长沙',at:[112.95,28.2],routes:[[[114.3,30.5],[112.95,28.2]]],text:'刘备取得武陵、长沙、桂阳、零陵四郡。周瑜则攻下江陵，孙刘两方分据荆州南部。'},
    {year:210,title:'江陵转交刘备',target:'江陵',at:jiangling,text:'孙权把南郡的要地交给刘备。刘备沿长江向西，有了通向益州的门户。'},
    {year:214,title:'刘备入主成都',target:'成都',at:chengdu,routes:[[jiangling,[109.5,31.05],[106.55,29.56],[104.74,31.47],chengdu]],text:'刘璋在成都投降。刘备的势力横跨荆州和益州，北面的汉中此时仍由张鲁控制。'},
    {year:215,title:'汉中与湘水之盟',target:'南郑',at:hanzhong,routes:[[[108.94,34.26],[106.5,34.1],hanzhong]],text:'曹操取得汉中。另一边，孙刘以湘水为界重新分配荆州土地，长沙、桂阳等地归孙权。'},
    {year:219,phase:'夏',title:'刘备夺汉中',target:'汉中',at:hanzhong,routes:[[chengdu,[105.52,32.2],[106.65,33.1],hanzhong]],text:'定军山之战后，曹操撤出汉中。刘备取得益州北面的屏障，但他的东线马上要遭遇剧变。'},
    {year:219,phase:'冬',title:'关羽失荆州',target:'江陵',at:jiangling,routes:[[[114.9,30.4],[113.4,29.6],jiangling]],text:'吕蒙乘关羽北攻樊城之机夺取江陵。刘备失去荆州据点，孙权控制了长江中下游大片地区。'},
    {year:220,title:'曹丕代汉',target:'洛阳',at:luoyang,text:'曹丕接受汉献帝禅让，建立魏，定都洛阳。看北方的名称变化，政权更替不一定伴随大规模领土转移。'},
    {year:221,title:'刘备称帝',target:'成都',at:chengdu,text:'刘备在成都称帝，国号汉，史称蜀汉。为夺回荆州，他随后率军沿江东下。'},
    {year:222,title:'夷陵之战',target:'夷陵',at:[111.29,30.7],routes:[[[109.5,31],[111.29,30.7]],[jiangling,[111.29,30.7]]],text:'陆逊击败刘备，蜀汉未能夺回荆州。三峡一带成为蜀汉与孙吴之间的关键门户。'},
    {year:229,title:'三国鼎立',target:'建业',at:jianye,text:'孙权称帝，同年迁都建业。魏据北方，蜀汉以成都为中心，吴的重心沿长江展开。'},
    {year:234,title:'五丈原相持',target:'五丈原',at:[107.61,34.27],routes:[[hanzhong,[107.35,33.6],[107.61,34.27]]],text:'诸葛亮最后一次北伐，在渭水南岸与司马懿相持。诸葛亮病逝后蜀军撤回，魏蜀主边界大体未变。'},
    {year:238,title:'魏平辽东',target:'襄平',at:[123.17,41.27],routes:[[ji,[119.6,40.3],[123.17,41.27]]],text:'司马懿率军攻克襄平，公孙渊败亡。东北角由公孙氏割据的地区归入曹魏。'},
    {year:250,title:'三方对峙',target:'合肥',at:[117.23,31.84],text:'北有秦岭与汉中，东有江淮防线。魏、蜀、吴在边境反复交锋，三方的核心地盘相对稳定。'},
    {year:263,title:'魏灭蜀汉',target:'成都',at:chengdu,routes:[[[104.95,33.4],[104.65,32.45],[104.72,31.47],chengdu],[[108.94,34.26],hanzhong,[105.54,32.22]]],text:'钟会进逼剑阁，邓艾从阴平绕行至绵竹。刘禅在成都投降，蜀汉灭亡。'},
    {year:266,title:'晋代魏',target:'洛阳',at:luoyang,text:'司马炎受禅，西晋建立。按公历换算，此事在 266 年初。北方和原蜀地转归晋，吴仍在长江中下游。'},
    {year:280,title:'西晋灭吴',target:'建业',at:jianye,routes:[[[104.64,28.76],[106.55,29.56],[111.3,30.7],[114.3,30.55],jianye],[[117.23,31.84],jianye]],text:'晋军水陆并进，王濬的船队顺江抵达建业，孙皓投降。自东汉末年延续的分裂局面告一段落。'},
  ],
}
export const stamp = (e:Event) => (e.year<0?'前':'')+Math.abs(e.year)+'年'+(e.phase||'')
export const eventAt = (topic:Period,year?:number) => year===undefined ? 0 :
  chapters[topic].reduce((best,e,i) => Math.abs(e.year-year)<Math.abs(chapters[topic][best].year-year)?i:best,0)
