// 民间派系包的入口。引擎不认识这个包；用它的地方（后端、前端、测试）启动时调一次 registerCommunity()。
// 这个包只从 @aoi/engine/aoi 这一个入口引用引擎的东西。
import { registerFaction } from "@aoi/engine/aoi";
import { COMMUNITY_FACTIONS } from "./factions/index.js";

/** 把这个包里的派系都登记进引擎。可以重复调 */
export function registerCommunity(): void {
    for (const module of COMMUNITY_FACTIONS) registerFaction(module.def.id, module);
}

export { COMMUNITY_FACTIONS };
export * from "./accept/index.js";
