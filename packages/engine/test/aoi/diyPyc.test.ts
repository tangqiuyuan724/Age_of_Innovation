// "DIY@pyc"第 2 步的 4 个派系：通灵者、僧侣、航海家、哥布林，和它们用到的 3 种新规则：
//  A. 做能量行动可以改用金币付（powerActionCoins，通灵者）
//  B. 航行值一直 +N，航行轨上的标记不动（sailingBonus，僧侣）
//  C. 派系奖励里带"任选学科前进 1 级"（perSpadeLevels 哥布林，riverWorkshopLevels 航海家）
// 每一种都另外查一遍：没有这一项的派系（官方版、强化包、DIY@洛瑞）和以前一样
import { describe, it, expect } from "vitest";
import {
    ALL_FACTION_IDS, FACTIONS, PYC_FACTIONS,
    applyMove, applyPickSet, createGame, createPlayer, decisionGroup, diyFactionsOf, factionDef, factionTriggers, getLegalMoves, incomeOf,
    invariantErrors, isInReach, largestArea, pickRandomMove, powerActionCost, reachRange, sailingValue, validateMove,
    type FactionId, type FactionRules, type GameEvent, type GameState, type Move, type OfficialFactionId, type PlayerState, type PowerActionId, type SetupOptions,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withDiyTiles, withPlayer, withStructure } from "./fixtures.ts";

const PYC_ONLY: Pick<SetupOptions, "diyBalance" | "diyTiles" | "diyFactions"> =
    { diyBalance: true, diyTiles: true, diyFactions: diyFactionsOf({ luorui: false, pyc: true })! };
const BOTH_ON: Pick<SetupOptions, "diyBalance" | "diyTiles" | "diyFactions"> =
    { diyBalance: true, diyTiles: true, diyFactions: diyFactionsOf({ luorui: true, pyc: true })! };

// 3 人局：平原是哲学家（C6、E1）、沼泽是航海家（C7、A10）、森林是圣者（B6、I1）。别的派系用 as 换上去
const base = readyGame();
const plains = seatOf(base, "plains");
const swamp = seatOf(base, "swamp");
const withRules = (s: GameState, rules: Partial<SetupOptions>): GameState => {
    const { diyFactions: _old, ...rest } = s.options;
    return { ...s, options: { ...rest, ...rules } };
};
/** 官方版、强化包、DIY@洛瑞、两个都开但这个派系选洛瑞：这几种局里派系都没有新规则 */
const oldRules = (id: OfficialFactionId): GameState[] => [
    base,
    withRules(base, { enhanced: true }),
    withDiyTiles(base),
    withRules(base, { diyBalance: true, diyTiles: true, diyFactions: diyFactionsOf({ luorui: true, pyc: true, picks: { [id]: "luorui" } })! }),
];
const pycGame = withRules(base, PYC_ONLY);
/** 轮到 seat，换成 faction 这个派系，资源给够 */
const as = (faction: FactionId, s: GameState, overrides: Partial<PlayerState> = {}, seat = plains): GameState =>
    withPlayer(turnOf(s, seat), seat, { faction, coins: 30, tools: 20, power: [0, 0, 12], ...overrides });
const levelIds = (s: GameState) => s.pending.filter((d) => d.kind === "scienceLevels").map((d) => d.id);

