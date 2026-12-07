// "DIY 平衡"补全第 3 步（SetupOptions.diyTiles）：过去与未来扩展的机械人、城市规划师。
// 每处都测两边：开了是 DIY 版；没开、或者只开了老的 diyBalance（以前的 DIY 对局），还是官方的。
import { describe, it, expect } from "vitest";
import {
    applyMove, createGame, factionCityRewards, factionDef, getLegalMoves, upgradeWorkshopOptions, validateMove,
    type FactionId, type GameState, type HexId, type Move, type PlayerState,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withDiy, withDiyTiles, withPlayer, withStructure } from "./fixtures.ts";

const base = readyGame();
const plains = seatOf(base, "plains"); // 工坊在 C6、E1
const swamp = seatOf(base, "swamp");
/** 轮到 plains，换成 faction 这个派系，资源给够 */
const as = (faction: FactionId, s: GameState, overrides: Partial<PlayerState> = {}): GameState =>
    withPlayer(turnOf(s, plains), plains, {
        faction, coins: 30, tools: 20, power: [0, 0, 12], books: { banking: 3, law: 3, engineering: 3, medicine: 0 }, ...overrides,
    });
/** 这局翻开的书本行动换成这 3 个 */
const withBooks = (s: GameState, ids: GameState["board"]["bookActions"], used: GameState["board"]["bookActionsUsed"] = []): GameState =>
    ({ ...s, board: { ...s.board, bookActions: ids, bookActionsUsed: used } });

const diy = withDiyTiles(base);
const oldDiy = withDiy(base);

describe("开关：只有 diyTiles 才换成 DIY 版", () => {
    it("机械人", () => {
        expect(factionDef("mechas").bookAction).toEqual({ vp: 3, levels: 1 });
        expect(factionDef("mechas", { diyBalance: true }).bookAction).toEqual({ vp: 3, levels: 1 });
        expect(factionDef("mechas", { diyBalance: true, diyTiles: true }).bookAction).toEqual({ vp: 1, levels: 1, perBook: true });
        expect(factionDef("mechas", { diyTiles: true }).occupiedActions).toBe(true);
        expect(factionDef("mechas").occupiedActions).toBeUndefined();
        // 开局不变：工程 2 级、1 解锁
        expect(factionDef("mechas", { diyTiles: true }).start).toEqual({ unlocks: 1 });
    });
    it("城市规划师", () => {
        expect(factionDef("urbaneers").start).toEqual({});
        expect(factionDef("urbaneers", { diyBalance: true }).city).toEqual({ power: 3, freeGuild: true });
        expect(factionDef("urbaneers", { diyTiles: true }).start).toEqual({ books: { gray: 1 } });
        expect(factionDef("urbaneers", { diyTiles: true }).city).toEqual({ power: 3, freeGuild: true, schoolGuildVp: 1 });
    });
    it("别的扩展派系不变", () => {
        for (const id of ["aristocrats", "riverguards", "libellas", "futurists"] as const) {
            expect(factionDef(id, { diyBalance: true, diyTiles: true })).toEqual(factionDef(id));
        }
    });
});

describe("机械人 DIY：书本行动付 X 本书，得 X 分、一门学科前进 X 级", () => {
    const books = (n: number) => ({ banking: n });
    for (const [id, cost] of [["levels2", 1], ["coins6", 2], ["spade3", 3]] as const) {
        it(`${id}（付 ${cost} 本）：${cost} 分，一个"前进 ${cost} 级"的决策`, () => {
            const s = withBooks(as("mechas", diy), ["levels2", "coins6", "spade3"]);
            const { state, events } = applyMove(s, plains, { t: "bookAction", id, books: books(cost) });
            expect(events).toContainEqual({ type: "resources", seat: plains, delta: { vp: cost }, reason: "faction" });
            const mine = state.pending.filter((d) => d.id.startsWith("faction-"));
            expect(mine).toEqual([{ id: expect.stringMatching(/-level-0$/), seat: plains, kind: "scienceLevels", levels: cost }]);
            // 书本行动自己排的决策在前面
            expect(state.pending[state.pending.length - 1]).toBe(mine[0]);
        });
    }
    it("官方、老的 DIY 局：还是 3 分、1 级", () => {
        for (const g of [base, oldDiy]) {
            const s = withBooks(as("mechas", g), ["levels2", "coins6", "spade3"]);
            const { state, events } = applyMove(s, plains, { t: "bookAction", id: "spade3", books: books(3) });
            expect(events).toContainEqual({ type: "resources", seat: plains, delta: { vp: 3 }, reason: "faction" });
            expect(state.pending.filter((d) => d.id.startsWith("faction-"))).toMatchObject([{ kind: "scienceLevels", levels: 1 }]);
        }
    });
});

