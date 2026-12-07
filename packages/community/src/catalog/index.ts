// 能力清单 v0（M7-2）：派系工坊的表单里能选的每一项能力，有哪些参数、每个参数能填多大、哪些项不能同时选。
// v0 里的都是引擎已经会处理的能力，也就是官方派系用到的那些：每一项对应派系数值表（FactionDef）里的一个字段，
// toDef 把填的参数变成那个字段的值，fromDef 反过来（"从官方派系复制"用）。
// 表单照这份清单自动画，服务器照它校验；以后加积木就是往 CATALOG 里加项（M7-3、M7-4）。
import type { ByPlayerCount, FactionDef, ResourceBundle } from "@aoi/engine/aoi";

// ---------- 一份资源 ----------

/** 记录里"一份资源"能写的几样。书只有"任选颜色"的 */
export const BUNDLE_KEYS = ["coins", "tools", "scholars", "power", "books", "vp", "unlocks"] as const;
export type BundleKey = typeof BUNDLE_KEYS[number];
/** 记录里的一份资源：哪样几个。0 的不写 */
export type RecordBundle = Partial<Record<BundleKey, number>>;
/** 每样最多几个；没写的那样不能填 */
export type BundleLimits = Partial<Record<BundleKey, number>>;

export const BUNDLE_LABEL: Record<BundleKey, string> = {
    coins: "金币", tools: "工具", scholars: "学者", power: "能量", books: "书（任选颜色）", vp: "分数", unlocks: "解锁（要开扩展）",
};

/** 开局另外多拿的上限（开局不给分数） */
export const START_MAX: BundleLimits = { coins: 10, tools: 5, scholars: 3, power: 8, books: 4, unlocks: 3 };
/** 能力里"得到一份资源"的上限 */
export const GAIN_MAX: BundleLimits = { coins: 8, tools: 4, scholars: 2, power: 8, books: 3, vp: 6, unlocks: 2 };

/** 记录里的一份资源 → 引擎的写法（书写成"任选颜色的书"） */
export function toEngineBundle(bundle: RecordBundle): ResourceBundle {
    const { books, ...rest } = bundle;
    const out: ResourceBundle = {};
    for (const key of BUNDLE_KEYS) {
        if (key !== "books" && (rest[key] ?? 0) > 0) out[key] = rest[key];
    }
    if ((books ?? 0) > 0) out.books = { gray: books };
    return out;
}

/** 引擎的一份资源 → 记录里的写法。带指定颜色的书、铲子这些记录里写不了的，返回 null */
export function fromEngineBundle(bundle: ResourceBundle): RecordBundle | null {
    const out: RecordBundle = {};
    for (const [key, value] of Object.entries(bundle)) {
        if (value === undefined) continue;
        if (key === "books") {
            const colors = Object.entries(value as Record<string, number>).filter(([, n]) => n > 0);
            if (colors.some(([color]) => color !== "gray")) return null;
            const gray = (value as { gray?: number }).gray ?? 0;
            if (gray > 0) out.books = gray;
        } else if ((BUNDLE_KEYS as readonly string[]).includes(key)) {
            if ((value as number) > 0) out[key as BundleKey] = value as number;
        } else if ((value as number) !== 0) {
            return null;
        }
    }
    return out;
}

// ---------- 参数 ----------

/** 按人数填的数：依次是 2、3、4、5 人局 */
export type ByCountValue = [number, number, number, number];

export type ParamValue = number | boolean | RecordBundle | ByCountValue;
export type Params = Record<string, ParamValue>;

/** 一个参数：表单画成什么、能填多大 */
export type ParamSpec =
    | { key: string; label: string; kind: "int"; min: number; max: number; default: number }
    | { key: string; label: string; kind: "bool" }
    | { key: string; label: string; kind: "bundle"; max: BundleLimits }
    | { key: string; label: string; kind: "byCount"; min: number; max: number; default: number };

/** 参数的默认值（表单里新加一项时用） */
export function defaultParams(item: CatalogItem): Params {
    const out: Params = {};
    for (const p of item.params) {
        out[p.key] = p.kind === "int" ? p.default : p.kind === "bool" ? false : p.kind === "bundle" ? {} : [p.default, p.default, p.default, p.default];
    }
    return out;
}

