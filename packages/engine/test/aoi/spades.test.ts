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

// 顺序（不管铲子从哪来）：先把第一格改成家园地形，多的铲子才能用到下一格；下一格只能改造，不能买铲子。
// 行动阶段的铲子（canBuild）：第一格缺的铲子可以买；多的都用完以后，再决定要不要在第一格建工坊。
type SpadesChoice = { hex: HexId; build: boolean; use?: number; toHome?: boolean };
const checkIn = (state: GameState, c: SpadesChoice) => validateDecide(state, plains, state.pending[0].id, { kind: "spades", ...c });
const act = (state: GameState, c: SpadesChoice) => {
    expect(checkIn(state, c)).toBeNull();
    return applyDecide(state, plains, { kind: "spades", ...c }).state;
};
const skip = (state: GameState) => applyDecide(state, plains, { kind: "spades", skip: true }).state;
/** 多的铲子：第一格是 D5 */
const rest = (spades: number, canBuild = true, id = "sp-rest") => ({ id, seat: plains, kind: "spades", spades, canBuild, firstHex: "D5" });
/** 要不要在第一格建工坊 */
const question = (id: string) => ({ id, seat: plains, kind: "spades", spades: 0, canBuild: true, firstHex: "D5" });

describe("铲子比第一格需要的多：先把第一格改成家园地形，多的才能去下一格", () => {
    it("3 把铲子、D5 只差 1 铲：这一步不能直接建（多的铲子要先用完）", () => {
        expect(checkIn(withSpades(game, 3, true), { hex: "D5", build: true })).toBe("invalid-choice");
    });
    it("D5 改成平原，多的 2 把留给下一格；下一格只能改造，不能建、不能另外买铲子", () => {
        const s = act(withSpades(game, 3, true), { hex: "D5", build: false });
        expect(s.hexes.D5).toEqual({ terrain: "plains", structure: null });
        expect(s.pending).toEqual([rest(2)]);
        expect(checkIn(s, { hex: "D6", build: true })).toBe("invalid-choice");
        expect(checkIn(s, { hex: "C5", build: false, toHome: true })).toBe("invalid-choice"); // C5 差 3 铲，要买 1 把
        expect(checkIn(s, { hex: "D6", build: false })).toBeNull();
    });
    it("第一格没改到家园地形（只用了几把）：没用的铲子作废，去不了下一格", () => {
        const s = act(withSpades(game, 2, true), { hex: "D6", build: false, use: 1 }); // D6 差 2 铲，只用 1 把
        expect(s.hexes.D6.terrain).toBe("desert");
        expect(s.pending).toEqual([]);
    });
    it("第一格铲子不够、不买：停在中间的地形，铲子用完了", () => {
        const s = act(withSpades(game, 2, true), { hex: "C5", build: false }); // C5 差 3 铲
        expect(s.hexes.C5.terrain).not.toBe("plains");
        expect(s.hexes.C5.terrain).not.toBe(game.hexes.C5.terrain);
        expect(s.players[plains].tools).toBe(10);
        expect(s.pending).toEqual([]);
    });
    it("第二格也改成家园地形了还有多的：再下一格；第二格没改到家园地形就到此为止", () => {
        // 把 D6 换成沙漠（差 1 铲）：D5 用 1 把、D6 用 1 把，还剩 1 把
        const near: GameState = { ...game, hexes: { ...game.hexes, D6: { ...game.hexes.D6, terrain: "desert" } } };
        const s2 = act(act(withSpades(near, 3, true), { hex: "D5", build: false }), { hex: "D6", build: false });
        expect(s2.hexes.D6.terrain).toBe("plains");
        expect(s2.pending).toEqual([rest(1, true, "sp-rest-rest")]);
        // 原来的地图：D6 差 2 铲，多的 2 把里只用 1 把，没改到平原，剩下的 1 把作废
        const stop = act(act(withSpades(game, 3, true), { hex: "D5", build: false }), { hex: "D6", build: false, use: 1 });
        expect(stop.hexes.D6.terrain).toBe("desert");
        expect(stop.pending.map((d) => d.id)).toEqual(["sp-rest-build"]); // 不再有多的铲子，直接问第一格建不建
    });
});