describe("机械人 DIY：派系特殊行动，做一个这轮已经有人做过的书本行动或能量行动", () => {
    const used = (g: GameState) => withBooks(as("mechas", g), ["levels2", "coins6", "spade3"], ["coins6"]);
    const occupiedBook: Move = { t: "bookAction", id: "coins6", books: { banking: 2 }, occupied: true };
    const plainBook: Move = { t: "bookAction", id: "coins6", books: { banking: 2 } };

    it("有人做过的书本行动：平常做不了，写 occupied 能做", () => {
        expect(validateMove(used(diy), plains, plainBook)).toBe("action-taken");
        expect(validateMove(used(diy), plains, occupiedBook)).toBeNull();
    });
    it("书照付，照样拿行动的东西和 X 分 X 级；行动格不再盖叉，记下派系特殊行动用过了；算主行动", () => {
        const s = used(diy);
        const { state, events } = applyMove(s, plains, occupiedBook);
        const p = state.players[plains];
        expect(p.books.banking).toBe(s.players[plains].books.banking - 2);
        expect(p.coins).toBe(s.players[plains].coins + 7); // DIY 版「金币」7 金币
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { vp: 2 }, reason: "faction" });
        expect(p.specialsUsed).toContain("faction");
        expect(state.board.bookActionsUsed).toEqual(["coins6"]);
        expect(state.turn!.mainActionDone).toBe(true);
    });
    it("没人做过的不能写 occupied；官方机械人、老的 DIY 局、别的派系都不能", () => {
        expect(validateMove(used(diy), plains, { t: "bookAction", id: "levels2", books: { banking: 1 }, occupied: true })).toBe("bad-move");
        expect(validateMove(used(base), plains, occupiedBook)).toBe("bad-move");
        expect(validateMove(used(oldDiy), plains, occupiedBook)).toBe("bad-move");
        const other = withBooks(as("philosophers", diy), ["levels2", "coins6", "spade3"], ["coins6"]);
        expect(validateMove(other, plains, occupiedBook)).toBe("bad-move");
    });
    it("能量行动也能做：不少花能量、不得分", () => {
        const s = { ...used(diy), board: { ...used(diy).board, powerActionsUsed: ["coins7" as const] } };
        expect(validateMove(s, plains, { t: "powerAction", id: "coins7" })).toBe("action-taken");
        const { state, events } = applyMove(s, plains, { t: "powerAction", id: "coins7", occupied: true });
        expect(state.players[plains].power).toEqual([4, 0, 8]); // coins7 花 4 能量
        expect(state.players[plains].vp).toBe(s.players[plains].vp);
        expect(events.filter((e) => e.type === "resources" && e.reason === "faction")).toEqual([]);
        expect(state.players[plains].specialsUsed).toContain("faction");
        expect(state.board.powerActionsUsed).toEqual(["coins7"]);
    });
    it("每轮一次：书本行动、能量行动合起来算", () => {
        const s = { ...used(diy), board: { ...used(diy).board, powerActionsUsed: ["coins7" as const] } };
        const after = withPlayer(s, plains, { specialsUsed: ["faction"] });
        expect(validateMove(after, plains, occupiedBook)).toBe("action-taken");
        expect(validateMove(after, plains, { t: "powerAction", id: "coins7", occupied: true })).toBe("action-taken");
    });
    it("getLegalMoves 列出有人做过的书本行动（occupied）；机械人没有别的派系特殊行动", () => {
        const legal = getLegalMoves(used(diy), plains);
        expect(legal).toContainEqual(occupiedBook);
        expect(legal.some((m) => m.t === "bookAction" && m.id === "coins6" && m.occupied !== true)).toBe(false);
        expect(legal.some((m) => m.t === "specialAction" && m.source === "faction")).toBe(false);
        expect(getLegalMoves(used(base), plains).some((m) => m.t === "bookAction" && m.id === "coins6")).toBe(false);
    });
});

describe("城市规划师 DIY：开局多 1 本任选颜色的书", () => {
    /** 开一局固定组合的扩展局，plains 拿城市规划师，打到开局的书要选颜色为止 */
    function setupBooks(options: { diyBalance?: boolean; diyTiles?: boolean }): number[] {
        const counts: number[] = [];
        let g = createGame({ playerCount: 3, mapId: "aoi-base", setupMode: { kind: "sets" }, expansion: true, ...options }, "diy3-urb");
        // 只留一个城市规划师（别的组合里有的话换成发明家）
        const sets = g.board.setupSets.map((s, i) => (i === 0 ? { ...s, faction: "urbaneers" as const } : s.faction === "urbaneers" ? { ...s, faction: "inventors" as const } : s));
        g = { ...g, board: { ...g.board, setupSets: sets } };
        // 放完初始工坊以后进入第 1 轮，开局的书、学科这些决策还在队列里：打到队列空为止
        for (let step = 0; step < 200 && (g.phase === "setup" || g.pending.length > 0); step++) {
            const d = g.pending[0];
            if (d?.kind === "bookColor" && d.id.startsWith("setup-book-")) {
                const p = g.players[d.seat];
                if (p.faction === "urbaneers") counts.push(d.count);
            }
            const seat = d?.seat ?? g.turn?.seat;
            if (seat === undefined) break;
            const move = getLegalMoves(g, seat)[0];
            if (move === undefined) break;
            g = applyMove(g, seat, move).state;
        }
        return counts;
    }
    it("开了 diyTiles：城市规划师那一份多 1 本", () => {
        const official = setupBooks({});
        const mine = setupBooks({ diyBalance: true, diyTiles: true });
        expect(mine.length).toBe(1);
        expect(mine[0]).toBe((official[0] ?? 0) + 1);
        expect(setupBooks({ diyBalance: true })).toEqual(official);
    });
});

