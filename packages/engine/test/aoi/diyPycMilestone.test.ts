// "DIY@pyc"第 3b 步：新规则 F（建筑能量值合计每到 N 的倍数，拿派系奖励）、G（那一次的铲子和免费工坊可达范围 +N），
// 做完猫人族、蜥蜴、城市规划师。每一种都另外查一遍：没有这一项的派系（官方、强化包、DIY@洛瑞）和以前一样
import { describe, it, expect } from "vitest";
import {
    FACTIONS, PYC_FACTIONS,
    applyMove, applyPickSet, buildingPowerTotal, createGame, createPlayer, decisionGroup, diyFactionsOf, factionCityRewards, factionDef,
    getLegalMoves, invariantErrors, isInReach, milestones, pickRandomMove, validateMove,
    type Decision, type FactionId, type GameEvent, type GameState, type HexId, type OfficialFactionId, type PlayerState,
    type SetupOptions, type StructureType,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withDiyTiles, withPlayer, withStructure } from "./fixtures.ts";

const PYC_ONLY: Pick<SetupOptions, "diyBalance" | "diyTiles" | "diyFactions"> =
    { diyBalance: true, diyTiles: true, diyFactions: diyFactionsOf({ luorui: false, pyc: true })! };
const BOTH_ON: Pick<SetupOptions, "diyBalance" | "diyTiles" | "diyFactions"> =
    { diyBalance: true, diyTiles: true, diyFactions: diyFactionsOf({ luorui: true, pyc: true })! };

// 3 人局：沼泽（座位 0）C7、A10 两座工坊；平原（座位 1）C6、E1；森林（座位 2）B6、I1
const base = readyGame();
const plains = seatOf(base, "plains");
const swamp = seatOf(base, "swamp");
const withRules = (s: GameState, rules: Partial<SetupOptions>): GameState => {
    const { diyFactions: _old, ...rest } = s.options;
    return { ...s, options: { ...rest, ...rules } };
};
const pycGame = withRules(base, PYC_ONLY);
/** 官方版、强化包、DIY@洛瑞、两个都开但这个派系选洛瑞 */
const oldRules = (id: OfficialFactionId): GameState[] => [
    base,
    withRules(base, { enhanced: true }),
    withDiyTiles(base),
    withRules(base, { diyBalance: true, diyTiles: true, diyFactions: diyFactionsOf({ luorui: true, pyc: true, picks: { [id]: "luorui" } })! }),
];
/** 轮到 seat，换成 faction，资源给够 */
const as = (faction: FactionId, s: GameState, overrides: Partial<PlayerState> = {}, seat = plains): GameState =>
    withPlayer(turnOf(s, seat), seat, { faction, coins: 30, tools: 20, power: [2, 4, 2], ...overrides });
/** 在 hex 上放 seat 的一座 type（neutral / annex 可选） */
const put = (s: GameState, hex: HexId, seat: number, type: StructureType, more: { neutral?: boolean; annex?: boolean } = {}): GameState => ({
    ...s,
    hexes: { ...s.hexes, [hex]: { ...s.hexes[hex], structure: { owner: seat, type, neutral: more.neutral ?? false, annex: more.annex ?? false, city: null } } },
});
/** 空的格子（不在 skip 里），从版图上按顺序取 */
const emptyHexes = (s: GameState, n: number, skip: HexId[] = []): HexId[] =>
    Object.keys(s.hexes).filter((h) => s.hexes[h].structure === null && !skip.includes(h)).slice(0, n);
/** 平原玩家的建筑能量值合计凑到 total：在空格子上补工坊（已有 C6、E1 两座工坊 = 2） */
const powered = (s: GameState, total: number): GameState => {
    let t = s;
    for (const h of emptyHexes(s, total - buildingPowerTotal(s, plains))) t = put(t, h, plains, "workshop");
    return t;
};
const kinds = (ds: Decision[]) => ds.map((d) => d.kind);