describe("这一步做完，pyc 表里有 6 个", () => {
    it("通灵者、僧侣、航海家、哥布林、魔术师、机械人", () => {
        const done = ALL_FACTION_IDS.filter((id) => PYC_FACTIONS[id] !== undefined);
        for (const id of ["psychics", "monks", "navigators", "goblins", "illusionists", "mechas"] as const) expect(done).toContain(id);
    });
    it("只开 pyc 的局：这 4 个都用 pyc 版", () => {
        for (const id of ["psychics", "monks", "navigators", "goblins"] as const) {
            expect(PYC_ONLY.diyFactions![id]).toBe("pyc");
            expect(factionDef(id, PYC_ONLY)).toBe(PYC_FACTIONS[id]);
        }
    });
    it("两个都开：这 4 个两套都改了，默认 pyc，房主选洛瑞就是洛瑞版", () => {
        for (const id of ["psychics", "monks", "navigators", "goblins"] as const) {
            expect(BOTH_ON.diyFactions![id]).toBe("pyc");
            const picked = diyFactionsOf({ luorui: true, pyc: true, picks: { [id]: "luorui" } })!;
            expect(picked[id]).toBe("luorui");
            expect(factionDef(id, { diyBalance: true, diyTiles: true, diyFactions: picked }))
                .toEqual(factionDef(id, { diyBalance: true, diyTiles: true }));
        }
    });
    it("上一步（v42）开的 pyc 局只写了魔术师、机械人：这 4 个没写到，重放时还是官方版", () => {
        const v42: FactionRules = { diyBalance: true, diyTiles: true, diyFactions: { illusionists: "pyc", mechas: "pyc" } };
        for (const id of ["psychics", "monks", "navigators", "goblins"] as const) expect(factionDef(id, v42)).toEqual(FACTIONS[id]);
    });
});

describe("收入改成带着这局的开关取派系数值（income.ts）：没开 DIY@pyc 的局取出来的和以前一样", () => {
    it("18 个派系 × 强化包、diyBalance、diyTiles 的 8 种开法：派系的收入、每座桥的收入都还是官方表里的", () => {
        for (const id of ALL_FACTION_IDS) {
            for (const enhanced of [false, true]) for (const diyBalance of [false, true]) for (const diyTiles of [false, true]) {
                const def = factionDef(id, { enhanced, diyBalance, diyTiles });
                expect(def.income, id).toEqual(FACTIONS[id].income);
                expect(def.incomePerBridge, id).toEqual(FACTIONS[id].incomePerBridge);
            }
        }
    });
    it("同一位玩家：不传开关、传老规矩的开关，算出来的收入一样（奥马尔、河流守卫、通灵者）", () => {
        const bridges = [{ a: "C6", b: "D8", owner: plains }];
        for (const id of ["omar", "riverguards", "psychics"] as const) {
            const p = { ...base.players[plains], faction: id };
            const plain = incomeOf(p, {}, bridges);
            for (const rules of [{ enhanced: true }, { diyBalance: true }, { diyBalance: true, diyTiles: true }, { enhanced: true, diyBalance: true, diyTiles: true }]) {
                expect({ ...incomeOf(p, rules, bridges), coins: 0, power: 0, tools: 0 }, id).toEqual({ ...plain, coins: 0, power: 0, tools: 0 });
                // 板块（回合奖励板块"能量和金币"）的 DIY 数值会改金币；派系那一份不变：换成没有派系收入的发明家，差的还是一样多
                const none = { ...p, faction: "inventors" as const };
                for (const key of ["coins", "power", "tools"] as const) {
                    expect((incomeOf(p, rules, bridges)[key] ?? 0) - (incomeOf(none, rules, bridges)[key] ?? 0), `${id} ${key}`)
                        .toBe((plain[key] ?? 0) - (incomeOf(none, {}, bridges)[key] ?? 0));
                }
            }
        }
    });
});

// ---------- 通灵者 ----------