describe("行动阶段的铲子：多的都用完以后，才决定要不要在第一格建工坊", () => {
    it("多的铲子用完以后问；建了付 1 工具 2 金币，算建造", () => {
        const s1 = act(withSpades(game, 3, true), { hex: "D5", build: false });
        const s2 = act(s1, { hex: "D6", build: false });
        expect(s2.hexes.D6).toEqual({ terrain: "plains", structure: null });
        expect(s2.pending).toEqual([question("sp-rest-build")]);
        // 只能建在第一格：D6 也是平原了，但不行；也不能再改造
        expect(checkIn(s2, { hex: "D6", build: true })).toBe("invalid-choice");
        expect(checkIn(s2, { hex: "D5", build: false })).toBe("invalid-choice");
        expect(checkIn(s2, { hex: "C5", build: false })).toBe("invalid-choice");
        expect(checkIn(s2, { hex: "D5", build: true })).toBeNull();
        const { state, events } = applyDecide(s2, plains, { kind: "spades", hex: "D5", build: true });
        expect(state.hexes.D5.structure).toMatchObject({ owner: plains, type: "workshop" });
        expect(state.players[plains].tools).toBe(9);
        expect(state.players[plains].coins).toBe(18);
        expect(state.turn!.builtHexes).toEqual(["D5"]);
        expect(state.pending).toEqual([]);
        expect(events).toEqual([
            { type: "built", seat: plains, hex: "D5", structure: "workshop" },
            { type: "resources", seat: plains, delta: { tools: -1, coins: -2 }, reason: "build" },
        ]);
    });
    it("可以不建：决策移出队列，什么都不变", () => {
        const s = act(act(withSpades(game, 3, true), { hex: "D5", build: false }), { hex: "D6", build: false });
        const after = skip(s);
        expect(after.pending).toEqual([]);
        expect(after.hexes.D5.structure).toBeNull();
        expect(after.players[plains]).toEqual(s.players[plains]);
    });
    it("多的铲子不够把下一格改成家园地形：能改几步改几步，然后问第一格建不建", () => {
        const s = act(act(withSpades(game, 3, true), { hex: "D5", build: false }), { hex: "C5", build: false }); // C5 差 3 铲，只有 2 把
        expect(s.hexes.C5.terrain).not.toBe("plains");
        expect(s.pending).toEqual([question("sp-rest-build")]);
    });
    it("放弃多的铲子：接着问第一格建不建", () => {
        expect(skip(act(withSpades(game, 3, true), { hex: "D5", build: false })).pending).toEqual([question("sp-rest-build")]);
    });
    it("没有多的铲子时可以一步改造并建工坊（铲子这一步就用完了）；选了只改造就不再问", () => {
        const built = act(withSpades(game, 2, true), { hex: "D6", build: true }); // 正好 2 铲
        expect(built.hexes.D6.structure).toMatchObject({ type: "workshop" });
        expect(built.pending).toEqual([]);
        expect(act(withSpades(game, 2, true), { hex: "D6", build: false }).pending).toEqual([]);
        expect(act(withSpades(game, 1, true), { hex: "D5", build: false }).pending).toEqual([]);
    });
    it("规划板上没有工坊了：不问", () => {
        const left = { ...game.players[plains].buildingsLeft, workshop: 0 };
        const none = withPlayer(game, plains, { buildingsLeft: left });
        expect(skip(act(withSpades(none, 2, true), { hex: "D5", build: false })).pending).toEqual([]);
    });
    it("钱不够也问，回应建工坊时才说资源不够", () => {
        const poor = withPlayer(game, plains, { tools: 0, coins: 0 });
        const s = skip(act(withSpades(poor, 2, true), { hex: "D5", build: false }));
        expect(s.pending).toEqual([question("sp-rest-build")]);
        expect(checkIn(s, { hex: "D5", build: true })).toBe("insufficient-resources");
        expect(skip(s).pending).toEqual([]);
    });
});

