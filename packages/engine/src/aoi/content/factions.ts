// 12 个派系（过去与未来扩展再加几个）：开局资源、开局学科等级、派系能力。
// FACTIONS 是官方规则书的版本。开局有两个开关（都默认关）：
//  - "派系强化包"（SetupOptions.enhanced）：ENHANCED_FACTIONS 里写了的项盖掉 FACTIONS 里的（魔术师、航海家、鼹鼠）；
//  - "DIY 平衡"（SetupOptions.diyBalance）：DIY_FACTIONS 里写了的项再盖一层（照开局工具里的派系板）；
//    过去与未来扩展的机械人、城市规划师另看 SetupOptions.diyTiles（DIY_EXPANSION_FACTIONS，"DIY 平衡"补全第 3 步）。
// 引擎里用 factionOf（faction.ts）拿到这局实际用的那一份。
import { factionModule } from "../extension.js";
import type {
    Discipline, FactionId, FuturistIncomeId, FuturistProfit30, FuturistProfit40, LibellasTileId, OfficialFactionId, ResourceBundle, SetupOptions,
} from "../types.js";

/** 按人数给的数值：下标是人数 2~5 */
export type ByPlayerCount = Record<number, number>;

/** 人数是 2~5 时，每种人数都是 f(人数) */
function byCount(f: (n: number) => number): ByPlayerCount {
    return { 2: f(2), 3: f(3), 4: f(4), 5: f(5) };
}

export interface FactionDef {
    id: FactionId;
    /** 开局资源 */
    start: ResourceBundle;
    /** 开局学科等级 */
    startScience: Partial<Record<Discipline, number>>;
    /** 开局要自己选的学科等级：每次 1 级，共几次 */
    scienceChoices: number;
    /** 开局手上有几个附楼 */
    startAnnexes: number;
    /** 开局特殊摆放：tower 多放一座中立塔（奥马尔）；university 不放工坊，只放大学（僧侣）；competency 选一块能力板块（发明家） */
    setup?: "tower" | "university" | "competency";
    /** 每轮收入阶段另外得到 */
    income?: ResourceBundle;
    /** 轮末科学奖励时，学科等级当作高几级（圣者） */
    scienceBonusLevels?: number;
    /** 每用一把铲子改造，得到这些（哥布林） */
    perSpade?: ResourceBundle;
    /** 做能量行动：少花 discount 能量，得 vp[人数] 分；anyOccupied 为真时有特殊行动"做一个已经有人做过的能量行动"（魔术师） */
    powerAction?: { discount: number; vp: ByPlayerCount; anyOccupied?: boolean };
    /** 在河边建工坊，得到这些（航海家） */
    riverWorkshop?: ResourceBundle;
    /**
     * 组成城市时：任选学科前进 levels 次（每次 1 级）、books 本任选颜色的书（猫人族）；
     * 获得 power 能量，再来一次带 1 把免费铲子的改造和一座免费工坊（蜥蜴）；
     * freeGuild：可以免费把自己的一座工坊升成行会（城市规划师，过去与未来扩展）；
     * schoolGuildVp：也可以改成把自己的一座学校降成行会，得这么多分（城市规划师，DIY）
     */
    city?: { levels?: number; books?: number; power?: number; spadeAndWorkshop?: boolean; freeGuild?: boolean; schoolGuildVp?: number };
    /** 拿到能力板块时，另外拿 1 本这块板块所在学科的书（哲学家） */
    competencyBook?: boolean;
    /** 派系的特殊行动（每轮一次）：得到 gain；freeAction 为真时不算主行动，做完还能做主行动（通灵者） */
    special?: { gain: ResourceBundle; freeAction?: boolean };
    /** 挖隧道：改造并建造时付 tools 工具，越过一格；得 vp[人数] 分，再任选学科前进 levels 次（鼹鼠） */
    tunnel?: { tools: number; vp: ByPlayerCount; levels: number };
    /** 主行动"付 1 工具建一座桥"，桥可以跨过陆地格（鼹鼠） */
    toolBridge?: boolean;
    /** 版图上第一次有 9 座工坊时（中立工坊也算），拿一块能力板块（僧侣，DIY） */
    allWorkshopsCompetency?: boolean;
    /** 升级出大学时，可以把自己的一座行会和一座塔对调位置（奥马尔，DIY） */
    swapTowerOnUniversity?: boolean;
    // ---- 过去与未来扩展 ----
    /** 每建成一座宫殿或大学（升级出来的，或者创新板块给的中立宫殿、中立大学）：得到 gain，再来一次带 spades[人数] 把免费铲子的改造并建造（贵族） */
    bigBuilding?: { gain: ResourceBundle; spades: ByPlayerCount };
    /**
     * 每做一次书本行动：得 vp 分，任选学科前进 levels 次（每次 1 级）（机械人）。
     * perBook 为真时（机械人，DIY）按付的书数 X 算：得 vp × X 分，选一门学科前进 levels × X 级
     */
    bookAction?: { vp: number; levels: number; perBook?: boolean };
    /** 派系的特殊行动（每轮一次）：做一个这轮已经有人做过的书本行动或能量行动（机械人，DIY） */
    occupiedActions?: boolean;
    /** 开局所有人放完工坊以后，免费建一座桥（用自己的桥，可以不建）（河流守卫） */
    setupBridge?: boolean;
    /** 收入阶段：版图上自己的每座桥（白桥也算）得到这些（河流守卫） */
    incomePerBridge?: ResourceBundle;
    /** 开局身边放 4 块专属能力板块，前 4 次拿普通能力板块时各再拿 1 块（蜻蜓人，见 LIBELLAS_TILES） */
    libellas?: boolean;
    /** 收入板块、利润板块、开局的时间旅行板块（未来人，见 futurist.ts） */
    futurist?: boolean;
}