describe("pyc 通灵者", () => {
    const def = PYC_FACTIONS.psychics!;
    const s = as("psychics", pycGame, { coins: 10, power: [0, 5, 7] });
    const coins = (id: PowerActionId): Move => ({ t: "powerAction", id, pay: "coins" });

    it("数值：开局同官方（1 工具，银行 1、医学 1）；每轮收入 3 金币；能量行动能用金币付；没有特殊行动", () => {
        expect(def).toEqual({
            id: "psychics", start: { tools: 1 }, startScience: { banking: 1, medicine: 1 }, scienceChoices: 0, startAnnexes: 0,
            income: { coins: 3 }, powerActionCoins: true,
        });
        expect(def.special).toBeUndefined();
    });
    it("收入：比官方的通灵者多 3 金币，别的一样", () => {
        const p = s.players[plains];
        const official = incomeOf(p, base.options);
        const pyc = incomeOf(p, pycGame.options);
        expect(pyc.coins).toBe((official.coins ?? 0) + 3);
        expect({ ...pyc, coins: 0 }).toEqual({ ...official, coins: 0 });
    });
    it("用金币付 7 金币行动：付 4 金币（和要花的能量一样多），能量碗不动，这一格盖上 X，算主行动", () => {
        expect(powerActionCost(s, plains, "coins7")).toEqual({ power: 4, vp: 0 });
        expect(validateMove(s, plains, coins("coins7"))).toBeNull();
        const { state, events } = applyMove(s, plains, coins("coins7"));
        expect(state.players[plains].coins).toBe(10 - 4 + 7);
        expect(state.players[plains].power).toEqual([0, 5, 7]);
        expect(state.board.powerActionsUsed).toEqual(["coins7"]);
        expect(state.turn!.mainActionDone).toBe(true);
        // 花的金币单独一条事件，不和得到的 7 金币并成 "+3"
        expect(events.filter((e) => e.type === "resources")).toEqual([
            { type: "resources", seat: plains, delta: { coins: -4 }, reason: "powerAction" },
            { type: "resources", seat: plains, delta: { coins: 7 }, reason: "powerAction" },
        ]);
    });
    it("用金币付 2 工具行动：金币 -4、工具 +2，没有能量", () => {
        const { state, events } = applyMove(s, plains, coins("tools2"));
        expect(state.players[plains].coins).toBe(6);
        expect(state.players[plains].tools).toBe(22);
        expect(events.filter((e) => e.type === "resources")).toEqual([
            { type: "resources", seat: plains, delta: { coins: -4 }, reason: "powerAction" },
            { type: "resources", seat: plains, delta: { tools: 2 }, reason: "powerAction" },
        ]);
    });
    it("开了\"无视资源\"的电脑用金币付：金币不扣，日志里也不写花了金币", () => {
        const bot = as("psychics", pycGame, { coins: 0, power: [12, 0, 0], free: { resources: true } });
        expect(validateMove(bot, plains, coins("coins7"))).toBeNull();
        const { state, events } = applyMove(bot, plains, coins("coins7"));
        expect(state.players[plains].coins).toBe(7);
        expect(events.filter((e) => e.type === "resources")).toEqual([{ type: "resources", seat: plains, delta: { coins: 7 }, reason: "powerAction" }]);
    });
    it("碗 III 一点能量都没有，也能用金币做", () => {
        const empty = as("psychics", pycGame, { coins: 10, power: [12, 0, 0] });
        expect(validateMove(empty, plains, { t: "powerAction", id: "coins7" })).toBe("insufficient-power");
        expect(validateMove(empty, plains, coins("coins7"))).toBeNull();
    });
    it("金币不够：不能做；不能一半能量一半金币（指令里只有两种付法）", () => {
        const poor = as("psychics", pycGame, { coins: 3, power: [0, 9, 3] });
        expect(validateMove(poor, plains, coins("coins7"))).toBe("insufficient-resources");
        expect(validateMove(poor, plains, { t: "powerAction", id: "coins7" })).toBe("insufficient-power");
        expect(validateMove(poor, plains, coins("scholar"))).toBeNull(); // 学者行动 3 能量：3 金币正好
    });
    it("用能量付：和以前一样", () => {
        const { state, events } = applyMove(s, plains, { t: "powerAction", id: "coins7" });
        expect(state.players[plains].coins).toBe(17);
        expect(state.players[plains].power).toEqual([4, 5, 3]);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { coins: 7, power: -4 }, reason: "powerAction" });
    });
    it("用金币付的铲子行动：一样排一个能顺带建工坊的免费铲子决定", () => {
        const { state } = applyMove(s, plains, coins("spade1"));
        expect(state.players[plains].coins).toBe(6);
        expect(state.pending).toMatchObject([{ seat: plains, kind: "spades", spades: 1, canBuild: true }]);
    });
    it("这一格这轮有人做过了：用金币付也不行（通灵者没有\"做有人做过的行动\"的能力）", () => {
        const used = { ...s, board: { ...s.board, powerActionsUsed: ["coins7" as const] } };
        expect(validateMove(used, plains, coins("coins7"))).toBe("action-taken");
        expect(validateMove(used, plains, { t: "powerAction", id: "coins7", occupied: true, pay: "coins" })).toBe("bad-move");
    });
    it("主行动做过了、没轮到自己：不能做", () => {
        expect(validateMove({ ...s, turn: { ...s.turn!, mainActionDone: true } }, plains, coins("coins7"))).toBe("main-action-done");
        expect(validateMove(s, swamp, coins("coins7"))).toBe("not-your-turn");
    });
    it("没有特殊行动了（官方的 5 能量、洛瑞的 6 能量都没有）", () => {
        expect(validateMove(s, plains, { t: "specialAction", source: "faction" })).toBe("bad-move");
        expect(validateMove(as("psychics", base), plains, { t: "specialAction", source: "faction" })).toBeNull();
        expect(getLegalMoves(s, plains).some((m) => m.t === "specialAction" && m.source === "faction")).toBe(false);
    });
    it("能走的走法：每个付得起的能量行动多一条用金币付的", () => {
        const moves = getLegalMoves(s, plains).filter((m) => m.t === "powerAction");
        const paid = moves.filter((m) => m.t === "powerAction" && m.pay === "coins");
        expect(paid.length).toBeGreaterThan(0);
        expect(paid.every((m) => m.t === "powerAction" && m.occupied !== true)).toBe(true);
        for (const m of paid) expect(moves).toContainEqual({ t: "powerAction", id: (m as { id: string }).id });
    });
    it("别的派系、别的版本的通灵者：用金币付是不认识的指令，能走的走法里也没有", () => {
        for (const g of oldRules("psychics")) {
            const old = as("psychics", g, { coins: 10, power: [0, 5, 7] });
            expect(validateMove(old, plains, coins("coins7"))).toBe("bad-move");
            expect(getLegalMoves(old, plains).some((m) => m.t === "powerAction" && m.pay !== undefined)).toBe(false);
        }
        for (const id of ["goblins", "monks", "navigators", "illusionists", "mechas", "blessed"] as const) {
            const other = as(id, pycGame, { coins: 10, power: [0, 5, 7] });
            expect(validateMove(other, plains, coins("coins7")), id).toBe("bad-move");
            expect(getLegalMoves(other, plains).some((m) => m.t === "powerAction" && m.pay !== undefined), id).toBe(false);
        }
    });
});

