// 随机拼派系（M7-2）：清单里的能力官方从没这样拼过，拼在一起会不会把游戏弄坏？
// 用清单随机拼出一批派系（每个参数在最小、最大、中间里挑），每个都要过校验，再过准入测试（随机对局、不变量、存读、重放）。
// 另外有几个"每一项都拉满"的派系，多打几局。
//
// 这份测试查出来三件事（见《改动说明-M7-2-1》）：
//  1. "只放一座大学"的开局 + "建成宫殿或大学时给免费铲子"：开局放大学时没有人的回合，引擎建不了。已经在清单里禁掉（catalog 的 bigBuilding）。
//  2. 一局里没有人要放初始工坊时（比如 2 人局，两边都是"只放大学"或者熔岩族），引擎排出一个空的决策，局就卡住了。
//     引擎 setup.ts 的问题，12-08 修了。准入测试也加了"开局配对"（和每个别的派系各打一个 2 人局的开局），以后这类问题能自己查出来。
//  3. 同一回合在同一格先建工坊、再用"组城时免费升成行会"把它升级，回合结束时邻居的吸能决策编号重复。
//     官方的城市规划师也会碰到，是引擎 endturn 的问题。下面拼派系时先不勾"免费升成行会"，最后有一条 it.fails 记着它。
import { afterAll, describe, expect, it } from "vitest";
import {
    ALL_FACTION_IDS, applyMove, clearFactions, factionDef, geometryOf, invariantErrors, neighbors, type GameState, type SetupMode, type SetupOptions,
} from "@aoi/engine/aoi";
import {
    CATALOG, OPENING_LIMITS, SETUP_VARIANTS, START_MAX, acceptFaction, recordId, registerRecord, validateRecord,
    type BundleLimits, type CatalogItem, type FactionRecord, type ParamSpec, type Params, type RecordBundle,
} from "../src/index.ts";
import { draftGame, placeAll, randomFrom, seatOf, turnOf, withStructure } from "./helpers.ts";

afterAll(() => clearFactions());

/** 开局配对的对手：官方 18 个派系（这份测试没有登记包里写成代码的民间派系） */
const OPPONENTS = ALL_FACTION_IDS.length;

const MODES: SetupMode[] = [{ kind: "sets" }, { kind: "draft", order: "snake" }, { kind: "draft", order: "snake", all: true }];
/** 一起开的开关轮着换 */
const SWITCHES: Partial<SetupOptions>[] = [
    {}, { expansion: true }, { expansion: true, diyBalance: true, diyTiles: true }, { enhanced: true }, { expansion: true, enhanced: true, diyBalance: true, diyTiles: true },
];

type Pick = "min" | "max" | "random";

function bundle(max: BundleLimits, random: () => number, pick: Pick): RecordBundle {
    const out: RecordBundle = {};
    for (const [key, limit] of Object.entries(max) as [keyof RecordBundle, number][]) {
        if (pick === "max") out[key] = limit;
        else if (pick === "random" && random() < 0.4) out[key] = 1 + Math.floor(random() * limit);
    }
    return out;
}

function param(spec: ParamSpec, random: () => number, pick: Pick): Params[string] {
    const int = (min: number, max: number) => (pick === "min" ? min : pick === "max" ? max : min + Math.floor(random() * (max - min + 1)));
    switch (spec.kind) {
        case "int": return spec.key === "schoolGuildVp" ? 0 : int(spec.min, spec.max);
        // 上面说的第 3 件事：先不勾"免费升成行会"（它由对照测试里的城市规划师盖着）
        case "bool": return spec.key === "freeGuild" ? false : pick === "max" ? true : pick === "min" ? false : random() < 0.5;
        case "bundle": return bundle(spec.max, random, pick);
        case "byCount": return [int(spec.min, spec.max), int(spec.min, spec.max), int(spec.min, spec.max), int(spec.min, spec.max)];
    }
}

const paramsOf = (item: CatalogItem, random: () => number, pick: Pick): Params =>
    Object.fromEntries(item.params.map((spec) => [spec.key, param(spec, random, pick)]));

