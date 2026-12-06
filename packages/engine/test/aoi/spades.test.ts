import { describe, it, expect } from "vitest";
import { applyDecide, validateDecide, type Decision, type GameState, type HexId } from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer } from "./fixtures.ts";

// 平原玩家的工坊在 C6 和 E1。C6 旁边：D5 沙漠（离平原 1 铲）、D6 荒地（2 铲）、C5 山地（3 铲）
const base = readyGame();
const plains = seatOf(base, "plains");
const game = withPlayer(turnOf(base, plains), plains, { tools: 10, coins: 20 });

/** 在队列里放一个免费铲子决策（就像刚做完能量行动"1 铲"） */
function withSpades(state: GameState, spades: number, canBuild: boolean): GameState {
    const d: Decision = { id: "sp", seat: plains, kind: "spades", spades, canBuild };
    return { ...state, pending: [d] };
}
const check = (state: GameState, hex: HexId, build: boolean) =>
    validateDecide(state, plains, "sp", { kind: "spades", hex, build });
const use = (state: GameState, hex: HexId, build: boolean) =>
    applyDecide(state, plains, { kind: "spades", hex, build });

describe("免费铲子顺带建工坊", () => {
    it("1 把免费铲子用在 D5：改成平原、建工坊，只付工坊的 1 工具 2 金币", () => {
        const s = withSpades(game, 1, true);
        expect(check(s, "D5", true)).toBeNull();
        const { state, events } = use(s, "D5", true);
        const p = state.players[plains];
        expect(state.hexes.D5).toEqual({
            terrain: "plains",
            structure: { owner: plains, type: "workshop", neutral: false, annex: false, city: null },
        });
        expect(p.tools).toBe(9);
        expect(p.coins).toBe(18);
        expect(p.buildingsLeft.workshop).toBe(game.players[plains].buildingsLeft.workshop - 1);
        expect(state.turn!.builtHexes).toEqual(["D5"]); // 回合结束时从这里发起吸能
        expect(state.pending).toEqual([]);
        expect(events).toEqual([
            { type: "terraformed", seat: plains, hex: "D5", from: "desert", to: "plains" },
            { type: "built", seat: plains, hex: "D5", structure: "workshop" },
            { type: "resources", seat: plains, delta: { tools: -1, coins: -2 }, reason: "build" },
        ]);
    });
    it("D6 要 2 铲，免费的只有 1 把：缺的 1 铲用 3 个工具买，再加工坊", () => {
        const { state } = use(withSpades(game, 1, true), "D6", true);
        expect(state.hexes.D6.terrain).toBe("plains");
        expect(state.players[plains].tools).toBe(10 - 3 - 1);
        expect(state.players[plains].coins).toBe(18);
    });
    it("3 把免费铲子正好把 C5（山地）改成平原，只付工坊", () => {
        const { state } = use(withSpades(game, 3, true), "C5", true);
        expect(state.hexes.C5.terrain).toBe("plains");
        expect(state.players[plains].tools).toBe(9);
    });
    it("工具不够买缺的铲子：insufficient-resources；工坊用完了：limit-reached", () => {
        const poor = withSpades(withPlayer(game, plains, { tools: 3 }), 1, true);
        expect(check(poor, "D6", true)).toBe("insufficient-resources");
        expect(check(poor, "D5", true)).toBeNull();
        const left = { ...game.players[plains].buildingsLeft, workshop: 0 };
        expect(check(withSpades(withPlayer(game, plains, { buildingsLeft: left }), 1, true), "D5", true)).toBe("limit-reached");
    });
    it("这个决策不让建（比如沙漠开局的铲子）：invalid-choice", () => {
        expect(check(withSpades(game, 1, false), "D5", true)).toBe("invalid-choice");
    });
});

