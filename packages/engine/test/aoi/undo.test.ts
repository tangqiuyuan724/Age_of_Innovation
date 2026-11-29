// 撤销：只能撤销自己这一回合里走的步
import { describe, it, expect } from "vitest";
import { applyMove, createGame, getLegalMoves, validateUndo, type GameState, type Move, type Seat, type StepRecord } from "../../src/aoi/index.ts";
import { readyGame, seatOf } from "./fixtures.ts";

const game = readyGame();               // 3 人局，轮到森林（工坊在 B6、I1）
const forest = seatOf(game, "forest");
const plains = seatOf(game, "plains");
const upgrade: Move = { t: "upgrade", hex: "B6", to: "guild" };

/** 走一步，返回新局面和日志里的这一步 */
function step(state: GameState, seat: Seat, move: Move): { state: GameState; last: StepRecord } {
    const { state: next, events } = applyMove(state, seat, move);
    return { state: next, last: { seat, move, events } };
}

describe("validateUndo：能不能撤销最后一步", () => {
    it("轮到森林；还没走过任何一步：没有能撤销的", () => {
        expect(game.turn!.seat).toBe(forest);
        expect(validateUndo(game, forest, undefined)).toBe("nothing-to-undo");
    });
    it("自己回合里刚做的主行动：能撤销", () => {
        const { state, last } = step(game, forest, upgrade);
        expect(validateUndo(state, forest, last)).toBeNull();
    });
    it("主行动前先做的自由行动（牺牲能量）：也能撤销", () => {
        const sacrifice = getLegalMoves(game, forest).find((m) => m.t === "sacrificePower")!;
        const { state, last } = step(game, forest, sacrifice);
        expect(validateUndo(state, forest, last)).toBeNull();
    });
    it("结束回合以后：自己不能撤（马上轮到别人了），下一个人也不能撤别人的", () => {
        const upgraded = step(game, forest, upgrade).state;
        const { state, last } = step(upgraded, forest, { t: "endTurn" });
        const next = state.turn!.seat;
        expect(next).not.toBe(forest);
        expect(validateUndo(state, forest, last)).toBe("not-your-turn");
        expect(validateUndo(state, next, last)).toBe("nothing-to-undo");
    });
    it("最后一步是结束回合或者 pass：就算又轮到自己（别人都 pass 了）也不能撤", () => {
        expect(validateUndo(game, forest, { seat: forest, move: { t: "endTurn" }, events: [] })).toBe("nothing-to-undo");
        expect(validateUndo(game, forest, { seat: forest, move: { t: "pass", bonusTile: null }, events: [] })).toBe("nothing-to-undo");
    });
    it("最后一步是自己决定吸不吸能：是在别人的回合结束时决定的，不能撤", () => {
        const leech: Move = { t: "decide", id: "leech-1", choice: { kind: "leech", accept: true } };
        expect(validateUndo(game, forest, { seat: forest, move: leech, events: [] })).toBe("nothing-to-undo");
    });
    it("最后一步是别人走的：不能撤", () => {
        const { state, last } = step(game, forest, upgrade);
        expect(validateUndo(state, forest, { ...last, seat: plains })).toBe("nothing-to-undo");
    });
    it("不是自己的回合：不能撤", () => {
        const { state, last } = step(game, forest, upgrade);
        expect(validateUndo(state, plains, { ...last, seat: plains })).toBe("not-your-turn");
    });
    it("开局设置的时候不能撤（选组合、放初始工坊）", () => {
        const setup = createGame({ playerCount: 2, mapId: "aoi-base", setupMode: { kind: "sets" } }, "undo");
        const seat = setup.pending[0].seat;
        const pick: Move = { t: "decide", id: setup.pending[0].id, choice: { kind: "pickSet", set: 0 } };
        const { state, last } = step(setup, seat, pick);
        expect(validateUndo(state, seat, last)).toBe("wrong-phase");
    });
    it("开局最后一步（放最后一个初始工坊）走完就轮到自己了：这一步不算这一回合的，不能撤", () => {
        let state = createGame({ playerCount: 2, mapId: "aoi-base", setupMode: { kind: "sets" } }, "undo");
        let last: StepRecord | undefined;
        while (state.phase !== "actions") {
            const seat = state.pending[0].seat;
            ({ state, last } = step(state, seat, getLegalMoves(state, seat)[0]));
        }
        expect(last!.events.some((e) => e.type === "phase")).toBe(true);
        expect(validateUndo(state, last!.seat, last)).not.toBeNull();
        expect(validateUndo(state, state.turn!.seat, last)).not.toBeNull();
    });
});