// ---------- 僧侣 ----------

describe("pyc 僧侣", () => {
    const def = PYC_FACTIONS.monks!;
    const choice = { planning: "plains", faction: "monks", bonusTile: "coins6" } as const;

    it("数值：开局同官方（法律 1，不放工坊放大学）；航行值 +1；9 座工坊拿能力板块", () => {
        expect(def).toEqual({
            id: "monks", start: {}, startScience: { law: 1 }, scienceChoices: 0, startAnnexes: 0,
            setup: "university", sailingBonus: 1, allWorkshopsCompetency: true,
        });
    });
    it("建立玩家：身上记着航行值 +1，航行轨的标记和官方版一样在原地", () => {
        const pyc = createPlayer(0, choice, PYC_ONLY);
        const official = createPlayer(0, choice, {});
        expect(pyc.sailingBonus).toBe(1);
        expect(pyc.sailing).toBe(official.sailing);
        expect(sailingValue(pyc)).toBe(sailingValue(official) + 1);
        expect(reachRange(pyc)).toBe(reachRange(official) + 1);
        const { sailingBonus: _bonus, ...rest } = pyc;
        expect(rest).toEqual(official); // 除了这一项，和官方版的僧侣一模一样
    });
    it("别的派系、别的版本的僧侣：身上没有这一项", () => {
        for (const rules of [{}, { enhanced: true }, { diyBalance: true, diyTiles: true }, BOTH_ON, PYC_ONLY] as FactionRules[]) {
            for (const id of ALL_FACTION_IDS) {
                const pyc = id === "monks" && rules.diyFactions?.monks === "pyc";
                const p = createPlayer(0, { ...choice, faction: id }, { ...rules, expansion: true } as FactionRules);
                expect("sailingBonus" in p, `${id} ${JSON.stringify(rules)}`).toBe(pyc);
            }
        }
    });
    it("够不够得着：沼泽的 C7 和 D8 隔一格河，航行轨 0 级，有 +1 就够得着", () => {
        const monk = withPlayer(pycGame, swamp, { faction: "monks" });
        expect(isInReach(monk, swamp, "D8")).toBe(false);
        expect(isInReach(withPlayer(monk, swamp, { sailingBonus: 1 }), swamp, "D8")).toBe(true);
    });
    it("和\"河边工坊\"回合奖励板块、航行轨叠加", () => {
        const p: PlayerState = { ...pycGame.players[swamp], sailingBonus: 1, sailing: 2, bonusTile: "riverWorkshop" };
        expect(sailingValue(p)).toBe(3);
        expect(reachRange(p)).toBe(4);
    });
    it("升航行轨：还是从轨上的 0 级升到 1 级，花费、奖励和别人一样；升完航行值是 2", () => {
        const plain = as("monks", pycGame, {}, swamp);
        const monk = withPlayer(plain, swamp, { sailingBonus: 1 });
        const move: Move = { t: "advanceTrack", track: "sailing" };
        const a = applyMove(plain, swamp, move);
        const b = applyMove(monk, swamp, move);
        expect(b.events).toEqual(a.events);
        expect(b.state.players[swamp].sailing).toBe(1);
        expect(sailingValue(b.state.players[swamp])).toBe(2);
        expect({ ...b.state.players[swamp], sailingBonus: undefined }).toEqual({ ...a.state.players[swamp], sailingBonus: undefined });
    });
    it("终局最大区域：隔一格河的两座建筑，有 +1 就连成一片", () => {
        const s = withStructure(withPlayer(pycGame, swamp, { faction: "monks" }), "D8", swamp, "workshop");
        const linked = withPlayer(s, swamp, { sailingBonus: 1 });
        expect(largestArea(linked, swamp)).toBeGreaterThan(largestArea(s, swamp));
    });
    it("第一次有 9 座工坊：拿一块能力板块（和 DIY@洛瑞 的是同一项）", () => {
        const lastOne = as("monks", pycGame, { tools: 10, coins: 10, buildingsLeft: { ...base.players[plains].buildingsLeft, workshop: 1 } });
        const build: Move = { t: "terraformAndBuild", hex: "D5", spades: 1, build: true };
        const { state } = applyMove(lastOne, plains, build);
        expect(state.pending[0]).toMatchObject({ seat: plains, kind: "competency" });
        expect(state.players[plains].factionBonusUsed).toBe(true);
        expect(applyMove(withPlayer(lastOne, plains, { factionBonusUsed: true }), plains, build).state.pending).toEqual([]);
    });
});

