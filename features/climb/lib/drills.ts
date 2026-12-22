import type { Why } from './schema'

// 每种掉法配一个练习，和它的出处。用自己的话写，出处只放看过的页面。
const FORUM = { name: 'Mountain Project 论坛：陡墙上怎么保持身体张力', url: 'https://www.mountainproject.com/forum/message/123650436' }
const FIT = { name: 'Climb Fit：怎么爬仰角', url: 'https://climbfit.com.au/?p=393' }
const REST = { name: 'TrainingBeta：抱石爆发力训练和休息', url: 'https://trainingbeta.com/?p=21508' }
const FALL = { name: 'Red Bull：仰角攀爬建议', url: 'https://www.redbull.com/us-en/rock-climbing-tips-for-overhangs' }

export const DRILLS: Record<Why, { text: string; source: { name: string; url: string } }> = {
  foot: { text: '挑简单的仰角线，全程不让脚离墙。先撑住身体拉开的姿势，再慢慢移动。', source: FORUM },
  swing: { text: '在陡墙上脚不动，手一个点一个点往上走，每一下停一秒，感受身体绷住。', source: FORUM },
  reach: { text: '在简单的仰角线上练侧身：一只脚用外侧踩点，髋贴墙，再伸手。', source: FIT },
  hand: { text: '挑手点好一点的仰角线，慢慢爬，每个点主动抓紧，不要挂着。', source: FORUM },
  pump: { text: '停下来时手臂伸直、脚踩高一点。全力爬完一次，歇够 5 分钟左右再上。', source: REST },
  fear: { text: '在低一点、垫子平的地方练有准备地掉下来，再单独练那一下出手。', source: FALL },
}

export const SOURCES = [
  { name: 'Power Company Climbing：把难线拆成几段再连起来', url: 'https://powercompanyclimbing.squarespace.com/blog/2013/04/attacktics-projecting-part-3-working.html' },
  { name: 'Climb Strong：每次掉下来记什么', url: 'https://www.climbstrong.com/resource-posts/getting-better-no-searing-pump-mastering-post-performance-feedback' },
  REST,
  { name: 'Training for Climbing：力量一掉就收，不连着两天磕', url: 'https://trainingforclimbing.com/limit-bouldering-for-building-max-climbing-strength-and-power/' },
  { name: '攀岩劳损研究综述（2023）', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10756908' },
]
