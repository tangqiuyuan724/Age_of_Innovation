import { describe, it, expect } from "vitest";
import {
    applyDecide, getLegalMoves, leechAmounts, validateDecide, validateUpgrade, type GameState, type HexId,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer } from "./fixtures.ts";

// 平原玩家的工坊在 C6 和 E1，沼泽玩家的在 C7。
// C6 旁边：D5 沙漠（离平原 1 铲）、D6 荒地（2 铲，另一边挨着沼泽的 C7）。用工具买 1 铲要 3 个工具
const base = readyGame();
const plains = seatOf(base, "plains");
const swamp = seatOf(base, "swamp");

/** 队列里放一个"放中立塔楼"的决策（就像刚拿了能力板块"塔楼"） */
function withTower(state: GameState): GameState {
    return { ...state, pending: [{ id: "nb", seat: plains, kind: "neutralBuilding", structure: "tower" }] };
}
const game = withTower(withPlayer(turnOf(base, plains), plains, { tools: 10 }));
const check = (state: GameState, hex: HexId, seat = plains) =>
    validateDecide(state, seat, "nb", { kind: "neutralBuilding", hex });
const place = (state: GameState, hex: HexId) => applyDecide(state, plains, { kind: "neutralBuilding", hex });

describe("放中立塔楼", () => {
    it("D5 是沙漠：用 3 个工具买 1 铲改成平原，放下塔楼", () => {
        expect(check(game, "D5")).toBeNull();
        const { state, events } = place(game, "D5");
        expect(state.hexes.D5).toEqual({
            terrain: "plains",
            structure: { owner: plains, type: "tower", neutral: true, annex: false, city: null },
        });
        const p = state.players[plains];
        expect(p.tools).toBe(7);
        expect(p.coins).toBe(game.players[plains].coins);
        expect(p.buildingsLeft).toEqual(game.players[plains].buildingsLeft); // 不从规划板上拿
        expect(state.turn!.builtHexes).toEqual(["D5"]); // 算作建造：回合结束时邻居吸能
        expect(state.pending).toEqual([]);
        expect(events).toEqual([
            { type: "terraformed", seat: plains, hex: "D5", from: "desert", to: "plains" },
            { type: "built", seat: plains, hex: "D5", structure: "tower" },
            { type: "resources", seat: plains, delta: { tools: -3 }, reason: "build" },
        ]);
    });
    it("已经是家园地形：什么都不用付，也没有改造事件", () => {
        const s = { ...game, hexes: { ...game.hexes, D5: { terrain: "plains" as const, structure: null } } };
        const { state, events } = place(s, "D5");
        expect(state.players[plains].tools).toBe(10);
        expect(events).toEqual([{ type: "built", seat: plains, hex: "D5", structure: "tower" }]);
    });
    it("D6 要 2 铲：6 个工具", () => {
        expect(place(game, "D6").state.players[plains].tools).toBe(4);
    });
});

describe("放不了的情况", () => {
    it("有建筑了：hex-occupied；河流、不存在的格子：bad-move", () => {
        expect(check(game, "C7")).toBe("hex-occupied");
        expect(check(game, "C4")).toBe("bad-move");
        expect(check(game, "Z9")).toBe("bad-move");
    });
    it("够不着：not-in-reach", () => {
        expect(check(game, "A1")).toBe("not-in-reach");
    });
    it("工具不够买铲子：insufficient-resources（免费铲子不能用在这里）", () => {
        expect(check(withPlayer(game, plains, { tools: 2 }), "D5")).toBe("insufficient-resources");
    });
    it("不是自己的决定：not-your-decision；队列里不是这个决定：wrong-phase", () => {
        expect(check(game, "D5", swamp)).toBe("not-your-decision");
        const other: GameState = { ...game, pending: [{ id: "nb", seat: plains, kind: "bridge" }] };
        expect(validateDecide(other, plains, "nb", { kind: "neutralBuilding", hex: "D5" })).toBe("bad-move");
    });
});

describe("可以不放", () => {
    it("放弃：移出队列，别的都不变；之后也不能再放", () => {
        expect(validateDecide(game, plains, "nb", { kind: "neutralBuilding", skip: true })).toBeNull();
        const { state } = applyDecide(game, plains, { kind: "neutralBuilding", skip: true });
        expect(state.pending).toEqual([]);
        expect(state.hexes).toEqual(game.hexes);
        expect(state.players).toEqual(game.players);
    });
    it("getLegalMoves：能放的每一格，加上放弃", () => {
        const moves = getLegalMoves(game, plains);
        expect(moves).toContainEqual({ t: "decide", id: "nb", choice: { kind: "neutralBuilding", hex: "D5" } });
        expect(moves).toContainEqual({ t: "decide", id: "nb", choice: { kind: "neutralBuilding", skip: true } });
        expect(moves).not.toContainEqual({ t: "decide", id: "nb", choice: { kind: "neutralBuilding", hex: "A1" } });
    });
});

describe("塔楼算自己的建筑", () => {
    const placed = place(game, "D6").state;

    it("放在 D6：沼泽的 C7 挨着，可以吸 1 能量", () => {
        expect(leechAmounts(placed, plains, "D6")).toContainEqual({ seat: swamp, power: 1 });
    });
    it("别人在塔楼旁边建造：塔楼的能量值是 2", () => {
        // 沼泽在 D5 建造：D5 挨着平原的塔楼（D6，2）和工坊（C6，1）
        expect(leechAmounts(placed, swamp, "D5")).toContainEqual({ seat: plains, power: 3 });
    });
    it("中立建筑不能升级：cannot-upgrade", () => {
        expect(validateUpgrade({ ...placed, pending: [] }, plains, "D6", "guild")).toBe("cannot-upgrade");
    });
});