function faction(id: FactionId, def: Partial<FactionDef> = {}): FactionDef {
    return { id, start: {}, startScience: {}, scienceChoices: 0, startAnnexes: 0, ...def };
}

/** 官方规则书 */
export const FACTIONS: Record<OfficialFactionId, FactionDef> = {
    blessed: faction("blessed", {
        startScience: { banking: 1, law: 1, engineering: 1, medicine: 1 },
        scienceBonusLevels: 3,
    }),
    felines: faction("felines", {
        startScience: { banking: 1, medicine: 1 },
        city: { levels: 3, books: 1 },
    }),
    goblins: faction("goblins", {
        start: { tools: 1 },
        startScience: { banking: 1, engineering: 1 },
        perSpade: { coins: 2 },
    }),
    illusionists: faction("illusionists", {
        startScience: { medicine: 2 },
        powerAction: { discount: 1, vp: byCount((n) => (n <= 4 ? 3 : 4)) },
    }),
    inventors: faction("inventors", { setup: "competency" }),
    lizards: faction("lizards", {
        scienceChoices: 2,
        city: { spadeAndWorkshop: true },
    }),
    moles: faction("moles", {
        startScience: { engineering: 2 },
        tunnel: { tools: 1, vp: byCount(() => 4), levels: 0 },
        toolBridge: true,
    }),
    monks: faction("monks", { startScience: { law: 1 }, setup: "university" }),
    navigators: faction("navigators", {
        startScience: { law: 3 },
        riverWorkshop: { vp: 2 },
    }),
    omar: faction("omar", {
        startScience: { banking: 1, engineering: 1 },
        setup: "tower",
        income: { power: 2, coins: 2 },
    }),
    philosophers: faction("philosophers", {
        startScience: { banking: 2 },
        competencyBook: true,
        special: { gain: { books: { gray: 1 } } },
    }),
    psychics: faction("psychics", {
        start: { tools: 1 },
        startScience: { banking: 1, medicine: 1 },
        special: { gain: { power: 5 }, freeAction: true },
    }),
    // ---- 过去与未来扩展（官方版；强化包不改，DIY 平衡只改机械人、城市规划师，见 DIY_EXPANSION_FACTIONS） ----
    aristocrats: faction("aristocrats", {
        start: { power: 4 },
        startScience: { law: 1, engineering: 1 },
        bigBuilding: { gain: { tools: 1 }, spades: byCount((n) => (n <= 2 ? 2 : 3)) },
    }),
    mechas: faction("mechas", {
        start: { unlocks: 1 },
        startScience: { engineering: 2 },
        bookAction: { vp: 3, levels: 1 },
    }),
    urbaneers: faction("urbaneers", {
        startScience: { law: 1, banking: 1 },
        city: { power: 3, freeGuild: true },
    }),
    riverguards: faction("riverguards", {
        startScience: { law: 1, medicine: 1 },
        setupBridge: true,
        incomePerBridge: { tools: 1 },
    }),
    libellas: faction("libellas", { libellas: true }),
    futurists: faction("futurists", { startScience: { law: 1, medicine: 1 }, futurist: true }),
};

/** 蜻蜓人的 4 块专属能力板块：拿到时立刻得到 gain；bridge 为真时再免费建一座桥（和能量行动的建桥一样，用自己的桥） */
export const LIBELLAS_TILES: Record<LibellasTileId, { gain: ResourceBundle; bridge?: boolean }> = {
    toolUnlock: { gain: { tools: 1, unlocks: 1 } },
    toolCoins: { gain: { tools: 1, coins: 3 } },
    scholar: { gain: { scholars: 1 } },
    powerBridge: { gain: { power: 4 }, bridge: true },
};
export const LIBELLAS_TILE_IDS = Object.keys(LIBELLAS_TILES) as LibellasTileId[];

