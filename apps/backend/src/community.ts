// 民间派系（M7-1）：把 packages/community 里的派系登记进引擎。后端只有这一处引用那个包的登记函数。
// 开局（rooms/GameRoom.ts）、重放存档（rooms/replay.ts、admin.ts）之前都要先登记，所以这几个文件都引用了这里
import type { FactionId, Json } from "@aoi/engine/aoi";
import { registerCommunity, registerRecord } from "@aoi/community";

registerCommunity();

/**
 * 自制派系（M7-2）：把几份派系记录登记进引擎，返回它们的编号（u-…，由内容算出来）。
 * 开局时登记的是从数据库读出来的记录；读存档、重放时登记的是抄在那一局开局设置里的快照（customFactions），
 * 所以派系后来被改、被删，老对局照样能读。同一份记录登记多少次都一样。有一份不合法就抛错
 */
export function registerCustomFactions(records: readonly Json[] | undefined): FactionId[] {
    return (records ?? []).map((record) => registerRecord(record));
}