describe("只改造、不建", () => {
    it("1 把铲子用在 D6：朝平原走一步变成沙漠，没有剩下的铲子", () => {
        const { state, events } = use(withSpades(game, 1, true), "D6", false);
        expect(state.hexes.D6).toEqual({ terrain: "desert", structure: null });
        expect(state.players[plains].tools).toBe(10); // 不建就不能另外买铲子，什么都不付
        expect(state.turn!.builtHexes).toEqual([]);
        expect(state.pending).toEqual([]);
        expect(events).toEqual([{ type: "terraformed", seat: plains, hex: "D6", from: "wasteland", to: "desert" }]);
    });
});

describe("一格用不完的铲子", () => {
    it("2 把铲子在 D5 建工坊只用掉 1 把：剩下 1 把排成新决策，不能再建", () => {
        const { state } = use(withSpades(game, 2, true), "D5", true);
        expect(state.pending).toEqual([{ id: "sp-rest", seat: plains, kind: "spades", spades: 1, canBuild: false, built: true }]);
    });
    it("剩下的铲子用在 D6：变成沙漠；想在那里建工坊：invalid-choice", () => {
        const { state } = use(withSpades(game, 2, true), "D5", true);
        const again = (hex: HexId, build: boolean) =>
            validateDecide(state, plains, "sp-rest", { kind: "spades", hex, build });
        expect(again("D6", true)).toBe("invalid-choice");
        expect(again("D6", false)).toBeNull();
        const { state: after } = applyDecide(state, plains, { kind: "spades", hex: "D6", build: false });
        expect(after.hexes.D6.terrain).toBe("desert");
        expect(after.pending).toEqual([]);
    });
    it("前面一格没建工坊：剩下的铲子还能建（城市板块的双铲）", () => {
        const { state } = use(withSpades(game, 3, true), "D5", false);
        expect(state.hexes.D5).toEqual({ terrain: "plains", structure: null });
        expect(state.pending).toEqual([{ id: "sp-rest", seat: plains, kind: "spades", spades: 2, canBuild: true }]);
        expect(validateDecide(state, plains, "sp-rest", { kind: "spades", hex: "D6", build: true })).toBeNull();
        const { state: after } = applyDecide(state, plains, { kind: "spades", hex: "D6", build: true });
        expect(after.hexes.D6.structure).toMatchObject({ type: "workshop" });
        expect(after.players[plains].tools).toBe(9); // 2 把免费铲子正好够，只付工坊
    });
    it("开局、轮末学科奖励的铲子（不能建的）剩下的也不能建", () => {
        const { state } = use(withSpades(game, 2, false), "D5", false);
        expect(state.pending).toEqual([{ id: "sp-rest", seat: plains, kind: "spades", spades: 1, canBuild: false }]);
    });
});

describe("每格自己定用几把（use）", () => {
    const pick = (state: GameState, id: string, hex: HexId, n: number) =>
        ({ v: validateDecide(state, plains, id, { kind: "spades", hex, build: false, use: n }), a: () => applyDecide(state, plains, { kind: "spades", hex, build: false, use: n }) });

    it("2 把铲子在 D6（差 2 铲）只用 1 把：变成沙漠，剩 1 把还能建", () => {
        const { v, a } = pick(withSpades(game, 2, true), "sp", "D6", 1);
        expect(v).toBeNull();
        const { state } = a();
        expect(state.hexes.D6.terrain).toBe("desert");
        expect(state.pending).toEqual([{ id: "sp-rest", seat: plains, kind: "spades", spades: 1, canBuild: true }]);
    });
    it("用的比剩下的多、比还差的多、或者 0 把：invalid-choice", () => {
        const s = withSpades(game, 2, true);
        expect(pick(s, "sp", "D6", 3).v).toBe("invalid-choice");
        expect(pick(s, "sp", "D5", 2).v).toBe("invalid-choice"); // D5 只差 1 铲
        expect(pick(s, "sp", "D6", 0).v).toBe("invalid-choice");
    });
    it("use 和 build / toHome 一起填：bad-move", () => {
        const s = withSpades(game, 2, true);
        expect(validateDecide(s, plains, "sp", { kind: "spades", hex: "D6", build: true, use: 1 })).toBe("bad-move");
        expect(validateDecide(s, plains, "sp", { kind: "spades", hex: "D6", build: false, use: 1, toHome: true })).toBe("bad-move");
    });
});