describe("数值", () => {
    it("猫人族：开局同官方（银行 1、医学 1），2 个附楼；每到 7 的倍数学科 3 次、1 本书；组城没有奖励", () => {
        expect(PYC_FACTIONS.felines).toEqual({
            id: "felines", start: {}, startScience: { banking: 1, medicine: 1 }, scienceChoices: 0, startAnnexes: 2,
            milestone: { every: 7, reward: { levels: 3, books: 1 } },
        });
    });
    it("蜥蜴：开局自选学科 2 次，2 个附楼；每到 7 的倍数 1 把免费铲子和免费工坊，范围 +1；组城没有奖励", () => {
        expect(PYC_FACTIONS.lizards).toEqual({
            id: "lizards", start: {}, startScience: {}, scienceChoices: 2, startAnnexes: 2,
            milestone: { every: 7, reward: { spadeAndWorkshop: true, reach: 1 } },
        });
    });
    it("城市规划师：开局同官方（法律 1、银行 1），2 个附楼；每到 7 的倍数 3 能量，工坊升行会或学校降行会（不得分）；组城没有奖励", () => {
        expect(PYC_FACTIONS.urbaneers).toEqual({
            id: "urbaneers", start: {}, startScience: { law: 1, banking: 1 }, scienceChoices: 0, startAnnexes: 2,
            milestone: { every: 7, reward: { power: 3, freeGuild: true, schoolGuildVp: 0 } },
        });
    });
    it("建立玩家：手上 2 个附楼，身上没有 milestones（第一次拿到时才写）", () => {
        for (const faction of ["felines", "lizards", "urbaneers"] as const) {
            const p = createPlayer(0, { planning: "plains", faction, bonusTile: "coins6" }, { ...PYC_ONLY, expansion: true } as never);
            expect(p.annexes, faction).toBe(2);
            expect("milestones" in p).toBe(false);
        }
    });
    it("这一步做完，pyc 表里有 9 个；两个都开时这 3 个默认 pyc", () => {
        expect(Object.keys(PYC_FACTIONS).sort()).toEqual(
            ["felines", "goblins", "illusionists", "lizards", "mechas", "monks", "navigators", "psychics", "urbaneers"]);
        for (const id of ["felines", "lizards", "urbaneers"] as const) expect(BOTH_ON.diyFactions![id]).toBe("pyc");
    });
    it("官方、强化包、DIY@洛瑞 的派系都没有 milestone；组城奖励没有 reach", () => {
        for (const id of Object.keys(FACTIONS) as OfficialFactionId[]) {
            for (const rules of [{}, { enhanced: true }, { diyBalance: true }, { diyBalance: true, diyTiles: true }]) {
                const def = factionDef(id, rules);
                expect(def.milestone, id).toBeUndefined();
                expect(def.city?.reach, id).toBeUndefined();
            }
        }
    });
});

describe("建筑能量值合计", () => {
    it("工坊 1、行会 2、宫殿 3；附楼 +1；中立建筑也算；别人的不算", () => {
        expect(buildingPowerTotal(base, plains)).toBe(2); // C6、E1 两座工坊
        let s = put(base, "D5", plains, "guild");
        expect(buildingPowerTotal(s, plains)).toBe(4);
        s = put(s, "C6", plains, "palace", { annex: true });
        expect(buildingPowerTotal(s, plains)).toBe(4 - 1 + 4);
        s = put(s, "D6", plains, "tower", { neutral: true });
        expect(buildingPowerTotal(s, plains)).toBe(9);
        expect(buildingPowerTotal(s, swamp)).toBe(2);
    });
});

