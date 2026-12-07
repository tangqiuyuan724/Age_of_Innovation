// "DIY 平衡"的板块部分（SetupOptions.diyTiles）第 2 步：有新效果的 8 处
// （宫殿板块 2、4、5、6、9、11、12，能力板块「4 能量」）。
// 每处都测两边：开了是 DIY 版；没开、或者只开了老的 diyBalance（以前的 DIY 对局），还是官方的。
import { describe, it, expect } from "vitest";
import {
    COMPETENCY_ROW_REWARD, applyMove, applyPalaceTile, applySpecialAction, applyTerraformAndBuild, applyUpgrade, collectIncome,
    competencyDef, getLegalMoves, incomeOf, palaceIncomeLevels, palaceTileDef, validateMove, validateSpecialAction,
    type Decision, type GameState, type PalaceTileId, type ResourceBundle,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withDiy, withDiyTiles, withPlayer, withStructure } from "./fixtures.ts";

// 平原玩家的工坊在 C6 和 E1
const base = readyGame();
const plains = seatOf(base, "plains");
const game = withPlayer(turnOf(base, plains), plains, { tools: 10, coins: 20, scholars: 2 });
const diy = withDiyTiles(game);
/** 以前开了"DIY 平衡"的局：只有 diyBalance，没有 diyTiles */
const oldDiy = withDiy(game);

/** 平原玩家的宫殿已经建好，宫殿板块是 tile */
function withPalace(state: GameState, tile: PalaceTileId): GameState {
    const p = state.players[plains];
    return withPlayer(state, plains, { palaceTile: tile, buildingsLeft: { ...p.buildingsLeft, palace: 0 } });
}

/** 在 C6 升级出宫殿、选宫殿板块 tile（建宫殿时的奖励这时候给） */
function buildPalace(state: GameState, tile: PalaceTileId): GameState {
    const s = withPlayer(withStructure(state, "C6", plains, "guild"), plains, { palaceTile: null });
    return applyPalaceTile(applyUpgrade(s, plains, "C6", "palace").state, plains, tile).state;
}

/** 宫殿板块那一份收入：有这块宫殿板块和没有的收入相减 */
function palaceIncome(state: GameState, tile: PalaceTileId): ResourceBundle {
    const p = withPalace(state, tile).players[plains];
    const all = incomeOf(p, state.options);
    const none = incomeOf({ ...p, palaceTile: null }, state.options);
    const diff: Record<string, number> = {};
    for (const k of ["power", "coins", "tools", "scholars", "vp"] as const) {
        const n = (all[k] ?? 0) - (none[k] ?? 0);
        if (n !== 0) diff[k] = n;
    }
    const books = (all.books?.gray ?? 0) - (none.books?.gray ?? 0);
    return books === 0 ? diff : { ...diff, books: { gray: books } };
}

const kinds = (pending: Decision[]) => pending.map((d) => d.kind);