/** 未来人的 3 块收入板块：放在哪一轮旁边，那一轮收入时多拿这些 */
export const FUTURIST_INCOME: Record<FuturistIncomeId, ResourceBundle> = {
    tools: { tools: 2 },
    books: { books: { gray: 2 } },
    unlock: { unlocks: 1 },
};
export const FUTURIST_INCOME_IDS = Object.keys(FUTURIST_INCOME) as FuturistIncomeId[];
/** 收入板块放在这几轮旁边 */
export const FUTURIST_INCOME_ROUNDS: readonly number[] = [2, 4, 6];
/** 两块利润板块能选的面 */
export const FUTURIST_PROFIT30: readonly FuturistProfit30[] = ["coins", "chrono"];
export const FUTURIST_PROFIT40: readonly FuturistProfit40[] = ["tools", "levels"];
/** 利润板块给资源的那两面给多少；另外两面：30 分是 1 个时间旅行板块，40 分是任选学科一共前进 FUTURIST_PROFIT_LEVELS 级 */
export const FUTURIST_PROFIT_GAIN = { coins: { coins: 4 }, tools: { tools: 3 } } as const;
export const FUTURIST_PROFIT_LEVELS = 4;

/** 派系强化包改过的地方 */
export const ENHANCED_FACTIONS: Partial<Record<FactionId, Partial<FactionDef>>> = {
    illusionists: { powerAction: { discount: 1, vp: byCount((n) => (n <= 3 ? 1 : 2)) } },
    moles: { tunnel: { tools: 1, vp: byCount((n) => 2 + n), levels: 0 } },
    navigators: { riverWorkshop: { vp: 2, coins: 1 } },
};

/** DIY 平衡版和官方版不一样的地方（发明家、哲学家没改） */
export const DIY_FACTIONS: Partial<Record<FactionId, Partial<FactionDef>>> = {
    blessed: { startScience: { banking: 2, law: 2, engineering: 2, medicine: 2 }, scienceBonusLevels: 4 },
    felines: { startAnnexes: 1 },
    goblins: { perSpade: { coins: 2, power: 1 } },
    illusionists: { powerAction: { discount: 1, vp: byCount(() => 2), anyOccupied: true } },
    lizards: { start: { tools: 1 }, city: { power: 3, spadeAndWorkshop: true } },
    moles: { tunnel: { tools: 1, vp: byCount(() => 4), levels: 1 } },
    monks: { startScience: {}, scienceChoices: 1, allWorkshopsCompetency: true },
    navigators: { start: { scholars: 1 }, startScience: { law: 2 }, riverWorkshop: { vp: 2, coins: 1 } },
    omar: { swapTowerOnUniversity: true },
    psychics: { special: { gain: { power: 6 }, freeAction: true } },
};

/**
 * 过去与未来扩展里 DIY 平衡改过的 2 个派系（开局工具的派系板）。和基础派系分开，看 diyTiles：
 * 以前开着 DIY 平衡的对局没有 diyTiles，重放时这两个还是官方的
 */
export const DIY_EXPANSION_FACTIONS: Partial<Record<FactionId, Partial<FactionDef>>> = {
    mechas: { bookAction: { vp: 1, levels: 1, perBook: true }, occupiedActions: true },
    urbaneers: { start: { books: { gray: 1 } }, city: { power: 3, freeGuild: true, schoolGuildVp: 1 } },
};

/** 开局的开关：派系强化包、DIY 平衡（diyTiles 管机械人、城市规划师） */
export type FactionRules = Pick<SetupOptions, "enhanced" | "diyBalance" | "diyTiles">;

/**
 * 这个派系在这局实际用的那一份：官方版 → 开了强化包盖一层 → 开了 DIY 再盖一层。
 * 登记进来的派系（extension.ts）直接用它自己的那一份，不看这几个开关
 */
export function factionDef(id: FactionId, rules: FactionRules = {}): FactionDef {
    const registered = factionModule(id)?.def;
    if (registered !== undefined) return registered;
    let def: FactionDef | undefined = FACTIONS[id as OfficialFactionId];
    if (def === undefined) throw new Error(`没有登记这个派系：${id}`);
    if (rules.enhanced === true) def = { ...def, ...ENHANCED_FACTIONS[id] };
    if (rules.diyBalance === true) def = { ...def, ...DIY_FACTIONS[id] };
    if (rules.diyTiles === true) def = { ...def, ...DIY_EXPANSION_FACTIONS[id] };
    return def;
}

/** 基础游戏的 12 个派系（顺序不能变：同一个种子开出来的局要和以前一样） */
export const FACTION_IDS: readonly OfficialFactionId[] = [
    "blessed", "felines", "goblins", "illusionists", "inventors", "lizards",
    "moles", "monks", "navigators", "omar", "philosophers", "psychics",
];

/**
 * 过去与未来扩展的派系。开了扩展才和基础的一起洗。
 * 6 个都做好了（M6-5 四个，M6-6 蜻蜓人、未来人）
 */
export const EXPANSION_FACTION_IDS: readonly OfficialFactionId[] = ["aristocrats", "mechas", "urbaneers", "riverguards", "libellas", "futurists"];

/** 所有派系（基础 + 扩展），给格式检查用 */
export const ALL_FACTION_IDS: readonly OfficialFactionId[] = [...FACTION_IDS, ...EXPANSION_FACTION_IDS];
