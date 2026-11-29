// 18 种创新板块。开局按人数摆在创新展示区的上半部分（layInnovations），研发时付书（没建宫殿再加 5 金币）拿走。
// 效果和中文名照你给的板块截图（新版的 18 块基础创新板块）。规则书附录 III 和 Images 里 85~102 号图是旧版，数值不一样。
import { DISCIPLINES } from "../constants.js";
import type { BookColor, InnovationId, InnovationSpace, ResourceBundle, StructureType } from "../types.js";

/** 顺序和图片编号 85~102 一样 */
export const INNOVATION_IDS: readonly InnovationId[] = [
    "palace", "colleges", "workshop", "libraries", "steel", "school",
    "university", "monument", "guild", "deusExMachina", "tradingRoutes", "professors",
    "communications", "architecture", "steamPower", "leagueOfCities", "sewerage", "census",
];

// ---------- 展示区 ----------

/** 每门学科一列放几格：2 / 3 / 4 / 5 人 1 / 2 / 2 / 3 格 */
const ROWS_PER_COLUMN: Record<number, number> = { 2: 1, 3: 2, 4: 2, 5: 3 };

/**
 * 按人数排出展示区每一格的书费，从上到下：
 *  1. 2、4 人局最上面两格，各跨两列：银行 2 + 法律 2 + 任选 1、工程 2 + 医学 2 + 任选 1
 *  2. 然后一门学科一列（银行那一列从上到下，然后法律……），每格：这门学科 2 本 + 任选 3 本。
 *     每列几格看人数：2 / 3 / 4 / 5 人 1 / 2 / 2 / 3 格
 * 2 / 3 / 4 / 5 人一共 6 / 8 / 10 / 12 格
 */
export function innovationCosts(playerCount: number): Partial<Record<BookColor, number>>[] {
    const costs: Partial<Record<BookColor, number>>[] = [];
    if (playerCount === 2 || playerCount === 4) {
        costs.push({ banking: 2, law: 2, gray: 1 }, { engineering: 2, medicine: 2, gray: 1 });
    }
    const rows = ROWS_PER_COLUMN[playerCount] ?? 2;
    for (const d of DISCIPLINES) {
        for (let i = 0; i < rows; i++) costs.push({ [d]: 2, gray: 3 });
    }
    return costs;
}

/** 开局摆放：把洗好的 18 块按顺序放进每一格，多出来的收回盒子 */
export function layInnovations(order: readonly InnovationId[], playerCount: number): InnovationSpace[] {
    return innovationCosts(playerCount).map((books, i) => ({ tile: order[i], books, takenBy: null }));
}

// ---------- 效果 ----------

/**
 * 拿到时按自己地图上（或者手上）的东西数一个数：
 *  - school / workshop：几座学校 / 工坊（中立的也算）
 *  - cityTile：几个城市板块
 *  - topTwoLevels：等级最高的两门学科加起来几级
 *  - bridge：几座桥连着自己的建筑（一头连着就算）
 *  - group：建筑分成几组（直接相邻、过桥连在一起的算一组）
 *  - building：一共几座建筑
 */
export type InnovationCount = "school" | "workshop" | "cityTile" | "topTwoLevels" | "bridge" | "group" | "building";

/** 一种创新板块的效果。没有的项不写 */
export interface InnovationDef {
    id: InnovationId;
    /** 收入阶段获得 */
    income?: ResourceBundle;
    /** 拿到时立刻获得（灰色的书要选颜色） */
    bonus?: ResourceBundle;
    /** 拿到时放一座中立建筑 */
    neutral?: StructureType;
    /**
     * 拿到时的其他效果：
     *  - competency：拿一块能力板块（照常按位置拿学科奖励）
     *  - levelsEach：每门学科前进 2 级
     *  - levelsPerShape：地图上有几种不同形状的建筑，就任选学科前进几次，每次 1 级
     *  - tracks：航行轨、改造轨各免费前进 1 格，照常拿奖励
     *  - powerTokens：碗 III 里加 3 个能量指示物
     */
    bonusExtra?: "competency" | "levelsEach" | "levelsPerShape" | "tracks" | "powerTokens";
    /**
     * 拿到时按数出来的数得分：each 是每个几分；
     * tiers 是分档，从高到低写 [至少几个, 得几分]，够哪一档拿哪一档，一档都不够不得分
     */
    points?: { count: InnovationCount; each?: number; tiers?: [number, number][] };
    /** pass 时：数自己地图上有几座 building，按分档得分（写法和 points 的 tiers 一样） */
    pass?: { building: StructureType; tiers: [number, number][] };
    /** 特殊行动（每轮一次，不用付东西）：获得这些 / 一次带这么多把免费铲子的改造并建造 */
    special?: { gain?: ResourceBundle; spades?: number };
}

export const INNOVATIONS: Record<InnovationId, InnovationDef> = {
    palace: { id: "palace", neutral: "palace", bonusExtra: "powerTokens", income: { power: 6 } },
    colleges: { id: "colleges", points: { count: "school", each: 5 } },
    workshop: { id: "workshop", neutral: "workshop", bonus: { tools: 1 }, income: { tools: 3 } },
    libraries: { id: "libraries", points: { count: "topTwoLevels", each: 1 } },
    steel: { id: "steel", points: { count: "bridge", each: 6 } },
    school: { id: "school", neutral: "school", bonusExtra: "competency" },
    university: { id: "university", neutral: "university", income: { vp: 1, scholars: 1 } },
    monument: { id: "monument", neutral: "monument", bonus: { vp: 7 } },
    guild: { id: "guild", neutral: "guild", bonus: { coins: 3 }, income: { coins: 6 } },
    deusExMachina: { id: "deusExMachina", bonusExtra: "levelsEach", special: { spades: 1 } },
    tradingRoutes: { id: "tradingRoutes", pass: { building: "guild", tiers: [[4, 10], [3, 7], [2, 5], [1, 3]] } },
    professors: { id: "professors", special: { gain: { scholars: 1, vp: 3 } } },
    communications: { id: "communications", points: { count: "group", each: 3 } },
    architecture: { id: "architecture", bonus: { vp: 10 }, bonusExtra: "levelsPerShape" },
    steamPower: { id: "steamPower", bonus: { scholars: 1 }, bonusExtra: "tracks" },
    leagueOfCities: { id: "leagueOfCities", points: { count: "cityTile", each: 6 } },
    sewerage: { id: "sewerage", points: { count: "workshop", each: 2 } },
    census: { id: "census", points: { count: "building", tiers: [[13, 24], [11, 18], [9, 12]] } },
};