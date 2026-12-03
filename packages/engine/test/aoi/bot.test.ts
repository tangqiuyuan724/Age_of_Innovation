// 电脑玩家：挑一条能走的指令；哪些决定是开局摆放（人机对战时由人替电脑做）
import { describe, it, expect } from "vitest";
import {
    applyMove, createGame, getLegalMoves, isSetupPlacement, pickRandomMove,
    type Decision, type GameState, type Move,
} from "../../src/aoi/index.ts";
import { readyGame } from "./fixtures.ts";

/** 测试自己用的随机数：同一个种子每次挑的都一样 */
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

/** 现在该谁操作 */
const actingSeat = (state: GameState) => state.pending[0]?.seat ?? state.turn!.seat;

describe("pickRandomMove：从能走的指令里挑一条", () => {
    it("挑出来的一定是 moves 里的一条", () => {
        const game = readyGame();
        const moves = getLegalMoves(game, game.turn!.seat);
        const random = randomFrom(1);
        for (let i = 0; i < 50; i++) expect(moves).toContain(pickRandomMove(game, moves, random));
    });
    it("主行动做完了：结束回合", () => {
        const game = readyGame();
        const seat = game.turn!.seat;
        const { state } = applyMove(game, seat, { t: "upgrade", hex: "B6", to: "guild" });
        let now = state;
        while (now.pending.length > 0) now = applyMove(now, seat, getLegalMoves(now, seat)[0]).state;
        expect(pickRandomMove(now, getLegalMoves(now, seat))).toEqual({ t: "endTurn" });
    });
    it("能升级时：多半去升级", () => {
        const game = readyGame();
        const moves = getLegalMoves(game, game.turn!.seat);
        expect(moves.some((m) => m.t === "upgrade")).toBe(true);
        const random = randomFrom(4);
        let upgrades = 0;
        for (let i = 0; i < 400; i++) if (pickRandomMove(game, moves, random).t === "upgrade") upgrades++;
        expect(upgrades / 400).toBeGreaterThan(0.5);
        expect(upgrades / 400).toBeLessThan(0.7);
    });
    it("做决定时不放弃好处：吸能一定吸，学科前进不选放弃", () => {
        const game: GameState = { ...readyGame(), pending: [{ id: "d-1", seat: 0, kind: "leech", from: 1, power: 2, vpCost: 1 }] };
        const random = randomFrom(5);
        const leech: Move[] = [
            { t: "decide", id: "d-1", choice: { kind: "leech", accept: false } },
            { t: "decide", id: "d-1", choice: { kind: "leech", accept: true } },
        ];
        for (let i = 0; i < 30; i++) expect(pickRandomMove(game, leech, random)).toEqual(leech[1]);
        const levels: Move[] = [
            { t: "decide", id: "d-1", choice: { kind: "scienceLevels", skip: true } },
            { t: "decide", id: "d-1", choice: { kind: "scienceLevels", discipline: "law" } },
            { t: "decide", id: "d-1", choice: { kind: "scienceLevels", discipline: "banking" } },
        ];
        for (let i = 0; i < 30; i++) {
            const m = pickRandomMove(game, levels, random);
            expect(m.t === "decide" && "skip" in m.choice).toBe(false);
        }
    });
    it("只有放弃可选时：就放弃", () => {
        const game: GameState = { ...readyGame(), pending: [{ id: "d-1", seat: 0, kind: "leech", from: 1, power: 2, vpCost: 1 }] };
        const skip: Move = { t: "decide", id: "d-1", choice: { kind: "bridge", skip: true } };
        expect(pickRandomMove(game, [skip])).toEqual(skip);
    });
    it("还有有意义的行动时：不主动 pass", () => {
        const game: GameState = { ...readyGame(), pending: [] };
        const moves: Move[] = [{ t: "pass", bonusTile: null }, { t: "advanceTrack", track: "sailing" }, { t: "sendScholar", discipline: "law", space: 0 }];
        const random = randomFrom(6);
        for (let i = 0; i < 100; i++) expect(pickRandomMove(game, moves, random).t).not.toBe("pass");
    });
    it("只剩小动作时：有时 pass，有时做", () => {
        const game: GameState = { ...readyGame(), pending: [] };
        const moves: Move[] = [{ t: "pass", bonusTile: null }, { t: "sendScholar", discipline: "law", space: 0 }];
        const random = randomFrom(7);
        const picks = Array.from({ length: 200 }, () => pickRandomMove(game, moves, random).t);
        const passes = picks.filter((t) => t === "pass").length / picks.length;
        expect(passes).toBeGreaterThan(0.15);
        expect(passes).toBeLessThan(0.45);
    });
    it("第 6 轮：还有主行动能做就不 pass", () => {
        const game: GameState = { ...readyGame(), round: 6, pending: [] };
        const moves: Move[] = [{ t: "pass", bonusTile: null }, { t: "sendScholar", discipline: "law", space: 0 }];
        const random = randomFrom(8);
        for (let i = 0; i < 100; i++) expect(pickRandomMove(game, moves, random).t).toBe("sendScholar");
    });
    it("不做自由行动（转换、牺牲能量）", () => {
        const game = readyGame();
        const moves = getLegalMoves(game, game.turn!.seat);
        const random = randomFrom(2);
        for (let i = 0; i < 50; i++) expect(["convert", "sacrificePower"]).not.toContain(pickRandomMove(game, moves, random).t);
    });
    it("所有人都让电脑走：一局能打完", () => {
        let state = createGame({ playerCount: 2, mapId: "aoi-base", setupMode: { kind: "sets" } }, "bot");
        const random = randomFrom(3);
        for (let steps = 0; state.phase !== "ended"; steps++) {
            expect(steps).toBeLessThan(3000);
            const seat = actingSeat(state);
            state = applyMove(state, seat, pickRandomMove(state, getLegalMoves(state, seat), random)).state;
        }
        expect(state.finalScores).toHaveLength(2);
    });
});

describe("isSetupPlacement：开局摆放（人机对战时由人替电脑做）", () => {
    const tower: Decision = { id: "setup-tower-0", seat: 0, kind: "placeBuilding", structure: "tower", neutral: true };

    it("选组合：不是", () => {
        const game = createGame({ playerCount: 2, mapId: "aoi-base", setupMode: { kind: "sets" } }, "bot");
        expect(game.pending[0].kind).toBe("pickSet");
        expect(isSetupPlacement(game)).toBe(false);
    });
    it("放初始工坊：是；开局结束以后（收入阶段的选择）：不是", () => {
        let state = createGame({ playerCount: 2, mapId: "aoi-base", setupMode: { kind: "sets" } }, "bot");
        const pick = (s: GameState): Move => getLegalMoves(s, actingSeat(s))[0];
        while (state.pending[0].kind === "pickSet") state = applyMove(state, actingSeat(state), pick(state)).state;
        expect(state.pending[0].kind).toBe("initialWorkshop");
        while (state.phase === "setup") {
            expect(isSetupPlacement(state)).toBe(true);
            state = applyMove(state, actingSeat(state), pick(state)).state;
        }
        expect(isSetupPlacement(state)).toBe(false);
    });
    it("开局时放奥马尔的塔、僧侣的大学：是；行动阶段放建筑（比如宫殿板块任意放一座行会）：不是", () => {
        const game = readyGame();
        expect(isSetupPlacement({ ...game, phase: "setup", pending: [tower] })).toBe(true);
        expect(isSetupPlacement({ ...game, phase: "actions", pending: [tower] })).toBe(false);
    });
});