describe("宫殿板块 2：收入 4 能量；特殊行动 2 把铲子或者航行轨前进 1 格", () => {
    const official = withPalace(game, 2);
    const mine = withPalace(diy, 2);

    it("收入：官方没有，DIY 4 能量", () => {
        expect(palaceIncome(game, 2)).toEqual({});
        expect(palaceIncome(diy, 2)).toEqual({ power: 4 });
        expect(palaceIncome(oldDiy, 2)).toEqual({});
    });
    it("官方：不写 pick，2 把铲子；写了 pick 不认", () => {
        expect(validateSpecialAction(official, plains, "palace:2")).toBeNull();
        expect(validateSpecialAction(official, plains, "palace:2", undefined, "spades")).toBe("bad-move");
        expect(applySpecialAction(official, plains, "palace:2").state.pending[0]).toMatchObject({ kind: "spades", spades: 2 });
    });
    it("DIY：一定要写 pick", () => {
        expect(validateSpecialAction(mine, plains, "palace:2")).toBe("bad-move");
        expect(validateSpecialAction(mine, plains, "palace:2", undefined, "spades")).toBeNull();
        expect(validateSpecialAction(mine, plains, "palace:2", undefined, "sailing")).toBeNull();
    });
    it("DIY 选铲子：排 2 把免费铲子的改造并建造，航行轨不动", () => {
        const { state } = applySpecialAction(mine, plains, "palace:2", undefined, "spades");
        expect(state.pending[0]).toMatchObject({ kind: "spades", spades: 2, canBuild: true });
        expect(state.players[plains].sailing).toBe(mine.players[plains].sailing);
        expect(state.turn!.mainActionDone).toBe(true);
        expect(state.players[plains].specialsUsed).toEqual(["palace:2"]);
    });
    it("DIY 选航行：航行轨免费前进 1 格（照常拿奖励），不排铲子", () => {
        const { state, events } = applySpecialAction(mine, plains, "palace:2", undefined, "sailing");
        expect(state.players[plains].sailing).toBe(mine.players[plains].sailing + 1);
        expect(kinds(state.pending)).not.toContain("spades");
        expect(events).toContainEqual({ type: "track", seat: plains, track: "sailing", from: 0, to: 1 });
        // 航行轨不付钱：金币、学者都不少
        expect(state.players[plains].coins).toBeGreaterThanOrEqual(mine.players[plains].coins);
        expect(state.turn!.mainActionDone).toBe(true);
    });
    it("DIY：航行轨到顶了不能选航行，还能选铲子", () => {
        const top = withPlayer(mine, plains, { sailing: 3 });
        expect(validateSpecialAction(top, plains, "palace:2", undefined, "sailing")).toBe("limit-reached");
        expect(validateSpecialAction(top, plains, "palace:2", undefined, "spades")).toBeNull();
    });
    it("DIY：getLegalMoves 里两种选法都有，官方只有不写 pick 的", () => {
        const legal = getLegalMoves(mine, plains).filter((m) => m.t === "specialAction" && m.source === "palace:2");
        expect(legal).toEqual([
            { t: "specialAction", source: "palace:2", pick: "spades" },
            { t: "specialAction", source: "palace:2", pick: "sailing" },
        ]);
        expect(getLegalMoves(official, plains).filter((m) => m.t === "specialAction" && m.source === "palace:2"))
            .toEqual([{ t: "specialAction", source: "palace:2" }]);
    });
    it("只开了老的 diyBalance：还是官方的", () => {
        expect(validateSpecialAction(withPalace(oldDiy, 2), plains, "palace:2")).toBeNull();
    });
});

describe("宫殿板块 4：没有收入；建宫殿时 1 把免费铲子、1 工具", () => {
    it("收入：官方 2 能量，DIY 没有", () => {
        expect(palaceIncome(game, 4)).toEqual({ power: 2 });
        expect(palaceIncome(diy, 4)).toEqual({});
    });
    it("DIY：建宫殿时 1 工具，排一次 1 把免费铲子的改造并建造", () => {
        const before = withPlayer(withStructure(diy, "C6", plains, "guild"), plains, { palaceTile: null });
        const s = buildPalace(diy, 4);
        expect(s.players[plains].tools).toBe(applyUpgrade(before, plains, "C6", "palace").state.players[plains].tools + 1);
        expect(s.pending.find((d) => d.kind === "spades")).toMatchObject({ spades: 1, canBuild: true });
    });
    it("官方：建宫殿时什么都不给", () => {
        const s = buildPalace(game, 4);
        expect(kinds(s.pending)).not.toContain("spades");
    });
    it("DIY：特殊行动还是免费把工坊升成行会", () => {
        const s = withPalace(diy, 4);
        const { state } = applySpecialAction(s, plains, "palace:4", "E1");
        expect(state.hexes.E1.structure!.type).toBe("guild");
    });
});