/** 拼一个派系：include 决定清单里的每一项要不要；不合法的项（没效果、缺前提、抢特殊行动的位置）换参数重来，还不行就不要 */
function build(name: string, setup: FactionRecord["setup"], random: () => number, pick: Pick, include: (item: CatalogItem) => boolean): FactionRecord {
    const record: FactionRecord = {
        v: 1, name, art: null,
        start: bundle(START_MAX, random, pick),
        startScience: pick === "min" ? {} : {
            banking: pick === "max" ? OPENING_LIMITS.science : Math.floor(random() * (OPENING_LIMITS.science + 1)),
            medicine: pick === "max" ? OPENING_LIMITS.science : Math.floor(random() * 3),
            ...(pick === "max" ? { law: OPENING_LIMITS.science, engineering: OPENING_LIMITS.science } : {}),
        },
        scienceChoices: pick === "min" ? 0 : pick === "max" ? OPENING_LIMITS.scienceChoices : Math.floor(random() * (OPENING_LIMITS.scienceChoices + 1)),
        startAnnexes: pick === "min" ? 0 : pick === "max" ? OPENING_LIMITS.annexes : Math.floor(random() * (OPENING_LIMITS.annexes + 1)),
        setup, abilities: [], template: null,
    };
    for (const item of CATALOG) {
        if (!include(item)) continue;
        for (let attempt = 0; attempt < 30; attempt++) {
            // 拉满的派系第一次全取最大；不合法（比如和别的项抢位置）就改成随机再试
            const params = paramsOf(item, random, attempt === 0 ? pick : "random");
            const next = { ...record, abilities: [...record.abilities, { item: item.key, params }] };
            if (validateRecord(next).length === 0) {
                record.abilities = next.abilities;
                break;
            }
        }
    }
    return record;
}

describe("随机拼出来的派系", () => {
    const random = randomFrom(20261208);
    const setups: FactionRecord["setup"][] = [null, null, ...SETUP_VARIANTS];
    for (let i = 0; i < 25; i++) {
        const density = 0.25 + 0.5 * random();
        const record = build(`随机${i + 1}`, setups[i % setups.length], random, "random", () => random() < density);
        const playerCount = 2 + (i % 4);
        const mode = MODES[i % MODES.length];
        const items = record.abilities.map((a) => a.item).join("、") || "没有能力";
        it(`第 ${i + 1} 个（${record.setup ?? "普通开局"}；${items}）：${playerCount} 人打一局`, () => {
            expect(validateRecord(record)).toEqual([]);
            const id = registerRecord(record);
            expect(id).toBe(recordId(record));
            const report = acceptFaction(id, { playerCounts: [playerCount], modes: [mode], options: SWITCHES[i % SWITCHES.length], seed: `combo-${i}` });
            expect(report.errors).toEqual([]);
            expect(report.games).toHaveLength(1);
            expect(report.openings).toBe(OPPONENTS); // 开局配对：和每个别的派系各打一个 2 人局的开局
        }, 120_000);
    }
});

describe("每一项都拉满的派系", () => {
    // “派系特殊行动”只有一个位置，三种占法各来一个；开局变体四种各配一次。这种派系一局要走很多步，每个只打一局
    const cases: { special: string; setup: FactionRecord["setup"]; players: number; mode: SetupMode }[] = [
        { special: "special", setup: "tower", players: 2, mode: MODES[0] },
        { special: "occupiedActions", setup: "university", players: 2, mode: MODES[2] },
        { special: "powerAction", setup: "competency", players: 3, mode: MODES[1] },
        { special: "special", setup: null, players: 5, mode: MODES[2] },
    ];
    for (const [i, { special, setup, players, mode }] of cases.entries()) {
        const random = randomFrom(1000 + i);
        // 先放占位置的那一项，别的后放：后放的抢不到位置，会自动换成不占位置的参数，或者不要
        const record = build(`拉满${i + 1}`, setup, random, "max", (item) => item.key === special);
        const rest = build("x", setup, random, "max", (item) => item.key !== special);
        for (const ability of rest.abilities) {
            const next = { ...record, abilities: [...record.abilities, ability] };
            if (validateRecord(next).length === 0) record.abilities = next.abilities;
        }
        it(`特殊行动的位置给“${special}”，开局变体 ${setup ?? "没有"}：选了 ${record.abilities.length} 项，${players} 人打一局`, () => {
            expect(validateRecord(record)).toEqual([]);
            // 除了抢位置的、缺塔楼的、和"只放大学"冲突的，别的都选上了
            expect(record.abilities.length).toBeGreaterThanOrEqual(CATALOG.length - 4);
            const id = registerRecord(record);
            expect(factionDef(id).start).toMatchObject({ coins: 10, tools: 5 });
            const report = acceptFaction(id, { playerCounts: [players], modes: [mode], options: { expansion: true, diyBalance: true, diyTiles: true }, seed: `max-${i}` });
            expect(report.errors).toEqual([]);
            expect(report.games).toHaveLength(1);
        }, 240_000);
    }
});

