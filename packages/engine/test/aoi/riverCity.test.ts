import { describe, it, expect } from "vitest";
import {
    applyEndTurn, applyMove, applyPalaceTile, applyUpgrade, getLegalMoves, riverCityOptions, updateCities, validateMove,
    type GameState, type Move, type PalaceTileId,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer, withStructure } from "./fixtures.ts";

// 平原玩家在河流格 G9 的上下两边各有两座建筑：上边 F8、F9 两座行会，下边 H8 行会、H9 工坊。
// 每一边都不够组城（4 座、7 能量）；两边加起来正好 4 座、7 能量。
// F8 和 H8 中间还隔着 G8，F9 和 H9 中间还隔着 G10，所以 G8、G9、G10 这三格河都能用
const base = readyGame();
const plains = seatOf(base, "plains");
let setup = turnOf(base, plains);
setup = withStructure(setup, "F8", plains, "guild");
setup = withStructure(setup, "F9", plains, "guild");
setup = withStructure(setup, "H8", plains, "guild");
setup = withStructure(setup, "H9", plains, "workshop");
const game = setup;

/** 平原玩家的宫殿已经建好，宫殿板块是 tile */
function withPalace(state: GameState, tile: PalaceTileId): GameState {
    const p = state.players[plains];
    return withPlayer(state, plains, { palaceTile: tile, buildingsLeft: { ...p.buildingsLeft, palace: 0 } });
}
const river = withPalace(game, 14);

/** 拿走 hex 上的建筑 */
function without(state: GameState, hex: string): GameState {
    return { ...state, hexes: { ...state.hexes, [hex]: { ...state.hexes[hex], structure: null } } };
}

describe("能隔着哪格河组城", () => {
    it("没有 14 号宫殿板块：哪格都不行", () => {
        expect(riverCityOptions(game, plains)).toEqual([]);
        expect(riverCityOptions(withPalace(game, 17), plains)).toEqual([]);
    });
    it("14 号：无视这格河以后连成的一组满足组城条件", () => {
        expect(riverCityOptions(river, plains)).toEqual(["G8", "G9", "G10"]);
    });
    it("两边加起来也不够：哪格都不行", () => {
        expect(riverCityOptions(without(river, "H9"), plains)).toEqual([]);
    });
    it("只在行动阶段", () => {
        expect(riverCityOptions({ ...river, phase: "income" }, plains)).toEqual([]);
    });
    it("已经被一座城市用过的河流格不能再用", () => {
        const used: GameState = { ...river, cities: [{ id: 0, owner: plains, hexes: [], tile: "coins", river: "G9" }] };
        expect(riverCityOptions(used, plains)).toEqual(["G8", "G10"]);
    });
});

describe("不会自动弹出来问", () => {
    it("整理城市时：能隔河组城也不排决策", () => {
        expect(updateCities(river, plains).state).toBe(river);
    });
    it("轮到平原玩家时：也不排决策", () => {
        const order = river.turnOrder;
        const before = order[(order.indexOf(plains) + order.length - 1) % order.length]; // 平原玩家前面那个人
        const { state } = applyEndTurn({ ...river, turn: { seat: before, mainActionDone: true, builtHexes: [] } }, before);
        expect(state.turn!.seat).toBe(plains);
        expect(state.pending).toEqual([]);
    });
});

describe("隔河组城：指令 riverCity（自由行动）", () => {
    const g9: Move = { t: "riverCity", river: "G9" };

    it("轮到自己、这格河能用：可以", () => {
        expect(validateMove(river, plains, g9)).toBeNull();
    });
    it("主行动做过了也可以", () => {
        const done: GameState = { ...river, turn: { seat: plains, mainActionDone: true, builtHexes: [] } };
        expect(validateMove(done, plains, g9)).toBeNull();
    });
    it("不是自己的回合：not-your-turn", () => {
        const other = river.turnOrder.find((s) => s !== plains)!;
        expect(validateMove(turnOf(river, other), plains, g9)).toBe("not-your-turn");
    });
    it("有人在等决定：decision-pending", () => {
        const waiting: GameState = { ...river, pending: [{ id: "x", seat: plains, kind: "bookColor", count: 1 }] };
        expect(validateMove(waiting, plains, g9)).toBe("decision-pending");
    });
    it("这格河用不了、没有 14 号：invalid-choice", () => {
        expect(validateMove(without(river, "H9"), plains, g9)).toBe("invalid-choice");
        expect(validateMove(game, plains, g9)).toBe("invalid-choice");
    });
    it("组城：两边的建筑都归入新城市，城市记下 G9；接着选城市板块；不算主行动", () => {
        const { state, events } = applyMove(river, plains, g9);
        const hexes = ["F8", "F9", "H8", "H9"];
        expect(state.cities).toEqual([{ id: 0, owner: plains, hexes, tile: null, river: "G9" }]);
        for (const h of hexes) expect(state.hexes[h].structure!.city).toBe(0);
        expect(state.pending[0]).toMatchObject({ kind: "cityTile", cityId: 0 });
        expect(events).toContainEqual({ type: "cityFounded", seat: plains, cityId: 0, hexes, river: "G9" });
        expect(state.turn!.mainActionDone).toBe(false);
    });
    it("城市板块照常拿，也拿钥匙；拿完队列就空了", () => {
        const founded = applyMove(river, plains, g9).state;
        const { state } = applyMove(founded, plains, { t: "decide", id: founded.pending[0].id, choice: { kind: "cityTile", tile: "coins" } });
        expect(state.players[plains].keys).toBe(river.players[plains].keys + 1);
        expect(state.cities[0].tile).toBe("coins");
        expect(state.pending).toEqual([]);
    });
    it("建筑都归入城市了，别的河也就不能再用了", () => {
        const founded = applyMove(river, plains, g9).state;
        expect(riverCityOptions(founded, plains)).toEqual([]);
    });
    it("getLegalMoves：每格能用的河一条", () => {
        expect(getLegalMoves(river, plains).filter((m) => m.t === "riverCity")).toEqual([
            { t: "riverCity", river: "G8" }, { t: "riverCity", river: "G9" }, { t: "riverCity", river: "G10" },
        ]);
    });
});

describe("建宫殿时航行轨免费前进 2 格", () => {
    /** 平原玩家把 C6 升成宫殿，再选宫殿板块 14 */
    function build14(sailing: number): GameState {
        const s = withPlayer(withStructure(game, "C6", plains, "guild"), plains, { palaceTile: null, sailing, coins: 20, tools: 10 });
        const upgraded = applyUpgrade(s, plains, "C6", "palace").state;
        return applyPalaceTile(upgraded, plains, 14).state;
    }

    it("每一格照常拿奖励：2 分，2 本任选颜色的书", () => {
        const s = build14(0);
        const p = s.players[plains];
        expect(p.sailing).toBe(2);
        expect(p.vp).toBe(game.players[plains].vp + 2);
        expect(s.pending[0]).toMatchObject({ kind: "bookColor", count: 2 });
    });
    it("到顶了就停：从 2 级开始只前进 1 格", () => {
        const s = build14(2);
        expect(s.players[plains].sailing).toBe(3);
        expect(s.players[plains].vp).toBe(game.players[plains].vp + 4);
    });
});