const toByCount = (v: ByCountValue): ByPlayerCount => ({ 2: v[0], 3: v[1], 4: v[2], 5: v[3] });
const fromByCount = (v: ByPlayerCount): ByCountValue => [v[2] ?? 0, v[3] ?? 0, v[4] ?? 0, v[5] ?? 0];

// ---------- 清单 ----------

/** 清单里的一项 */
export interface CatalogItem {
    /** 这一项的名字，也是 FactionDef 里那个字段的名字 */
    key: keyof FactionDef & string;
    /** 表单里放在哪一组：开局、能力 */
    group: "opening" | "ability";
    label: string;
    /** 官方哪个派系有这个能力 */
    from: string;
    params: ParamSpec[];
    /** 这一项单独的要求（参数各自的范围另外查）。不满足返回一句话 */
    check?(params: Params, record: { setup: string | null }): string | null;
    /** 占不占"派系特殊行动"那一个位置（一个派系只能有一项占） */
    usesSpecial?(params: Params): boolean;
    /** 填的参数 → 数值表里这个字段的值 */
    toDef(params: Params): unknown;
    /** 数值表里这个字段的值 → 参数；记录里写不了的返回 null */
    fromDef(value: unknown): Params | null;
}

/** "得到一份资源"的项：只有一个参数 gain，数值表里直接是一份资源 */
function gainItem(key: CatalogItem["key"], label: string, from: string): CatalogItem {
    return {
        key, group: "ability", label, from,
        params: [{ key: "gain", label: "得到", kind: "bundle", max: GAIN_MAX }],
        check: (p) => (Object.keys(p.gain as RecordBundle).length === 0 ? "至少要得到一样东西" : null),
        toDef: (p) => toEngineBundle(p.gain as RecordBundle),
        fromDef: (v) => {
            const gain = fromEngineBundle(v as ResourceBundle);
            return gain === null ? null : { gain };
        },
    };
}

/** 没有参数、只是"有这个能力"的项：数值表里是 true */
function flagItem(key: CatalogItem["key"], group: CatalogItem["group"], label: string, from: string, extra: Partial<CatalogItem> = {}): CatalogItem {
    return { key, group, label, from, params: [], toDef: () => true, fromDef: (v) => (v === true ? {} : null), ...extra };
}

type City = NonNullable<FactionDef["city"]>;
type Special = NonNullable<FactionDef["special"]>;
type PowerAction = NonNullable<FactionDef["powerAction"]>;
type Tunnel = NonNullable<FactionDef["tunnel"]>;
type BigBuilding = NonNullable<FactionDef["bigBuilding"]>;
type BookAction = NonNullable<FactionDef["bookAction"]>;