describe("宫殿板块 5：建宫殿时拿的能力板块，那一格学科多 1 级、书多 1 本", () => {
    const grid = base.board.competencyGrid;
    const tile = grid.law[0]; // 法律那一列第 1 行：官方 3 级、0 本书
    const take = (state: GameState) => {
        const s = buildPalace(state, 5);
        const d = s.pending.find((x) => x.kind === "competency")!;
        return { s, d, after: applyMove(s, plains, { t: "decide", id: d.id, choice: { kind: "competency", tile } }).state };
    };
    it("DIY：选能力板块的决策上写着多给多少", () => {
        expect(take(diy).d).toMatchObject({ kind: "competency", extra: { levels: 1, books: 1 } });
        expect(take(game).d).not.toHaveProperty("extra");
    });
    it("DIY：法律比官方多前进 1 级、多拿 1 本法律书", () => {
        // 平原玩家是哲学家：拿能力板块本来就多 1 本这一列的书，两边都有，所以比两边的差
        const gained = (r: ReturnType<typeof take>) => ({
            levels: r.after.players[plains].science.law - r.s.players[plains].science.law,
            books: r.after.players[plains].books.law - r.s.players[plains].books.law,
        });
        const official = gained(take(game));
        const mine = gained(take(diy));
        expect(official.levels).toBe(COMPETENCY_ROW_REWARD[0].levels);
        expect(mine).toEqual({ levels: official.levels + 1, books: official.books + 1 });
    });
    it("DIY：升级出学校时拿的能力板块不多给", () => {
        const s = withStructure(diy, "C6", plains, "guild");
        const { state } = applyUpgrade(s, plains, "C6", "school");
        expect(state.pending.find((d) => d.kind === "competency")).not.toHaveProperty("extra");
    });
});

describe("宫殿板块 6：特殊行动任选学科一共前进 3 级", () => {
    it("官方：一个决策，一门学科前进 2 级", () => {
        const { state } = applySpecialAction(withPalace(game, 6), plains, "palace:6");
        expect(state.pending.filter((d) => d.kind === "scienceLevels")).toEqual([
            expect.objectContaining({ kind: "scienceLevels", levels: 2 }),
        ]);
    });
    it("DIY：三个决策，每个 1 级，编号只差最后的序号（算同一批）", () => {
        const s = withPalace(diy, 6);
        const { state } = applySpecialAction(s, plains, "palace:6");
        const levels = state.pending.filter((d) => d.kind === "scienceLevels");
        expect(levels).toHaveLength(3);
        expect(levels.every((d) => d.kind === "scienceLevels" && d.levels === 1)).toBe(true);
        expect(levels.map((d) => d.id)).toEqual([0, 1, 2].map((i) => `special-${s.version}-level-${i}`));
    });
    it("DIY：三级可以都给同一门", () => {
        let s = applySpecialAction(withPalace(diy, 6), plains, "palace:6").state;
        const start = s.players[plains].science.banking;
        for (let i = 0; i < 3; i++) {
            const d = s.pending.find((x) => x.kind === "scienceLevels")!;
            s = applyMove(s, plains, { t: "decide", id: d.id, choice: { kind: "scienceLevels", discipline: "banking" } }).state;
        }
        expect(s.players[plains].science.banking).toBe(start + 3);
    });
});

describe("宫殿板块 9：飞一次 3 分，再任选一门学科前进 1 级", () => {
    it("官方：5 分，不排学科", () => {
        const s = withPalace(game, 9);
        const { state } = applyTerraformAndBuild(s, plains, "E3", 0, true, true);
        expect(state.players[plains].vp - s.players[plains].vp).toBe(5);
        expect(kinds(state.pending)).not.toContain("scienceLevels");
    });
    it("DIY：3 分，排一个学科前进 1 级", () => {
        const s = withPalace(diy, 9);
        const { state, events } = applyTerraformAndBuild(s, plains, "E3", 0, true, true);
        expect(state.players[plains].vp - s.players[plains].vp).toBe(3);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { scholars: -1, vp: 3 }, reason: "flight" });
        expect(state.pending).toContainEqual({ id: `build-${s.version}-flight`, seat: plains, kind: "scienceLevels", levels: 1 });
    });
    it("DIY：不飞就不给", () => {
        const s = withPalace(diy, 9);
        const { state } = applyTerraformAndBuild(s, plains, "D5", 1, false);
        expect(kinds(state.pending)).not.toContain("scienceLevels");
    });
    it("DIY：带免费铲子的改造并建造飞过去也给", () => {
        const s: GameState = { ...withPalace(diy, 9), pending: [{ id: "sp", seat: plains, kind: "spades", spades: 2, canBuild: true }] };
        const { state } = applyMove(s, plains, { t: "decide", id: "sp", choice: { kind: "spades", hex: "E3", build: true, flight: true } });
        expect(state.players[plains].vp - s.players[plains].vp).toBe(3);
        expect(state.pending).toContainEqual(expect.objectContaining({ id: "sp-flight", kind: "scienceLevels", levels: 1 }));
    });
});