describe("开局、轮末奖励的铲子（canBuild 为 false）：不能建，不能买铲子", () => {
    it("顺序一样：D5 改成平原，多的 1 把留给下一格", () => {
        const s = act(withSpades(game, 2, false), { hex: "D5", build: false });
        expect(s.pending).toEqual([rest(1, false)]);
        const after = act(s, { hex: "D6", build: false });
        expect(after.hexes.D6.terrain).toBe("desert");
        expect(after.pending).toEqual([]);
    });
    it("铲子都用完了也不问建不建：两格都改成平原，放弃多的铲子也一样", () => {
        const near: GameState = { ...game, hexes: { ...game.hexes, D6: { ...game.hexes.D6, terrain: "desert" } } };
        const s1 = act(withSpades(near, 2, false), { hex: "D5", build: false });
        expect(act(s1, { hex: "D6", build: false }).pending).toEqual([]);
        expect(skip(s1).pending).toEqual([]);
    });
    it("第一格没改到家园地形：没用的作废", () => {
        expect(act(withSpades(game, 2, false), { hex: "D6", build: false, use: 1 }).pending).toEqual([]);
    });
    it("不能建、不能买缺的铲子：invalid-choice", () => {
        const s = withSpades(game, 1, false);
        expect(checkIn(s, { hex: "D5", build: true })).toBe("invalid-choice");
        expect(checkIn(s, { hex: "C5", build: false, toHome: true })).toBe("invalid-choice");
    });
});

describe("每格自己定用几把（use）", () => {
    it("用的比手上的多、比还差的多、或者 0 把：invalid-choice", () => {
        const s = withSpades(game, 2, true);
        expect(checkIn(s, { hex: "D6", build: false, use: 3 })).toBe("invalid-choice");
        expect(checkIn(s, { hex: "D5", build: false, use: 2 })).toBe("invalid-choice"); // D5 只差 1 铲
        expect(checkIn(s, { hex: "D6", build: false, use: 0 })).toBe("invalid-choice");
    });
    it("use 正好把这一格改成家园地形：和不填一样，多的留给下一格", () => {
        const s = act(withSpades(game, 3, true), { hex: "D5", build: false, use: 1 });
        expect(s.pending).toEqual([rest(2)]);
    });
    it("use 和 build / toHome 一起填：bad-move", () => {
        const s = withSpades(game, 2, true);
        expect(checkIn(s, { hex: "D6", build: true, use: 1 })).toBe("bad-move");
        expect(checkIn(s, { hex: "D6", build: false, use: 1, toHome: true })).toBe("bad-move");
    });
});

describe("付工具改到家园地形、不建工坊（toHome，只有行动阶段的铲子、只有第一格）", () => {
    it("1 把铲子用在 C5（差 3 铲）：缺的 2 铲付 6 工具，变成平原，不建工坊，不再问", () => {
        const s = withSpades(game, 1, true);
        expect(checkIn(s, { hex: "C5", build: false, toHome: true })).toBeNull();
        const { state, events } = applyDecide(s, plains, { kind: "spades", hex: "C5", build: false, toHome: true });
        expect(state.hexes.C5).toEqual({ terrain: "plains", structure: null });
        expect(state.players[plains].tools).toBe(4);
        expect(state.players[plains].buildingsLeft).toEqual(game.players[plains].buildingsLeft);
        expect(state.pending).toEqual([]);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { tools: -6 }, reason: "terraform" });
    });
    it("免费铲子够：不付工具，多的留给下一格", () => {
        const s = act(withSpades(game, 3, true), { hex: "D5", build: false, toHome: true });
        expect(s.hexes.D5.terrain).toBe("plains");
        expect(s.players[plains].tools).toBe(10);
        expect(s.pending).toEqual([rest(2)]);
    });
    it("工具不够：insufficient-resources；和 build 一起填：bad-move", () => {
        expect(checkIn(withSpades(withPlayer(game, plains, { tools: 5 }), 1, true), { hex: "C5", build: false, toHome: true })).toBe("insufficient-resources");
        expect(checkIn(withSpades(game, 1, true), { hex: "C5", build: true, toHome: true })).toBe("bad-move");
    });
});