describe("milestones：每到 7 的倍数给一次", () => {
    const felines = as("felines", pycGame);
    it("6：没有", () => {
        const s = powered(felines, 6);
        expect(milestones(s)).toEqual({ state: s, events: [] });
    });
    it("7：事件、马上给的书、3 个学科前进 + 选书的颜色，记下拿到第 1 个", () => {
        const s = powered(felines, 7);
        const { state, events } = milestones(s);
        expect(events).toEqual([
            { type: "milestone", seat: plains, value: 7 },
            { type: "resources", seat: plains, delta: { books: { gray: 1 } }, reason: "faction" },
        ]);
        const id = `faction-${s.version}-milestone-1`;
        expect(state.pending).toEqual([
            { id: `${id}-level-0`, seat: plains, kind: "scienceLevels", levels: 1 },
            { id: `${id}-level-1`, seat: plains, kind: "scienceLevels", levels: 1 },
            { id: `${id}-level-2`, seat: plains, kind: "scienceLevels", levels: 1 },
            { id: `${id}-books`, seat: plains, kind: "bookColor", count: 1 },
        ]);
        expect(state.players[plains].milestones).toBe(1);
    });
    it("拿过的不再给：还是 7、到了 13 都没有；14 给第 2 个", () => {
        const once = milestones(powered(felines, 7)).state;
        const cleared = { ...once, pending: [] };
        expect(milestones(cleared).events).toEqual([]);
        expect(milestones(powered(cleared, 13)).events).toEqual([]);
        const { events, state } = milestones(powered(cleared, 14));
        expect(events[0]).toEqual({ type: "milestone", seat: plains, value: 14 });
        expect(state.players[plains].milestones).toBe(2);
        expect(state.pending[0].id).toBe(`faction-${cleared.version}-milestone-2-level-0`);
    });
    it("一步跨过两个（6 → 15）：7、14 各给一次，编号不重", () => {
        const { events, state } = milestones(powered(felines, 15));
        expect(events.filter((e) => e.type === "milestone")).toEqual([
            { type: "milestone", seat: plains, value: 7 }, { type: "milestone", seat: plains, value: 14 },
        ]);
        expect(state.pending).toHaveLength(8);
        expect(new Set(state.pending.map((d) => d.id)).size).toBe(8);
        expect(state.players[plains].milestones).toBe(2);
    });
    it("合计变少（降级）再升回来：不重复给", () => {
        const s = withPlayer(powered(felines, 6), plains, { milestones: 1 }); // 以前到过 7，现在掉到 6
        expect(milestones(powered(s, 7)).events).toEqual([]);
    });
    it("排在队列最前面，和这个人别的决定并列", () => {
        const s: GameState = {
            ...powered(felines, 7),
            pending: [
                { id: "x-books", seat: plains, kind: "bookColor", count: 1 },
                { id: "later", seat: swamp, kind: "leech", from: plains, power: 1, vpCost: 0 },
            ],
        };
        const { state } = milestones(s);
        expect(kinds(state.pending)).toEqual(["scienceLevels", "scienceLevels", "scienceLevels", "bookColor", "bookColor", "leech"]);
        expect(decisionGroup(state)).toHaveLength(5);
    });
    it("开局摆放时、游戏结束以后不查", () => {
        for (const phase of ["setup", "ended"] as const) {
            const s = { ...powered(felines, 7), phase };
            expect(milestones(s)).toEqual({ state: s, events: [] });
        }
    });
    it("没有这项能力的派系：合计多少都没有（官方、强化包、DIY@洛瑞 的猫人族、蜥蜴、城市规划师，pyc 的别的派系）", () => {
        for (const id of ["felines", "lizards", "urbaneers"] as const) {
            for (const g of oldRules(id)) {
                const s = powered(as(id, g), 15);
                expect(milestones(s), `${id}`).toEqual({ state: s, events: [] });
            }
        }
        for (const id of ["goblins", "monks", "illusionists", "blessed"] as const) {
            const s = powered(as(id, pycGame), 15);
            expect(milestones(s), id).toEqual({ state: s, events: [] });
        }
    });
});

describe("走一遍（applyMove）", () => {
    it("猫人族建第 7 点：先付钱建好，再排奖励；选完 3 次学科、书的颜色才能结束回合", () => {
        // 合计 6，C6 旁边 D5（沙漠）改 1 铲建工坊就是 7
        let s = powered(as("felines", pycGame), 6);
        s = applyMove(s, plains, { t: "terraformAndBuild", hex: "D5", spades: 1, build: true }).state;
        expect(s.players[plains].milestones).toBe(1);
        expect(kinds(decisionGroup(s))).toEqual(["scienceLevels", "scienceLevels", "scienceLevels", "bookColor"]);
        expect(validateMove(s, plains, { t: "endTurn" })).not.toBeNull();
        for (const discipline of ["law", "law", "engineering"] as const) {
            const d = decisionGroup(s).find((x) => x.kind === "scienceLevels")!;
            s = applyMove(s, plains, { t: "decide", id: d.id, choice: { kind: "scienceLevels", discipline } }).state;
        }
        const book = s.pending[0];
        s = applyMove(s, plains, { t: "decide", id: book.id, choice: { kind: "bookColor", books: { medicine: 1 } } }).state;
        expect(s.pending).toEqual([]);
        expect(validateMove(s, plains, { t: "endTurn" })).toBeNull();
    });
    it("放附楼也算：合计 6，放一个附楼到 7", () => {
        const s = powered(as("felines", pycGame), 6);
        const { state, events } = applyMove(s, plains, { t: "placeAnnex", hex: "C6" });
        expect(events).toContainEqual({ type: "milestone", seat: plains, value: 7 });
        expect(state.players[plains].annexes).toBe(s.players[plains].annexes - 1);
    });
    it("官方版的猫人族照样建第 7 点：什么都没有", () => {
        const s = powered(as("felines", base), 6);
        const { state, events } = applyMove(s, plains, { t: "terraformAndBuild", hex: "D5", spades: 1, build: true });
        expect(events.some((e) => e.type === "milestone")).toBe(false);
        expect(state.pending).toEqual([]);
        expect("milestones" in state.players[plains]).toBe(false);
    });
});