// ---------- 航海家 ----------

describe("pyc 航海家", () => {
    const def = PYC_FACTIONS.navigators!;
    // 沼泽本来就是航海家。D5 在河边，C6 的邻居；平原的人换成航海家去建
    const s = as("navigators", pycGame, { tools: 10, coins: 10 });
    const built = (hex: string, structure: "workshop" | "guild" = "workshop"): GameEvent => ({ type: "built", seat: plains, hex, structure });

    it("数值：开局同官方（法律 3）；在河边建工坊 1 分、1 金币、任选学科 1 级", () => {
        expect(def).toEqual({
            id: "navigators", start: {}, startScience: { law: 3 }, scienceChoices: 0, startAnnexes: 0,
            riverWorkshop: { vp: 1, coins: 1 }, riverWorkshopLevels: 1,
        });
    });
    it("河边的工坊：1 分、1 金币马上给，再排一个\"任选学科前进 1 级\"", () => {
        const { state, events } = factionTriggers(s, [built("D5")]);
        expect(events).toEqual([{ type: "resources", seat: plains, delta: { vp: 1, coins: 1 }, reason: "faction" }]);
        expect(state.players[plains].vp).toBe(s.players[plains].vp + 1);
        expect(state.players[plains].coins).toBe(s.players[plains].coins + 1);
        expect(state.pending).toEqual([{ id: `faction-${s.version}-0-river-level-0`, seat: plains, kind: "scienceLevels", levels: 1 }]);
    });
    it("不在河边、建的不是工坊、开局放的工坊：什么都没有", () => {
        expect(factionTriggers(s, [built("C6")]).state).toBe(s);
        expect(factionTriggers(s, [built("D5", "guild")]).state).toBe(s);
        expect(factionTriggers({ ...s, phase: "setup" }, [built("D5")]).state.pending).toEqual([]);
    });
    it("走一遍：在 D5 改 1 铲建工坊 → 选法律 → 法律 +1", () => {
        const { state } = applyMove(s, plains, { t: "terraformAndBuild", hex: "D5", spades: 1, build: true });
        const d = state.pending[0];
        expect(d).toMatchObject({ seat: plains, kind: "scienceLevels", levels: 1 });
        expect(d.id.startsWith("faction-")).toBe(true);
        expect(validateMove(state, plains, { t: "endTurn" })).not.toBeNull(); // 先选完才能结束回合
        const after = applyMove(state, plains, { t: "decide", id: d.id, choice: { kind: "scienceLevels", discipline: "law" } }).state;
        expect(after.players[plains].science.law).toBe(s.players[plains].science.law + 1);
        expect(after.pending).toEqual([]);
    });
    it("可以放弃这 1 级", () => {
        const { state } = applyMove(s, plains, { t: "terraformAndBuild", hex: "D5", spades: 1, build: true });
        const after = applyMove(state, plains, { t: "decide", id: state.pending[0].id, choice: { kind: "scienceLevels", skip: true } }).state;
        expect(after.players[plains].science).toEqual(s.players[plains].science);
        expect(after.pending).toEqual([]);
    });
    it("和自己手上别的决定并列：先选学科还是先做别的，自己挑", () => {
        const waiting: GameState = { ...s, pending: [{ id: "x-books", seat: plains, kind: "bookColor", count: 1 }, { id: "later", seat: swamp, kind: "leech", from: plains, power: 1, vpCost: 0 }] };
        const { state } = factionTriggers(waiting, [built("D5")]);
        expect(state.pending.map((d) => d.kind)).toEqual(["scienceLevels", "bookColor", "leech"]);
        expect(decisionGroup(state).map((d) => d.kind)).toEqual(["scienceLevels", "bookColor"]);
    });
    it("别的版本的航海家：只有分和金币，不排决定", () => {
        for (const g of oldRules("navigators")) {
            const { state } = factionTriggers(as("navigators", g), [built("D5")]);
            expect(state.pending).toEqual([]);
        }
    });
});