describe("城市规划师 DIY：组成城市时，工坊升行会，或者学校降行会并得 1 分", () => {
    const rewarded = (s: GameState) => factionCityRewards({ ...s, pending: [] }, plains, -1, "city-test");
    const decision = (s: GameState): GameState => ({ ...s, pending: [{ id: "g", seat: plains, kind: "upgradeWorkshop", schoolVp: 1 }] });
    const at = (hex: HexId): Move => ({ t: "decide", id: "g", choice: { kind: "upgradeWorkshop", hex } });
    /** C6 是学校：规划板上少一座学校 */
    const withSchool = (s: GameState): GameState => {
        const t = withStructure(s, "C6", plains, "school");
        const left = t.players[plains].buildingsLeft;
        return withPlayer(t, plains, { buildingsLeft: { ...left, workshop: left.workshop + 1, school: left.school - 1 } });
    };

    it("决策带 schoolVp；官方、老的 DIY 局不带", () => {
        expect(rewarded(as("urbaneers", diy)).state.pending).toEqual([{ id: "city-test-guild", seat: plains, kind: "upgradeWorkshop", schoolVp: 1 }]);
        expect(rewarded(as("urbaneers", base)).state.pending).toEqual([{ id: "city-test-guild", seat: plains, kind: "upgradeWorkshop" }]);
        expect(rewarded(as("urbaneers", oldDiy)).state.pending).toEqual([{ id: "city-test-guild", seat: plains, kind: "upgradeWorkshop" }]);
    });
    it("能选的建筑：工坊和学校都列出来", () => {
        const s = decision(withSchool(as("urbaneers", diy)));
        expect(upgradeWorkshopOptions(s, plains)).toEqual(["E1"]);
        expect(upgradeWorkshopOptions(s, plains, true)).toEqual(["C6", "E1"]);
        expect(getLegalMoves(s, plains)).toEqual([at("C6"), at("E1"), { t: "decide", id: "g", choice: { kind: "upgradeWorkshop", skip: true } }]);
    });
    it("学校降成行会：学校放回规划板、行会拿走，得 1 分，算建了一座行会", () => {
        const s = decision(withSchool(as("urbaneers", diy)));
        expect(validateMove(s, plains, at("C6"))).toBeNull();
        const { state, events } = applyMove(s, plains, at("C6"));
        const before = s.players[plains];
        const p = state.players[plains];
        expect(state.hexes.C6.structure).toMatchObject({ owner: plains, type: "guild" });
        expect(p.buildingsLeft.school).toBe(before.buildingsLeft.school + 1);
        expect(p.buildingsLeft.guild).toBe(before.buildingsLeft.guild - 1);
        expect(p.buildingsLeft.workshop).toBe(before.buildingsLeft.workshop);
        expect(p.vp).toBe(before.vp + 1);
        expect(events).toEqual([
            { type: "downgraded", seat: plains, hex: "C6", from: "school", to: "guild" },
            { type: "resources", seat: plains, delta: { vp: 1 }, reason: "faction" },
        ]);
        expect(state.turn!.builtHexes).toContain("C6");
        expect(state.pending).toEqual([]);
    });
    it("工坊升行会照旧，不得分", () => {
        const s = decision(withSchool(as("urbaneers", diy)));
        const { state, events } = applyMove(s, plains, at("E1"));
        expect(state.players[plains].vp).toBe(s.players[plains].vp);
        expect(events).toEqual([{ type: "upgraded", seat: plains, hex: "E1", from: "workshop", to: "guild" }]);
    });
    it("不带 schoolVp（官方）时学校不行；别人的学校、规划板上没有行会都不行", () => {
        const official = { ...withSchool(as("urbaneers", base)), pending: [{ id: "g", seat: plains, kind: "upgradeWorkshop" as const }] };
        expect(validateMove(official, plains, at("C6"))).toBe("cannot-upgrade");
        const s = decision(withSchool(as("urbaneers", diy)));
        const theirs = withStructure(s, "C7", swamp, "school");
        expect(validateMove(theirs, plains, at("C7"))).toBe("no-own-building");
        const noGuild = withPlayer(s, plains, { buildingsLeft: { ...s.players[plains].buildingsLeft, guild: 0 } });
        expect(validateMove(noGuild, plains, at("C6"))).toBe("limit-reached");
    });
});
