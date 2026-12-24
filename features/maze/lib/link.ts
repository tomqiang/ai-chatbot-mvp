// 双人迷宫对联机层的全部要求：知道自己坐哪边、发消息、每一帧取一次收到的消息。
// 真正的连接由全站共用的联机层提供；测试里用一对假的。

export type Msg = { k: string } & Record<string, unknown>

export interface Link {
  readonly seat: 0 | 1
  readonly mateHere: boolean
  readonly ping: number // 来回多少毫秒，-1 是还不知道
  send(m: Msg): void // 一定送到，按顺序
  fast(m: Msg): void // 只要最新的，丢了不补
  take(): Msg[]
}