// ---------- 哥布林 ----------

describe("pyc 哥布林", () => {
    const def = PYC_FACTIONS.goblins!;
    const s = as("goblins", pycGame, { tools: 10, coins: 10, power: [5, 5, 2] });
    const dug: GameEvent = { type: "terraformed", seat: plains, hex: "D5", from: "desert", to: "plains" }; // 沙漠 → 平原：1 铲
    const far: GameEvent = { type: "terraformed", seat: plains, hex: "A1", from: "forest", to: "plains" }; // 森林 → 平原：3 铲

    it("数值：开局同官方（1 工具，银行 1、工程 1）；每用一把铲子 1 能量、1 金币、任选学科 1 级", () => {
        expect(def).toEqual({
            id: "goblins", start: { tools: 1 }, startScience: { banking: 1, engineering: 1 }, scienceChoices: 0, startAnnexes: 0,
            perSpade: { power: 1, coins: 1 }, perSpadeLevels: 1,
        });
    });
    it("1 铲：1 能量、1 金币，排 1 个\"任选学科前进 1 级\"", () => {
        const { state, events } = factionTriggers(s, [dug]);
        expect(events).toEqual([{ type: "resources", seat: plains, delta: { power: 1, coins: 1 }, reason: "faction" }]);
        expect(state.players[plains].coins).toBe(11);
        expect(state.players[plains].power).toEqual([4, 6, 2]);
        expect(state.pending).toEqual([{ id: `faction-${s.version}-0-spade-level-0`, seat: plains, kind: "scienceLevels", levels: 1 }]);
    });
    it("3 铲：3 能量、3 金币，排 3 个，每个 1 级（可以选不同的学科）", () => {
        const { state, events } = factionTriggers(s, [far]);
        expect(events).toEqual([{ type: "resources", seat: plains, delta: { power: 3, coins: 3 }, reason: "faction" }]);
        expect(state.pending).toHaveLength(3);
        expect(state.pending.every((d) => d.kind === "scienceLevels" && d.levels === 1 && d.seat === plains)).toBe(true);
        expect(new Set(levelIds(state)).size).toBe(3);
    });
    it("同一步里改了两格（不该有，防万一）：编号不重", () => {
        const { state } = factionTriggers(s, [dug, far]);
        expect(new Set(levelIds(state)).size).toBe(4);
    });
    it("走一遍：改造并建造用 3 铲 → 3 个决定是一批，分别选银行、银行、医学", () => {
        // A1 是森林，离平原 3 铲；让它够得着：旁边放一座自己的工坊
        const hex = Object.keys(s.hexes).find((h) => s.hexes[h].terrain === "forest" && s.hexes[h].structure === null
            && validateMove(s, plains, { t: "terraformAndBuild", hex: h, spades: 3, build: false }) === null);
        if (hex === undefined) throw new Error("找不到够得着的森林格");
        let state = applyMove(s, plains, { t: "terraformAndBuild", hex, spades: 3, build: false }).state;
        expect(decisionGroup(state)).toHaveLength(3);
        const before = s.players[plains].science;
        for (const discipline of ["banking", "banking", "medicine"] as const) {
            state = applyMove(state, plains, { t: "decide", id: decisionGroup(state)[0].id, choice: { kind: "scienceLevels", discipline } }).state;
        }
        expect(state.pending).toEqual([]);
        expect(state.players[plains].science.banking).toBe(before.banking + 2);
        expect(state.players[plains].science.medicine).toBe(before.medicine + 1);
    });
    it("能量行动的铲子也算：用在 D5，再选学科", () => {
        const rich = as("goblins", pycGame, { tools: 10, coins: 10, power: [0, 0, 12] });
        let state = applyMove(rich, plains, { t: "powerAction", id: "spade1" }).state;
        state = applyMove(state, plains, { t: "decide", id: state.pending[0].id, choice: { kind: "spades", hex: "D5", build: false } }).state;
        expect(state.pending).toMatchObject([{ seat: plains, kind: "scienceLevels", levels: 1 }]);
        expect(state.pending[0].id).toMatch(/^faction-\d+-\d+-spade-level-0$/);
    });
    it("轮末科学奖励的铲子也算：先选完学科，才进下一轮", () => {
        // 所有人都 pass 了，科学奖励阶段，哥布林有 1 把只能改造的免费铲子
        const goblin = withPlayer(pycGame, plains, { faction: "goblins" });
        const passed: GameState = {
            ...goblin,
            phase: "scienceBonus", turn: null, nextTurnOrder: [plains, swamp, seatOf(base, "forest")],
            players: goblin.players.map((p) => ({ ...p, passed: true })),
            pending: [{ id: "science-1-x", seat: plains, kind: "spades", spades: 1, canBuild: false }],
        };
        const dugState = applyMove(passed, plains, { t: "decide", id: "science-1-x", choice: { kind: "spades", hex: "D5", build: false } }).state;
        expect(dugState.round).toBe(passed.round);
        expect(dugState.phase).toBe("scienceBonus");
        expect(dugState.pending).toMatchObject([{ seat: plains, kind: "scienceLevels", levels: 1 }]);
        const chosen = applyMove(dugState, plains, { t: "decide", id: dugState.pending[0].id, choice: { kind: "scienceLevels", discipline: "engineering" } }).state;
        expect(chosen.round).toBe(passed.round + 1);
        expect(chosen.players[plains].science.engineering).toBe(passed.players[plains].science.engineering + 1);
    });
    it("别的版本的哥布林：只有金币（洛瑞再加能量），不排决定", () => {
        for (const g of oldRules("goblins")) {
            const { state } = factionTriggers(as("goblins", g), [far]);
            expect(state.pending).toEqual([]);
        }
    });
    it("别的派系改造：什么都没有", () => {
        expect(factionTriggers(as("monks", pycGame), [far]).state.pending).toEqual([]);
        expect(factionTriggers(pycGame, [far]).events).toEqual([]);
    });
});

