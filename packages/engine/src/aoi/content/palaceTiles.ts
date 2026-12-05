// 17 个宫殿板块（过去与未来扩展再加 18~20）。收入照中文版宫殿板块抄录；效果来自规则书附录 IV，和 Images 里的 52~68 号图核对过。
// 宫殿板块只有宫殿建好以后才生效（收入、特殊行动、pass、行动得分、组城条件）；
// "建宫殿时"的奖励在宫殿建好的那一刻给（轮抽开局一开始就有宫殿板块，也要等宫殿建好）。
import type { BuildingType, PalaceTileId, ResourceBundle } from "../types.js";
import type { ScoreAction } from "./roundScores.js";

export const PALACE_TILE_INCOME: Record<PalaceTileId, ResourceBundle> = {
    1: { power: 5 },
    2: {},
    3: { power: 2 },
    4: { power: 2 },
    5: { power: 4 },
    6: { power: 2, books: { gray: 1 } },
    7: { power: 4 },
    8: { coins: 2, power: 2, tools: 1 },
    9: { scholars: 1 },
    10: { coins: 6 },
    11: { tools: 1 },
    12: { power: 8 },
    13: {},
    14: { power: 6 },
    15: { power: 6 },
    16: { power: 2, books: { gray: 1 } },
    17: { power: 2 },
    // 过去与未来扩展
    18: { power: 4, scholars: 1 },
    19: { power: 2, books: { gray: 1 } },
    20: { power: 4, coins: 4 },
};

/** 宫殿板块 1~17；17 号（红色背面）每局都在 */
export const PALACE_TILE_IDS: readonly PalaceTileId[] = Array.from({ length: 17 }, (_, i) => i + 1);
export const PALACE_TILE_ALWAYS: PalaceTileId = 17;
/** 过去与未来扩展的宫殿板块 18~20。开了扩展才和 1~16 一起洗 */
export const EXPANSION_PALACE_TILE_IDS: readonly PalaceTileId[] = [18, 19, 20];
/** 所有宫殿板块（基础 + 扩展） */
export const ALL_PALACE_TILE_IDS: readonly PalaceTileId[] = [...PALACE_TILE_IDS, ...EXPANSION_PALACE_TILE_IDS];

/** 宫殿板块的特殊行动（每轮一次，不用付东西）。没有的项不写 */
export interface PalaceSpecial {
    /** 获得这些（灰色的书要选颜色） */
    gain?: ResourceBundle;
    /** 一次带这么多把免费铲子的改造并建造（缺的铲子可以用工具买） */
    spades?: number;
    /** 一门学科前进这么多级 */
    levels?: number;
    /** 对一座建筑做的事，hex 说明是哪一座：学校变回行会（另得 3 分、1 工具）/ 工坊免费升成行会 */
    building?: "downgradeSchool" | "upgradeWorkshop";
}

/** 一个宫殿板块的效果（收入在 PALACE_TILE_INCOME）。没有的项不写 */
export interface PalaceTileDef {
    id: PalaceTileId;
    /** 建宫殿时立刻获得（灰色的书要选颜色） */
    bonus?: ResourceBundle;
    /**
     * 建宫殿时的其他奖励：
     *  - competency：免费拿一块能力板块（照常按位置拿学科奖励）
     *  - cityTile：免费拿一个城市板块，算组成了一座城市（地图上没有这座城市）
     *  - guildAnywhere：从规划板上拿一座行会，放到任意一个空的家园地形格上（不用在可达范围内，不能改造）
     *  - spadesBridgesBooks：三份奖励，按自己定的顺序拿：2 把免费铲子的改造并建造、免费建 2 座桥、2 本任选颜色的书
     */
    bonusExtra?: "competency" | "cityTile" | "guildAnywhere" | "spadesBridgesBooks";
    special?: PalaceSpecial;
    /** pass 时：自己地图上每座 building 得 vp 分 */
    pass?: { building: BuildingType; vp: number };
    /** 每做一次 action 得 vp 分（只在行动阶段算） */
    action?: { action: ScoreAction; vp: number };
    /** 组成城市只要这么多能量值（平常是 7） */
    cityPower?: number;
    /** 改造并建造时可以飞过 1~2 格：付 1 学者，得 vp 分（flight.ts） */
    flight?: { vp: number };
    /** 建宫殿时航行轨免费前进这么多格，每格照常拿奖励 */
    freeSailing?: number;
    /** 组成城市时可以无视一格河（city.ts） */
    riverCity?: boolean;
    /** 每在学科上前进 1 级得几分（science.ts）（过去与未来扩展 18） */
    levelVp?: number;
    /** pass 时每个城市板块得几分（过去与未来扩展 19） */
    passCityTileVp?: number;
    /** 建宫殿时任选学科一共前进几级（一次 1 级，分开选）（过去与未来扩展 20） */
    bonusLevels?: number;
}

export const PALACE_TILES: Record<PalaceTileId, PalaceTileDef> = {
    1: { id: 1, special: { gain: { tools: 2 } } },
    2: { id: 2, special: { spades: 2 } },
    3: { id: 3, special: { building: "downgradeSchool" } },
    4: { id: 4, special: { building: "upgradeWorkshop" } },
    5: { id: 5, bonusExtra: "competency" },
    6: { id: 6, special: { levels: 2 } },
    7: { id: 7, pass: { building: "school", vp: 3 } },
    8: { id: 8, cityPower: 6 },
    9: { id: 9, flight: { vp: 5 } },
    10: { id: 10, bonus: { power: 12, books: { gray: 2 } } },
    11: { id: 11, bonusExtra: "cityTile" },
    12: { id: 12, action: { action: "workshop", vp: 2 } },
    13: { id: 13, special: { gain: { coins: 3, books: { gray: 1 } } }, action: { action: "guild", vp: 3 } },
    14: { id: 14, freeSailing: 2, riverCity: true },
    15: { id: 15, bonusExtra: "spadesBridgesBooks" },
    16: { id: 16, bonusExtra: "guildAnywhere" },
    17: { id: 17, bonus: { vp: 10 } },
    // 过去与未来扩展
    18: { id: 18, levelVp: 1 },
    19: { id: 19, passCityTileVp: 3 },
    20: { id: 20, bonus: { scholars: 1 }, bonusLevels: 4 },
};