describe("pyc 蜥蜴：铲子和免费工坊范围 +1，可以不在同一格", () => {
    // 沼泽（座位 0）换成蜥蜴：C7、A10 两座工坊。航行 0 时 E8（森林，离沼泽 2 铲）、D8（沼泽）要隔一格河，够不着；范围 +1 就够得着
    const lizard = as("lizards", pycGame, {}, swamp);
    const reward = (s: GameState) => milestones(powered7(s)).state;
    const powered7 = (s: GameState): GameState => {
        let t = s;
        for (const h of emptyHexes(s, 5, ["D8", "E8", "D7", "E7", "D9", "E9"])) t = put(t, h, swamp, "workshop");
        return t;
    };
    it("拿到的铲子决定带 reach 1、能顺带建、免费工坊", () => {
        const s = reward(lizard);
        expect(buildingPowerTotal(powered7(lizard), swamp)).toBe(7);
        expect(s.pending).toEqual([
            { id: `faction-${lizard.version}-milestone-1-spade`, seat: swamp, kind: "spades", spades: 1, canBuild: true, freeWorkshop: true, reach: 1 },
        ]);
    });
    it("够得着的范围 +1：E8 平常够不着，这一次够得着", () => {
        const s = reward(lizard);
        expect(isInReach(s, swamp, "E8")).toBe(false);
        expect(isInReach(s, swamp, "E8", 1)).toBe(true);
        const id = s.pending[0].id;
        expect(validateMove(s, swamp, { t: "decide", id, choice: { kind: "spades", hex: "E8", build: false, use: 1 } })).toBeNull();
        // 同样的决定去掉 reach（就是官方蜥蜴组城的那一次）：够不着
        const plain = { ...s, pending: [{ ...s.pending[0], reach: undefined }] as Decision[] };
        expect(validateMove(plain, swamp, { t: "decide", id, choice: { kind: "spades", hex: "E8", build: false, use: 1 } })).toBe("not-in-reach");
    });
    it("铲子用在 E8，免费工坊建在另一格 D8（也只有 +1 才够得着）", () => {
        let s = reward(lizard);
        s = applyMove(s, swamp, { t: "decide", id: s.pending[0].id, choice: { kind: "spades", hex: "E8", build: false, use: 1 } }).state;
        const rest = s.pending[0];
        expect(rest).toMatchObject({ kind: "spades", spades: 0, freeWorkshop: true, reach: 1, seat: swamp });
        const coins = s.players[swamp].coins;
        s = applyMove(s, swamp, { t: "decide", id: rest.id, choice: { kind: "spades", hex: "D8", build: true } }).state;
        expect(s.hexes.D8.structure).toMatchObject({ owner: swamp, type: "workshop" });
        expect(s.players[swamp].coins).toBe(coins); // 免费
        expect(s.hexes.E8.terrain).not.toBe(base.hexes.E8.terrain); // 改了 1 铲
    });
    it("放弃铲子，免费工坊还留着", () => {
        let s = reward(lizard);
        s = applyMove(s, swamp, { t: "decide", id: s.pending[0].id, choice: { kind: "spades", skip: true } }).state;
        expect(s.pending[0]).toMatchObject({ kind: "spades", spades: 0, freeWorkshop: true, reach: 1 });
    });
    it("官方、DIY@洛瑞 的蜥蜴组城那一次：决定还是原来的样子，没有 reach", () => {
        for (const g of [base, withDiyTiles(base)]) {
            const s = withPlayer(g, swamp, { faction: "lizards" });
            const { state } = factionCityRewards({ ...s, pending: [] }, swamp, -1, "city-test");
            const spade = state.pending.find((d) => d.kind === "spades")!;
            expect(spade).toEqual({ id: "city-test-spade", seat: swamp, kind: "spades", spades: 1, canBuild: true, freeWorkshop: true });
        }
    });
    it("pyc 蜥蜴组成城市：没有派系奖励了", () => {
        const s = withPlayer(pycGame, swamp, { faction: "lizards" });
        expect(factionCityRewards({ ...s, pending: [] }, swamp, -1, "city-test")).toEqual({ state: { ...s, pending: [] }, events: [] });
    });
});