// ---------- 整局 ----------

/** 随机对局用的随机数：同一个种子每次挑的都一样 */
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

/**
 * 开一局选组合的 4 人局，前 4 组的派系换成 factions（原来在别的组里的换过去，7 组还是 7 个不一样的派系），
 * 4 个人依次选这 4 组，然后随机打到结束，每一步查不变量。返回最后的局面，和路上见过的事
 */
function playOutWith(factions: OfficialFactionId[], rules: Partial<SetupOptions>, seed: number) {
    const options: SetupOptions = { playerCount: 4, mapId: "aoi-base", setupMode: { kind: "sets" }, ...rules };
    let state = createGame(options, `pyc-${seed}`);
    const sets = state.board.setupSets!.map((x) => ({ ...x }));
    factions.forEach((f, i) => {
        const j = sets.findIndex((x) => x.faction === f);
        if (j >= 0) sets[j].faction = sets[i].faction;
        sets[i].faction = f;
    });
    state = { ...state, board: { ...state.board, setupSets: sets } };
    for (let i = 0; i < factions.length; i++) state = applyPickSet(state, state.pending[0].seat, sets[i].id);
    const random = randomFrom(seed);
    const seen = { coinPaid: 0, spadeLevels: 0, riverLevels: 0, steps: 0 };
    while (state.phase !== "ended") {
        if (seen.steps++ > 8000) throw new Error("走了太多步");
        const seat = state.pending[0]?.seat ?? state.turn!.seat;
        const move = pickRandomMove(state, getLegalMoves(state, seat), random);
        const before = new Set(state.pending.map((d) => d.id));
        state = applyMove(state, seat, move).state;
        expect(invariantErrors(state), `第 ${seen.steps} 步 ${JSON.stringify(move)}`).toEqual([]);
        if (move.t === "powerAction" && move.pay === "coins") seen.coinPaid++;
        for (const d of state.pending) {
            if (before.has(d.id)) continue;
            if (d.id.includes("-spade-level-")) seen.spadeLevels++;
            if (d.id.includes("-river-level-")) seen.riverLevels++;
        }
    }
    return { state, seen };
}

