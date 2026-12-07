// 书本行动：编号，和每个行动直接拿到什么。要玩家选的、要放的（学科前进、铲子、放工坊、升行会）在 bookActions.ts 里排成决策。
import type { BookActionId, ResourceBundle, SetupOptions } from "../types.js";

/**
 * 开局的"DIY 平衡"开关里管板块的那一项（SetupOptions.diyTiles）。
 * 能力板块、回合奖励板块、宫殿板块、书本行动都照派系的做法：官方的表不动，
 * 另写一张"DIY 版改了哪些项"的表，用一个函数按这一项取这局实际用的那一份
 */
export type TileRules = Pick<SetupOptions, "diyTiles">;

export const BOOK_ACTION_IDS: readonly BookActionId[] = [
    "power5", "levels2", "coins6", "freeGuild", "guildVp", "spade3",
];

/** 过去与未来扩展的书本行动。开了扩展才和基础的一起洗，翻开 3 个 */
export const EXPANSION_BOOK_ACTION_IDS: readonly BookActionId[] = ["scholar1", "workshopVp", "freeWorkshop"];

/** 所有书本行动（基础 + 扩展），给格式检查用 */
export const ALL_BOOK_ACTION_IDS: readonly BookActionId[] = [...BOOK_ACTION_IDS, ...EXPANSION_BOOK_ACTION_IDS];

/** 一个书本行动直接拿到的东西。没有的项不写 */
export interface BookActionDef {
    /** 做了就拿 */
    gain?: ResourceBundle;
    /** 自己地图上每座行会另拿这些 */
    perGuild?: ResourceBundle;
    /** 自己地图上每座工坊另拿这些 */
    perWorkshop?: ResourceBundle;
}

/** 官方规则书。编号里的数字是官方的数值（coins6 在 DIY 版是 7 金币，编号不变） */
export const BOOK_ACTIONS: Record<BookActionId, BookActionDef> = {
    power5: { gain: { power: 5 } },
    levels2: {},
    coins6: { gain: { coins: 6 } },
    freeGuild: {},
    guildVp: { perGuild: { vp: 2 } },
    spade3: {},
    // 过去与未来扩展
    scholar1: { gain: { scholars: 1 } },
    workshopVp: { perWorkshop: { vp: 1 } },
    freeWorkshop: {},
};

/** DIY 平衡版和官方不一样的书本行动（照开局工具）：2 本书换 7 金币；行会得分先得 1 分 */
export const DIY_BOOK_ACTIONS: Partial<Record<BookActionId, BookActionDef>> = {
    coins6: { gain: { coins: 7 } },
    guildVp: { gain: { vp: 1 }, perGuild: { vp: 2 } },
};

/** 这一局 id 这个书本行动实际用的那一份：开了"DIY 平衡"（diyTiles）用 DIY 版，否则用官方的 */
export function bookActionDef(id: BookActionId, rules: TileRules = {}): BookActionDef {
    return (rules.diyTiles === true ? DIY_BOOK_ACTIONS[id] : undefined) ?? BOOK_ACTIONS[id];
}