describe("pyc 城市规划师：3 能量，工坊升行会或学校降行会（不得分）", () => {
    const urb = as("urbaneers", pycGame);
    it("马上 3 能量，排一个升行会的决定（学校也能选，得 0 分）", () => {
        const s = powered(urb, 7);
        const { state, events } = milestones(s);
        expect(events).toEqual([
            { type: "milestone", seat: plains, value: 7 },
            { type: "resources", seat: plains, delta: { power: 3 }, reason: "faction" },
        ]);
        expect(state.pending).toEqual([{ id: `faction-${s.version}-milestone-1-guild`, seat: plains, kind: "upgradeWorkshop", schoolVp: 0 }]);
    });
    it("把学校降成行会：不得分，不写得分的事件；学校回规划板、行会少一座", () => {
        let s = put(powered(urb, 5), "D5", plains, "school"); // 5 + 2 = 7
        s = milestones(s).state;
        const before = s.players[plains];
        const { state, events } = applyMove(s, plains, { t: "decide", id: s.pending[0].id, choice: { kind: "upgradeWorkshop", hex: "D5" } });
        expect(state.hexes.D5.structure!.type).toBe("guild");
        expect(state.players[plains].vp).toBe(before.vp);
        expect(events.some((e) => e.type === "resources" && e.reason === "faction")).toBe(false);
        expect(state.players[plains].buildingsLeft.school).toBe(before.buildingsLeft.school + 1);
        expect(state.players[plains].buildingsLeft.guild).toBe(before.buildingsLeft.guild - 1);
    });
    it("把工坊升成行会：合计 +1，可能又到下一个倍数", () => {
        let s = withPlayer(powered(urb, 13), plains, { milestones: 1 });
        s = { ...s, pending: [{ id: "u-guild", seat: plains, kind: "upgradeWorkshop", schoolVp: 0 }] };
        const { state, events } = applyMove(s, plains, { t: "decide", id: "u-guild", choice: { kind: "upgradeWorkshop", hex: "C6" } });
        expect(events).toContainEqual({ type: "milestone", seat: plains, value: 14 });
        expect(state.pending[0]).toMatchObject({ kind: "upgradeWorkshop", schoolVp: 0 });
    });
});

// ---------- 整局 ----------

function randomFrom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 4 人局选组合，前 4 组的派系换成 factions，随机打到结束，每一步查不变量；数路上碰到的 */
function playOutWith(factions: OfficialFactionId[], rules: Partial<SetupOptions>, seed: number) {
    const options: SetupOptions = { playerCount: 4, mapId: "aoi-base", setupMode: { kind: "sets" }, ...rules };
    let state = createGame(options, `pyc3-${seed}`);
    const sets = state.board.setupSets!.map((x) => ({ ...x }));
    factions.forEach((f, i) => {
        const j = sets.findIndex((x) => x.faction === f);
        if (j >= 0) sets[j].faction = sets[i].faction;
        sets[i].faction = f;
    });
    state = { ...state, board: { ...state.board, setupSets: sets } };
    for (let i = 0; i < factions.length; i++) state = applyPickSet(state, state.pending[0].seat, sets[i].id);
    const random = randomFrom(seed);
    const seen = { milestones: 0, steps: 0 };
    while (state.phase !== "ended") {
        if (seen.steps++ > 8000) throw new Error("走了太多步");
        const seat = state.pending[0]?.seat ?? state.turn!.seat;
        const move = pickRandomMove(state, getLegalMoves(state, seat), random);
        const result = applyMove(state, seat, move);
        state = result.state;
        expect(invariantErrors(state), `第 ${seen.steps} 步 ${JSON.stringify(move)}`).toEqual([]);
        seen.milestones += result.events.filter((e: GameEvent) => e.type === "milestone").length;
    }
    return { state, seen };
}

describe("整局随机对局：猫人族、蜥蜴、城市规划师 + 一个别的派系", () => {
    const FOUR: OfficialFactionId[] = ["felines", "lizards", "urbaneers", "goblins"];
    for (const [name, rules] of [["只开 pyc（开扩展）", { ...PYC_ONLY, expansion: true }], ["两个都开 + 强化包（开扩展）", { ...BOTH_ON, enhanced: true, expansion: true }]] as const) {
        it(`${name}：打到结束，路上到过 7 的倍数`, () => {
            let total = 0;
            for (const seed of [1, 2, 3]) {
                const { state, seen } = playOutWith(FOUR, rules, seed);
                expect(state.phase).toBe("ended");
                total += seen.milestones;
                for (const p of state.players) {
                    if (p.faction === "goblins") expect("milestones" in p).toBe(false);
                }
            }
            expect(total).toBeGreaterThan(0);
        }, 120_000);
    }
    it("同样的派系、不开 DIY@pyc（官方、DIY@洛瑞）：一次都没有", () => {
        for (const rules of [{ expansion: true }, { diyBalance: true, diyTiles: true, expansion: true }]) {
            const { state, seen } = playOutWith(FOUR, rules, 7);
            expect(state.phase).toBe("ended");
            expect(seen.milestones).toBe(0);
            expect(state.players.every((p) => !("milestones" in p))).toBe(true);
        }
    }, 120_000);
});