describe("什么都没有的派系", () => {
    it("一项能力都不选、开局什么都不多拿：四种开局变体各打三局", () => {
        for (const setup of [null, ...SETUP_VARIANTS]) {
            const record = build(`白板${setup ?? ""}`.slice(0, 12), setup, randomFrom(1), "min", () => false);
            expect(validateRecord(record)).toEqual([]);
            const report = acceptFaction(registerRecord(record), { playerCounts: [3], seed: `blank-${setup}` });
            expect(report.errors, String(setup)).toEqual([]);
            expect(report.games, String(setup)).toHaveLength(3);
        }
    }, 240_000);
});

describe("一局里没有人要放初始工坊（12-08 修的引擎问题）", () => {
    it("2 人局，两边都是“只放一座大学”：选完派系就轮到放大学，照常进第 1 轮", () => {
        const a = registerRecord({ ...build("只放大学甲", "university", randomFrom(1), "min", () => false) });
        const b = registerRecord({ ...build("只放大学乙", "university", randomFrom(2), "min", () => false) });
        const start = draftGame([{ faction: a }, { faction: b }]);
        expect(invariantErrors(start)).toEqual([]);
        expect(start.pending[0]).toMatchObject({ kind: "placeBuilding", structure: "university" });
        const { state, placed } = placeAll(start);
        expect(placed.map((x) => x.structure)).toEqual(["university", "university"]);
        expect(state.round).toBe(1);
        expect(invariantErrors(state)).toEqual([]);
    });
    it("2 人局，一边“只放一座大学”、一边僧侣；三种开局方式各打一整局", () => {
        const id = registerRecord({ ...build("只放大学丙", "university", randomFrom(3), "min", () => false) });
        // 换种子直到对手抽到僧侣不现实，这里靠"开局配对"：对手里有僧侣，要全部顺利
        const report = acceptFaction(id, { playerCounts: [2], seed: "no-workshops" });
        expect(report.errors).toEqual([]);
        expect(report.games).toHaveLength(3);
        expect(report.openings).toBe(OPPONENTS);
    }, 120_000);
});

// 下面这条是 it.fails：里面写的是"应该成立"的事，现在不成立，所以整条算通过；
// 等引擎修好了（秋源在 main 上照规则书改，再合过来），里面成立了，这条反而会报错，那时把 it.fails 改回 it，并把上面绕开的地方放开。
describe("已知的引擎问题（等 main 上修好合过来）", () => {
    it.fails("同一回合在同一格先建工坊、再免费升成行会，回合结束时邻居的吸能决策编号不应该重复", () => {
        // 官方的城市规划师也会这样；这里直接摆出"这一回合在 H7 建了又升了"的局面
        const game = placeAll(draftGame([{ faction: "urbaneers" }, { faction: "goblins" }], { expansion: true })).state;
        const me = seatOf(game, "urbaneers");
        const other = seatOf(game, "goblins");
        const mine = Object.keys(game.hexes).find((id) => game.hexes[id].structure?.owner === me)!;
        const beside = neighbors(geometryOf(game), mine).find((id) => game.hexes[id] !== undefined && game.hexes[id].structure === null)!;
        // 别人的一座工坊挨着它，这样回合结束时有人能吸能
        const withNeighbor = withStructure(game, beside, other, "workshop");
        const ready: GameState = { ...turnOf(withNeighbor, me), round: 1, turn: { seat: me, mainActionDone: true, builtHexes: [mine, mine] } };
        const ids = applyMove(ready, me, { t: "endTurn" }).state.pending.map((d) => d.id);
        expect(ids.length).toBeGreaterThan(0);
        expect(new Set(ids).size).toBe(ids.length); // 现在是两个一样的 leech-…
    });
});