describe("宫殿板块 11：收入改成一门学科前进 2 级", () => {
    it("收入的资源：官方 1 工具，DIY 没有", () => {
        expect(palaceIncome(game, 11)).toEqual({ tools: 1 });
        expect(palaceIncome(diy, 11)).toEqual({});
    });
    it("DIY：收入阶段排一个「一门学科前进 2 级」", () => {
        const s = { ...withPalace(diy, 11), round: 3 };
        expect(palaceIncomeLevels(s.players[plains], s.options)).toBe(2);
        expect(collectIncome(s).pending).toContainEqual({ id: `income-3-${plains}-palace`, seat: plains, kind: "scienceLevels", levels: 2 });
    });
    it("官方、宫殿还没建好：不排", () => {
        const official = { ...withPalace(game, 11), round: 3 };
        expect(collectIncome(official).pending.filter((d) => d.seat === plains && d.id.endsWith("-palace"))).toEqual([]);
        const notBuilt = { ...withPlayer(diy, plains, { palaceTile: 11 }), round: 3 };
        expect(palaceIncomeLevels(notBuilt.players[plains], notBuilt.options)).toBe(0);
    });
    it("DIY：建宫殿时还是拿城市板块", () => {
        expect(buildPalace(diy, 11).pending.find((d) => d.kind === "cityTile")).toMatchObject({ cityId: -1 });
    });
});

describe("宫殿板块 12：没有收入；特殊行动 8 能量，不算主行动；每建一座工坊 2 分不变", () => {
    it("收入：官方 8 能量，DIY 没有", () => {
        expect(palaceIncome(game, 12)).toEqual({ power: 8 });
        expect(palaceIncome(diy, 12)).toEqual({});
    });
    it("官方没有特殊行动", () => {
        expect(validateSpecialAction(withPalace(game, 12), plains, "palace:12")).toBe("bad-move");
    });
    it("DIY：8 能量，做完还能做主行动；同一轮不能再用", () => {
        const s = withPalace(diy, 12);
        const { state, events } = applySpecialAction(s, plains, "palace:12");
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { power: 8 }, reason: "specialAction" });
        expect(state.turn!.mainActionDone).toBe(false);
        expect(validateMove(state, plains, { t: "terraformAndBuild", hex: "D5", spades: 1, build: true })).toBeNull();
        expect(validateSpecialAction(state, plains, "palace:12")).toBe("action-taken");
    });
    it("DIY：主行动做过了就不能用（和通灵者一样）", () => {
        const s = withPalace(diy, 12);
        const done = { ...s, turn: { ...s.turn!, mainActionDone: true } };
        expect(validateSpecialAction(done, plains, "palace:12")).toBe("main-action-done");
    });
    it("DIY：工坊得分不变", () => {
        expect(palaceTileDef(12, { diyTiles: true }).action).toEqual(palaceTileDef(12).action);
    });
});

describe("能力板块「4 能量」：DIY 改成 6 能量，不算主行动", () => {
    const owning = (state: GameState) => withPlayer(state, plains, { competencies: ["actionPower4"] });
    it("官方：4 能量，算主行动", () => {
        const { state, events } = applySpecialAction(owning(game), plains, "competency:actionPower4");
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { power: 4 }, reason: "specialAction" });
        expect(state.turn!.mainActionDone).toBe(true);
    });
    it("DIY：6 能量，做完还能做主行动", () => {
        const { state, events } = applySpecialAction(owning(diy), plains, "competency:actionPower4");
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { power: 6 }, reason: "specialAction" });
        expect(state.turn!.mainActionDone).toBe(false);
        expect(validateSpecialAction(state, plains, "competency:actionPower4")).toBe("action-taken");
    });
    it("只开了老的 diyBalance：还是 4 能量", () => {
        const { events } = applySpecialAction(owning(oldDiy), plains, "competency:actionPower4");
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { power: 4 }, reason: "specialAction" });
    });
    it("别的能力板块开了也不变", () => {
        expect(competencyDef("scholarVp", { diyTiles: true })).toEqual(competencyDef("scholarVp"));
    });
});
