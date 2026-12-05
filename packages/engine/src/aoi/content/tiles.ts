// 其他开局要随机摆放的板块。这一课只用到编号；效果在用到它们的那一课再补。
import type { BookActionId } from "../types.js";

export const BOOK_ACTION_IDS: readonly BookActionId[] = [
    "power5", "levels2", "coins6", "freeGuild", "guildVp", "spade3",
];

/** 过去与未来扩展的书本行动。开了扩展才和基础的一起洗，翻开 3 个 */
export const EXPANSION_BOOK_ACTION_IDS: readonly BookActionId[] = ["scholar1", "workshopVp", "freeWorkshop"];

/** 所有书本行动（基础 + 扩展），给格式检查用 */
export const ALL_BOOK_ACTION_IDS: readonly BookActionId[] = [...BOOK_ACTION_IDS, ...EXPANSION_BOOK_ACTION_IDS];