/** 清单 v0。顺序就是表单里、记录里的顺序 */
export const CATALOG: readonly CatalogItem[] = [
    flagItem("setupBridge", "opening", "开局所有人放完以后，免费建一座桥", "河流守卫"),
    gainItem("income", "每轮收入另外得到", "奥马尔"),
    gainItem("incomePerBridge", "收入时，版图上自己的每座桥得到", "河流守卫"),
    gainItem("perSpade", "每用 1 把铲子改造得到", "哥布林"),
    gainItem("riverWorkshop", "在河边建工坊得到", "航海家"),
    {
        key: "city", group: "ability", label: "组成城市时", from: "猫人族、蜥蜴、城市规划师",
        params: [
            { key: "levels", label: "任选学科前进几次（每次 1 级）", kind: "int", min: 0, max: 6, default: 0 },
            { key: "books", label: "得几本任选颜色的书", kind: "int", min: 0, max: 3, default: 0 },
            { key: "power", label: "得几点能量", kind: "int", min: 0, max: 8, default: 0 },
            { key: "spadeAndWorkshop", label: "再来一次带 1 把免费铲子的改造，并免费建一座工坊", kind: "bool" },
            { key: "freeGuild", label: "可以免费把一座工坊升成行会", kind: "bool" },
            { key: "schoolGuildVp", label: "也可以改成把一座学校降成行会，得几分（0 是不能）", kind: "int", min: 0, max: 5, default: 0 },
        ],
        check: (p) => {
            if ((p.schoolGuildVp as number) > 0 && p.freeGuild !== true) return "“学校降成行会”是“工坊升成行会”的另一种选法，要先勾上后者";
            const any = (p.levels as number) > 0 || (p.books as number) > 0 || (p.power as number) > 0 || p.spadeAndWorkshop === true || p.freeGuild === true;
            return any ? null : "至少要有一样效果";
        },
        toDef: (p): City => ({
            ...((p.levels as number) > 0 ? { levels: p.levels as number } : {}),
            ...((p.books as number) > 0 ? { books: p.books as number } : {}),
            ...((p.power as number) > 0 ? { power: p.power as number } : {}),
            ...(p.spadeAndWorkshop === true ? { spadeAndWorkshop: true } : {}),
            ...(p.freeGuild === true ? { freeGuild: true } : {}),
            ...((p.schoolGuildVp as number) > 0 ? { schoolGuildVp: p.schoolGuildVp as number } : {}),
        }),
        fromDef: (v) => {
            const c = v as City;
            return {
                levels: c.levels ?? 0, books: c.books ?? 0, power: c.power ?? 0,
                spadeAndWorkshop: c.spadeAndWorkshop === true, freeGuild: c.freeGuild === true, schoolGuildVp: c.schoolGuildVp ?? 0,
            };
        },
    },
    flagItem("competencyBook", "ability", "拿能力板块时，多拿 1 本那一列学科的书", "哲学家"),
    {
        key: "special", group: "ability", label: "派系特殊行动（每轮一次）：得到", from: "哲学家、通灵者",
        params: [
            { key: "gain", label: "得到", kind: "bundle", max: GAIN_MAX },
            { key: "freeAction", label: "不算主行动（做完还能做主行动）", kind: "bool" },
        ],
        check: (p) => (Object.keys(p.gain as RecordBundle).length === 0 ? "至少要得到一样东西" : null),
        usesSpecial: () => true,
        toDef: (p): Special => ({ gain: toEngineBundle(p.gain as RecordBundle), ...(p.freeAction === true ? { freeAction: true } : {}) }),
        fromDef: (v) => {
            const s = v as Special;
            const gain = fromEngineBundle(s.gain);
            return gain === null ? null : { gain, freeAction: s.freeAction === true };
        },
    },
    {
        key: "powerAction", group: "ability", label: "做能量行动时", from: "魔术师",
        params: [
            { key: "discount", label: "少花几点能量", kind: "int", min: 0, max: 3, default: 1 },
            { key: "vp", label: "得几分", kind: "byCount", min: 0, max: 6, default: 0 },
            { key: "anyOccupied", label: "派系特殊行动（每轮一次）：可以做一个这轮已经有人做过的能量行动", kind: "bool" },
        ],
        check: (p) => ((p.discount as number) > 0 || (p.vp as ByCountValue).some((n) => n > 0) || p.anyOccupied === true ? null : "至少要有一样效果"),
        usesSpecial: (p) => p.anyOccupied === true,
        toDef: (p): PowerAction => ({ discount: p.discount as number, vp: toByCount(p.vp as ByCountValue), ...(p.anyOccupied === true ? { anyOccupied: true } : {}) }),
        fromDef: (v) => {
            const a = v as PowerAction;
            return { discount: a.discount, vp: fromByCount(a.vp), anyOccupied: a.anyOccupied === true };
        },
    },
    {
        key: "scienceBonusLevels", group: "ability", label: "轮末学科奖励时，学科等级当作高几级", from: "圣者",
        params: [{ key: "levels", label: "高几级", kind: "int", min: 1, max: 6, default: 3 }],
        toDef: (p) => p.levels,
        fromDef: (v) => ({ levels: v as number }),
    },
    {
        key: "tunnel", group: "ability", label: "挖隧道：改造并建造时可以越过一格", from: "鼹鼠",
        params: [
            { key: "tools", label: "付几个工具", kind: "int", min: 0, max: 3, default: 1 },
            { key: "vp", label: "得几分", kind: "byCount", min: 0, max: 8, default: 4 },
            { key: "levels", label: "再任选学科前进几次（每次 1 级）", kind: "int", min: 0, max: 3, default: 0 },
        ],
        toDef: (p): Tunnel => ({ tools: p.tools as number, vp: toByCount(p.vp as ByCountValue), levels: p.levels as number }),
        fromDef: (v) => {
            const t = v as Tunnel;
            return { tools: t.tools, vp: fromByCount(t.vp), levels: t.levels };
        },
    },
    flagItem("toolBridge", "ability", "主行动：付 1 工具建一座桥，桥可以跨过陆地格", "鼹鼠"),
    flagItem("allWorkshopsCompetency", "ability", "版图上第一次有 9 座工坊时（中立工坊也算），拿一块能力板块", "僧侣（DIY 平衡）"),
    flagItem("swapTowerOnUniversity", "ability", "建出大学时，可以把自己的一座行会和一座塔楼对调位置", "奥马尔（DIY 平衡）", {
        check: (_p, record) => (record.setup === "tower" ? null : "要先把开局变体选成“多放一座中立塔楼”，不然没有塔楼可以对调"),
    }),
    {
        key: "bigBuilding", group: "ability", label: "每建成一座宫殿或大学", from: "贵族",
        params: [
            { key: "gain", label: "得到", kind: "bundle", max: GAIN_MAX },
            { key: "spades", label: "再来一次带几把免费铲子的改造并建造", kind: "byCount", min: 0, max: 4, default: 0 },
        ],
        check: (p, record) => {
            const spades = (p.spades as ByCountValue).some((n) => n > 0);
            // 开局放的那座大学也算"建成一座大学"，可那时不是任何人的回合，引擎没法"改造并建造"（随机拼派系的测试查出来的）
            if (spades && record.setup === "university") return "开局变体是“只放一座大学”时，这一项不能带免费铲子（开局放大学时还没有人的回合，建不了）";
            return Object.keys(p.gain as RecordBundle).length > 0 || spades ? null : "至少要有一样效果";
        },
        toDef: (p): BigBuilding => ({ gain: toEngineBundle(p.gain as RecordBundle), spades: toByCount(p.spades as ByCountValue) }),
        fromDef: (v) => {
            const b = v as BigBuilding;
            const gain = fromEngineBundle(b.gain);
            return gain === null ? null : { gain, spades: fromByCount(b.spades) };
        },
    },
    {
        key: "bookAction", group: "ability", label: "每做一次书本行动", from: "机械人",
        params: [
            { key: "vp", label: "得几分", kind: "int", min: 0, max: 5, default: 0 },
            { key: "levels", label: "任选学科前进几次（每次 1 级）", kind: "int", min: 0, max: 3, default: 0 },
            { key: "perBook", label: "按付的书数翻倍：付 X 本就得 X 倍的分，并且选一门学科前进 X 倍的级数", kind: "bool" },
        ],
        check: (p) => ((p.vp as number) > 0 || (p.levels as number) > 0 ? null : "至少要有一样效果"),
        toDef: (p): BookAction => ({ vp: p.vp as number, levels: p.levels as number, ...(p.perBook === true ? { perBook: true } : {}) }),
        fromDef: (v) => {
            const b = v as BookAction;
            return { vp: b.vp, levels: b.levels, perBook: b.perBook === true };
        },
    },
    flagItem("occupiedActions", "ability", "派系特殊行动（每轮一次）：做一个这轮已经有人做过的书本行动或能量行动", "机械人（DIY 平衡）", { usesSpecial: () => true }),
];

/** 按名字找清单里的一项 */
export function catalogItem(key: string): CatalogItem | undefined {
    return CATALOG.find((item) => item.key === key);
}

// ---------- 开局 ----------

/** 开局变体：四选一。null 是没有 */
export const SETUP_VARIANTS = ["tower", "university", "competency"] as const;
export type SetupVariant = typeof SETUP_VARIANTS[number];
export const SETUP_VARIANT_LABEL: Record<SetupVariant, string> = {
    tower: "多放一座中立塔楼（奥马尔）",
    university: "不放工坊，只放一座大学（僧侣）",
    competency: "开局选一块能力板块（发明家）",
};

/** 开局几项数的上限 */
export const OPENING_LIMITS = {
    /** 每门学科开局最高几级 */
    science: 5,
    /** 开局任选学科最多几次 */
    scienceChoices: 4,
    /** 开局最多几个附楼 */
    annexes: 3,
} as const;
