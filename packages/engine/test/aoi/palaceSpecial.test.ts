import { describe, it, expect } from "vitest";
import {
    applySpecialAction, getLegalMoves, validateSpecialAction, type GameState, type PalaceTileId,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer, withStructure } from "./fixtures.ts";

// 平原玩家的工坊在 C6 和 E1
const base = readyGame();
const plains = seatOf(base, "plains");
const game = turnOf(base, plains);

/** 平原玩家的宫殿已经建好，宫殿板块是 tile（宫殿放在哪不重要，规划板上没有宫殿了就算建好） */
function withPalace(state: GameState, tile: PalaceTileId): GameState {
    const p = state.players[plains];
    return withPlayer(state, plains, { palaceTile: tile, buildingsLeft: { ...p.buildingsLeft, palace: 0 } });
}
const source = (tile: PalaceTileId) => `palace:${tile}`;

describe("能不能做", () => {
    it("宫殿还没建：bad-move；建好了：可以", () => {
        expect(validateSpecialAction(withPlayer(game, plains, { palaceTile: 1 }), plains, source(1))).toBe("bad-move");
        expect(validateSpecialAction(withPalace(game, 1), plains, source(1))).toBeNull();
    });
    it("不是自己的宫殿板块、宫殿板块没有特殊行动：bad-move；本轮用过了：action-taken", () => {
        expect(validateSpecialAction(withPalace(game, 1), plains, source(2))).toBe("bad-move");
        expect(validateSpecialAction(withPalace(game, 17), plains, source(17))).toBe("bad-move");
        const used = withPlayer(withPalace(game, 1), plains, { specialsUsed: [source(1)] });
        expect(validateSpecialAction(used, plains, source(1))).toBe("action-taken");
    });
    it("不对建筑做事的特殊行动不能填 hex", () => {
        expect(validateSpecialAction(withPalace(game, 1), plains, source(1), "C6")).toBe("bad-move");
    });
});

describe("拿东西、排决策", () => {
    it("1 号：2 工具", () => {
        const s = withPalace(game, 1);
        const { state, events } = applySpecialAction(s, plains, source(1));
        expect(state.players[plains].tools - s.players[plains].tools).toBe(2);
        expect(state.players[plains].specialsUsed).toEqual([source(1)]);
        expect(state.turn!.mainActionDone).toBe(true);
        expect(events).toEqual([{ type: "resources", seat: plains, delta: { tools: 2 }, reason: "specialAction" }]);
    });
    it("2 号：一次带 2 把免费铲子的改造并建造", () => {
        const { state } = applySpecialAction(withPalace(game, 2), plains, source(2));
        expect(state.pending).toEqual([{ id: `special-${game.version}`, seat: plains, kind: "spades", spades: 2, canBuild: true, singleHex: true }]);
    });
    it("6 号：一门学科前进 2 级", () => {
        const { state } = applySpecialAction(withPalace(game, 6), plains, source(6));
        expect(state.pending).toEqual([{ id: `special-${game.version}`, seat: plains, kind: "scienceLevels", levels: 2 }]);
    });
    it("13 号：3 金币、1 本任选颜色的书", () => {
        const s = withPalace(game, 13);
        const { state } = applySpecialAction(s, plains, source(13));
        expect(state.players[plains].coins - s.players[plains].coins).toBe(3);
        expect(state.pending).toEqual([{ id: `special-${game.version}-books`, seat: plains, kind: "bookColor", count: 1 }]);
    });
});

describe("3 号：学校变回行会", () => {
    const s = withStructure(withPalace(game, 3), "C6", plains, "school");

    it("C6 的学校变成行会：学校放回规划板，行会拿出来；3 分、1 工具；算建了一座行会", () => {
        expect(validateSpecialAction(s, plains, source(3), "C6")).toBeNull();
        const { state, events } = applySpecialAction(s, plains, source(3), "C6");
        expect(state.hexes.C6.structure!.type).toBe("guild");
        const before = s.players[plains];
        const after = state.players[plains];
        expect(after.buildingsLeft.school).toBe(before.buildingsLeft.school + 1);
        expect(after.buildingsLeft.guild).toBe(before.buildingsLeft.guild - 1);
        expect(after.vp - before.vp).toBe(3);
        expect(after.tools - before.tools).toBe(1);
        expect(state.turn!.builtHexes).toEqual(["C6"]);
        expect(events[0]).toEqual({ type: "downgraded", seat: plains, hex: "C6", from: "school", to: "guild" });
    });
    it("一定要说是哪座：不填 hex 是 bad-move；不是学校、中立的学校：cannot-upgrade；不是自己的：no-own-building", () => {
        expect(validateSpecialAction(s, plains, source(3))).toBe("bad-move");
        expect(validateSpecialAction(s, plains, source(3), "E1")).toBe("cannot-upgrade");
        const neutral: GameState = { ...s, hexes: { ...s.hexes, C6: { ...s.hexes.C6, structure: { ...s.hexes.C6.structure!, neutral: true } } } };
        expect(validateSpecialAction(neutral, plains, source(3), "C6")).toBe("cannot-upgrade");
        expect(validateSpecialAction(s, plains, source(3), "C7")).toBe("no-own-building");
    });
    it("规划板上没有行会了：limit-reached", () => {
        const noGuild = withPlayer(s, plains, { buildingsLeft: { ...s.players[plains].buildingsLeft, guild: 0 } });
        expect(validateSpecialAction(noGuild, plains, source(3), "C6")).toBe("limit-reached");
    });
});

describe("4 号：工坊免费升成行会", () => {
    const s = withPalace(game, 4);

    it("E1 的工坊变成行会，不用付钱；算建了一座行会", () => {
        const { state, events } = applySpecialAction(s, plains, source(4), "E1");
        expect(state.hexes.E1.structure!.type).toBe("guild");
        expect(state.players[plains].coins).toBe(s.players[plains].coins);
        expect(state.players[plains].buildingsLeft.workshop).toBe(s.players[plains].buildingsLeft.workshop + 1);
        expect(state.turn!.builtHexes).toEqual(["E1"]);
        expect(events).toEqual([{ type: "upgraded", seat: plains, hex: "E1", from: "workshop", to: "guild" }]);
    });
    it("不填 hex：放弃升级，行动照样用掉", () => {
        expect(validateSpecialAction(s, plains, source(4))).toBeNull();
        const { state } = applySpecialAction(s, plains, source(4));
        expect(state.hexes).toEqual(s.hexes);
        expect(state.players[plains].specialsUsed).toEqual([source(4)]);
    });
    it("getLegalMoves：自己的每座建筑各一条，再加一条不填 hex 的", () => {
        const moves = getLegalMoves(s, plains).filter((m) => m.t === "specialAction" && m.source === source(4));
        expect(moves).toEqual([
            { t: "specialAction", source: source(4) },
            { t: "specialAction", source: source(4), hex: "C6" },
            { t: "specialAction", source: source(4), hex: "E1" },
        ]);
    });
});