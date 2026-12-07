// 民间派系（M7-1）：把 packages/community 里的派系登记进引擎。后端只有这一处引用那个包。
// 开局（rooms/GameRoom.ts）、重放存档（rooms/replay.ts）之前都要先登记，所以这两个文件都引用了这里
import { registerCommunity } from "@aoi/community";

registerCommunity();