describe("付工具改到家园地形、不建工坊（toHome）", () => {
    const home = (state: GameState, id: string, hex: HexId) =>
        ({ v: validateDecide(state, plains, id, { kind: "spades", hex, build: false, toHome: true }), a: () => applyDecide(state, plains, { kind: "spades", hex, build: false, toHome: true }) });

    it("1 把铲子用在 C5（差 3 铲）：缺的 2 铲付 6 工具，变成平原，不建工坊", () => {
        const { v, a } = home(withSpades(game, 1, true), "sp", "C5");
        expect(v).toBeNull();
        const { state, events } = a();
        expect(state.hexes.C5).toEqual({ terrain: "plains", structure: null });
        expect(state.players[plains].tools).toBe(4);
        expect(state.players[plains].buildingsLeft).toEqual(game.players[plains].buildingsLeft);
        expect(state.pending).toEqual([]);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { tools: -6 }, reason: "terraform" });
    });
    it("免费铲子够：不付工具，剩下的留给下一格", () => {
        const { state } = home(withSpades(game, 3, true), "sp", "D5").a();
        expect(state.hexes.D5.terrain).toBe("plains");
        expect(state.players[plains].tools).toBe(10);
        expect(state.pending).toEqual([{ id: "sp-rest", seat: plains, kind: "spades", spades: 2, canBuild: true }]);
    });
    it("前面一格建过工坊，剩下的铲子还能付工具改到家园地形", () => {
        const { state } = use(withSpades(game, 2, true), "D5", true);
        expect(home(state, "sp-rest", "C5").v).toBeNull();
        expect(home(state, "sp-rest", "C5").a().state.hexes.C5.terrain).toBe("plains");
    });
    it("开局、轮末学科奖励的铲子：invalid-choice；工具不够：insufficient-resources", () => {
        expect(home(withSpades(game, 1, false), "sp", "C5").v).toBe("invalid-choice");
        expect(home(withSpades(withPlayer(game, plains, { tools: 5 }), 1, true), "sp", "C5").v).toBe("insufficient-resources");
    });
    it("toHome 和 build 一起填：bad-move", () => {
        expect(validateDecide(withSpades(game, 1, true), plains, "sp", { kind: "spades", hex: "C5", build: true, toHome: true })).toBe("bad-move");
    });
});

describe("行动给的铲子只能改造一格（singleHex）", () => {
    /** 能量行动、书本行动、特殊行动给的铲子 */
    function actionSpades(spades: number): GameState {
        const d: Decision = { id: "sp", seat: plains, kind: "spades", spades, canBuild: true, singleHex: true };
        return { ...game, pending: [d] };
    }
    it("3 把铲子在 D5 建工坊只用掉 1 把：剩下 2 把作废，不排新决策", () => {
        const { state } = use(actionSpades(3), "D5", true);
        expect(state.hexes.D5.structure).toMatchObject({ type: "workshop" });
        expect(state.pending).toEqual([]);
    });
    it("只改造用不完：剩下的也作废", () => {
        const { state } = use(actionSpades(3), "D5", false);
        expect(state.hexes.D5).toEqual({ terrain: "plains", structure: null });
        expect(state.pending).toEqual([]);
    });
    it("只用几把（use）：剩下的作废", () => {
        const { state } = applyDecide(actionSpades(2), plains, { kind: "spades", hex: "D6", build: false, use: 1 });
        expect(state.hexes.D6.terrain).toBe("desert");
        expect(state.pending).toEqual([]);
    });
    it("铲子正好够、不够付工具：和原来一样", () => {
        const { state } = use(actionSpades(2), "D6", true);
        expect(state.hexes.D6).toMatchObject({ terrain: "plains", structure: { type: "workshop" } });
        expect(state.players[plains].tools).toBe(9);
        const { state: s2 } = use(actionSpades(1), "D6", true); // 差 1 铲，付 3 工具
        expect(s2.players[plains].tools).toBe(6);
        expect(s2.pending).toEqual([]);
    });
});