describe("整局随机对局：4 个人就用这 4 个派系", () => {
    const FOUR: OfficialFactionId[] = ["psychics", "monks", "navigators", "goblins"];
    for (const [name, rules] of [["只开 pyc", PYC_ONLY], ["两个都开", BOTH_ON], ["只开 pyc + 强化包 + 扩展", { ...PYC_ONLY, enhanced: true, expansion: true }]] as const) {
        it(`${name}：打到结束，三种新规则路上都碰到过`, () => {
            const total = { coinPaid: 0, spadeLevels: 0, riverLevels: 0 };
            for (const seed of [1, 2, 3]) {
                const { state, seen } = playOutWith(FOUR, rules, seed);
                expect(state.phase).toBe("ended");
                expect(state.players.map((p) => p.faction).sort()).toEqual([...FOUR].sort());
                expect(state.players.find((p) => p.faction === "monks")!.sailingBonus).toBe(1);
                expect(state.players.filter((p) => p.sailingBonus !== undefined)).toHaveLength(1);
                total.coinPaid += seen.coinPaid;
                total.spadeLevels += seen.spadeLevels;
                total.riverLevels += seen.riverLevels;
            }
            expect(total.coinPaid).toBeGreaterThan(0);
            expect(total.spadeLevels).toBeGreaterThan(0);
            expect(total.riverLevels).toBeGreaterThan(0);
        }, 120_000);
    }
    it("同样 4 个派系、不开 DIY@pyc：一条用金币付的都没有，也没有这两种决定", () => {
        for (const rules of [{}, { diyBalance: true, diyTiles: true }]) {
            const { state, seen } = playOutWith(FOUR, rules, 7);
            expect(state.phase).toBe("ended");
            expect(seen).toMatchObject({ coinPaid: 0, spadeLevels: 0, riverLevels: 0 });
            expect(state.players.every((p) => p.sailingBonus === undefined)).toBe(true);
        }
    }, 120_000);
});
