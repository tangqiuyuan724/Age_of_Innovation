import { describe, it, expect } from "vitest";
import {
    applyMove, applyPlaceAnnex, applyUpgrade, getLegalMoves, largestArea, leechAmounts, validatePlaceAnnex,
    type GameState, type HexId,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer, withStructure } from "./fixtures.ts";

// 平原玩家的工坊在 C6 和 E1，沼泽玩家的在 C7。C6、D5、D6 三格两两相邻
const base = readyGame();
const plains = seatOf(base, "plains");
const swamp = seatOf(base, "swamp");
const game = withPlayer(turnOf(base, plains), plains, { annexes: 2 });

/** 给一格的建筑加上附楼 */
function withAnnex(state: GameState, hex: HexId): GameState {
    const h = state.hexes[hex];
    return { ...state, hexes: { ...state.hexes, [hex]: { ...h, structure: { ...h.structure!, annex: true } } } };
}

describe("放附楼", () => {
    it("放在自己的 C6 工坊上：附楼用掉 1 个，主行动做完了；不算建造", () => {
        expect(validatePlaceAnnex(game, plains, "C6")).toBeNull();
        const { state, events } = applyPlaceAnnex(game, plains, "C6");
        expect(state.hexes.C6.structure).toEqual({ owner: plains, type: "workshop", neutral: false, annex: true, city: null });
        expect(state.players[plains].annexes).toBe(1);
        expect(state.turn!.mainActionDone).toBe(true);
        expect(state.turn!.builtHexes).toEqual([]); // 邻居不吸能
        expect(events).toEqual([{ type: "annexPlaced", seat: plains, hex: "C6" }]);
    });
    it("手上没有附楼：insufficient-resources", () => {
        expect(validatePlaceAnnex(withPlayer(game, plains, { annexes: 0 }), plains, "C6")).toBe("insufficient-resources");
    });
    it("不是自己的建筑、空地：no-own-building；已经有附楼：limit-reached", () => {
        expect(validatePlaceAnnex(game, plains, "C7")).toBe("no-own-building");
        expect(validatePlaceAnnex(game, plains, "D5")).toBe("no-own-building");
        expect(validatePlaceAnnex(withAnnex(game, "C6"), plains, "C6")).toBe("limit-reached");
    });
    it("是主行动：做过主行动了不能放", () => {
        const done = { ...game, turn: { ...game.turn!, mainActionDone: true } };
        expect(validatePlaceAnnex(done, plains, "C6")).toBe("main-action-done");
    });
    it("getLegalMoves：自己的每座建筑", () => {
        const moves = getLegalMoves(game, plains);
        expect(moves).toContainEqual({ t: "placeAnnex", hex: "C6" });
        expect(moves).toContainEqual({ t: "placeAnnex", hex: "E1" });
        expect(moves).not.toContainEqual({ t: "placeAnnex", hex: "C7" });
    });
});

describe("附楼的作用", () => {
    it("能量值 +1：沼泽在 D6 建造时，平原挨着的 C6 工坊算 2", () => {
        expect(leechAmounts(game, swamp, "D6")).toContainEqual({ seat: plains, power: 1 });
        expect(leechAmounts(withAnnex(game, "C6"), swamp, "D6")).toContainEqual({ seat: plains, power: 2 });
    });
    it("组成城市：行会 2 + 行会 2 + 学校 2 是 3 座 6 能量，不够；在 C6 放附楼变成 4 座 7 能量，组成城市", () => {
        let s = withStructure(game, "C6", plains, "guild");
        s = withStructure(s, "D5", plains, "guild");
        s = withStructure(s, "D6", plains, "school");
        expect(s.cities).toEqual([]);
        const { state, events } = applyMove(s, plains, { t: "placeAnnex", hex: "C6" });
        expect(events.some((e) => e.type === "cityFounded")).toBe(true);
        expect(state.pending[0].kind).toBe("cityTile");
    });
    it("升级以后附楼还在", () => {
        const s = withPlayer(withAnnex(game, "C6"), plains, { tools: 10, coins: 20 });
        expect(applyUpgrade(s, plains, "C6", "guild").state.hexes.C6.structure!.annex).toBe(true);
    });
    it("终局区域计分不算附楼", () => {
        expect(largestArea(withAnnex(game, "C6"), plains)).toBe(largestArea(game, plains));
    });
});