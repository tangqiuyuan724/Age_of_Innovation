// 同一个人的几个决策并列：队列最前面、属于同一个人、连在一起的那几个，自己挑先做哪个
import { describe, it, expect } from "vitest";
import {
    applyMove, competencyOptions, decisionGroup, decisionRun, factionTriggers, focusDecision, getLegalMoves, validateMove,
    type Decision, type DecisionChoice, type GameState,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf } from "./fixtures.ts";

const base = readyGame();
const plains = seatOf(base, "plains");
const swamp = seatOf(base, "swamp");
const game = turnOf(base, plains);

// a、b 是平原玩家的，c 是沼泽玩家的吸能，d 又是平原玩家的（排在别人后面）
const PENDING: Decision[] = [
    { id: "a", seat: plains, kind: "bookColor", count: 1 },
    { id: "b", seat: plains, kind: "scienceLevels", levels: 1 },
    { id: "c", seat: swamp, kind: "leech", from: plains, power: 1, vpCost: 0 },
    { id: "d", seat: plains, kind: "bookColor", count: 1 },
];
const s: GameState = { ...game, pending: PENDING };
const ids = (list: Decision[]) => list.map((d) => d.id);
const decide = (id: string, choice: DecisionChoice) => ({ t: "decide", id, choice }) as const;

describe("并列的范围", () => {
    it("队列最前面、同一个人、连在一起的那几个", () => {
        expect(ids(decisionRun(s))).toEqual(["a", "b"]);
        expect(ids(decisionGroup(s))).toEqual(["a", "b"]);
    });
    it("没有决策：空的", () => {
        expect(decisionGroup(game)).toEqual([]);
    });
    it("开局阶段还是一个个来：只有第一个", () => {
        const setup: GameState = { ...s, phase: "setup" };
        expect(ids(decisionGroup(setup))).toEqual(["a"]);
        expect(validateMove(setup, plains, decide("b", { kind: "scienceLevels", discipline: "law" }))).toBe("invalid-choice");
    });
    it("focusDecision：把选中的挪到最前面，别的顺序不变；不能回应的返回 null", () => {
        expect(ids(focusDecision(s, "b")!.pending)).toEqual(["b", "a", "c", "d"]);
        expect(focusDecision(s, "a")).toBe(s);
        expect(focusDecision(s, "c")).toBeNull();
        expect(focusDecision(s, "d")).toBeNull();
        expect(focusDecision(s, "nope")).toBeNull();
    });
});

describe("回应并列里的任意一个", () => {
    it("先做后面的：前面的还留着，顺序不变", () => {
        const before = s.players[plains].science.law;
        expect(validateMove(s, plains, decide("b", { kind: "scienceLevels", discipline: "law" }))).toBeNull();
        const { state } = applyMove(s, plains, decide("b", { kind: "scienceLevels", discipline: "law" }));
        expect(state.players[plains].science.law).toBe(before + 1);
        expect(ids(state.pending)).toEqual(["a", "c", "d"]);
        expect(state.version).toBe(s.version + 1);
    });
    it("放弃后面的那个：只去掉它", () => {
        const { state } = applyMove(s, plains, decide("b", { kind: "scienceLevels", skip: true }));
        expect(ids(state.pending)).toEqual(["a", "c", "d"]);
    });
    it("先做第一个也还是可以", () => {
        const { state } = applyMove(s, plains, decide("a", { kind: "bookColor", books: { law: 1 } }));
        expect(ids(state.pending)).toEqual(["b", "c", "d"]);
    });
    it("别人的决策、排在别人后面的决策不能提前回应：invalid-choice", () => {
        expect(validateMove(s, swamp, decide("c", { kind: "leech", accept: true }))).toBe("invalid-choice");
        expect(validateMove(s, plains, decide("d", { kind: "bookColor", books: { law: 1 } }))).toBe("invalid-choice");
    });
    it("别人不能替我回应：not-your-decision；种类对不上：bad-move；编号不认识：invalid-choice", () => {
        expect(validateMove(s, swamp, decide("b", { kind: "scienceLevels", discipline: "law" }))).toBe("not-your-decision");
        expect(validateMove(s, plains, decide("b", { kind: "bookColor", books: { law: 1 } }))).toBe("bad-move");
        expect(validateMove(s, plains, decide("gone", { kind: "bookColor", books: { law: 1 } }))).toBe("invalid-choice");
    });
    it("我这一组都做完了，才轮到别人的", () => {
        const one = applyMove(s, plains, decide("b", { kind: "scienceLevels", skip: true })).state;
        const two = applyMove(one, plains, decide("a", { kind: "bookColor", books: { law: 1 } })).state;
        expect(ids(decisionGroup(two))).toEqual(["c"]);
        expect(validateMove(two, swamp, decide("c", { kind: "leech", accept: false }))).toBeNull();
    });
});

describe("做到一半又多出来的决策", () => {
    // D5 是沙漠，离平原 1 铲，在平原玩家够得着的地方
    const spades: GameState = {
        ...game,
        pending: [
            { id: "x", seat: plains, kind: "bookColor", count: 1 },
            { id: "sp", seat: plains, kind: "spades", spades: 2, canBuild: false },
        ],
    };
    it("2 把铲子、第一格只差 1 铲：多的 1 把排成新决策，和原来的并列", () => {
        const { state } = applyMove(spades, plains, decide("sp", { kind: "spades", hex: "D5", build: false }));
        expect(state.hexes.D5.terrain).toBe("plains");
        expect(ids(decisionGroup(state))).toEqual(["sp-rest", "x"]);
        expect(state.pending[0]).toMatchObject({ spades: 1, firstHex: "D5" });
        // 多的铲子先不用，去选书也行
        const next = applyMove(state, plains, decide("x", { kind: "bookColor", books: { banking: 1 } })).state;
        expect(ids(decisionGroup(next))).toEqual(["sp-rest"]);
    });
});

describe("一次免费铲子做到一半：别的免费铲子要等它整个做完", () => {
    // D5 是沙漠，离平原 1 铲。a 有 2 把铲子（在 D5 用 1 把还多 1 把），b 是另一次铲子，x 是不相干的选书
    const two: GameState = {
        ...game,
        pending: [
            { id: "a", seat: plains, kind: "spades", spades: 2, canBuild: true },
            { id: "b", seat: plains, kind: "spades", spades: 1, canBuild: true },
            { id: "x", seat: plains, kind: "bookColor", count: 1 },
        ],
    };
    const skip = { kind: "spades", skip: true } as const;
    const answer = (state: GameState, id: string, choice: DecisionChoice) => applyMove(state, plains, decide(id, choice)).state;

    it("都还没开始：先做哪一次都行", () => {
        expect(ids(decisionGroup(two))).toEqual(["a", "b", "x"]);
    });
    it("a 的第一格改好、还多 1 把：b 不能开始（放弃也不行），选书照样能做", () => {
        const one = answer(two, "a", { kind: "spades", hex: "D5", build: false });
        expect(ids(one.pending)).toEqual(["a-rest", "b", "x"]);
        expect(ids(decisionGroup(one))).toEqual(["a-rest", "x"]);
        expect(validateMove(one, plains, decide("b", { kind: "spades", hex: "D6", build: false }))).toBe("invalid-choice");
        expect(validateMove(one, plains, decide("b", skip))).toBe("invalid-choice");
        expect(validateMove(one, plains, decide("x", { kind: "bookColor", books: { law: 1 } }))).toBeNull();
        expect(getLegalMoves(one, plains).some((m) => m.t === "decide" && m.id === "b")).toBe(false);
    });
    it("多的铲子放弃了，还要决定第一格建不建工坊：b 还是不能开始；建不建定了才放开", () => {
        const one = answer(two, "a", { kind: "spades", hex: "D5", build: false });
        const asked = answer(one, "a-rest", skip);
        expect(ids(decisionGroup(asked))).toEqual(["a-rest-build", "x"]);
        expect(validateMove(asked, plains, decide("b", skip))).toBe("invalid-choice");
        expect(ids(decisionGroup(answer(asked, "a-rest-build", skip)))).toEqual(["b", "x"]);
        expect(ids(decisionGroup(answer(asked, "a-rest-build", { kind: "spades", hex: "D5", build: true })))).toEqual(["b", "x"]);
    });
    it("中间去做了别的决策（选书），铲子的锁不变", () => {
        const one = answer(two, "a", { kind: "spades", hex: "D5", build: false });
        const books = answer(one, "x", { kind: "bookColor", books: { law: 1 } });
        expect(ids(decisionGroup(books))).toEqual(["a-rest"]);
    });
    it("一步就做完的那一次（没有多的铲子）不锁别的", () => {
        const one = answer(two, "b", { kind: "spades", hex: "D5", build: false });
        expect(ids(decisionGroup(one))).toEqual(["a", "x"]);
    });
    it("蜥蜴的那一次：铲子放弃了、免费工坊还没放，也算做到一半", () => {
        const lizard: GameState = {
            ...game,
            pending: [
                { id: "liz", seat: plains, kind: "spades", spades: 1, canBuild: true, freeWorkshop: true },
                { id: "b", seat: plains, kind: "spades", spades: 1, canBuild: true },
            ],
        };
        const one = answer(lizard, "liz", skip);
        expect(one.pending[0]).toMatchObject({ id: "liz-rest", spades: 0, freeWorkshop: true });
        expect(ids(decisionGroup(one))).toEqual(["liz-rest"]);
        expect(ids(decisionGroup(answer(one, "liz-rest", skip)))).toEqual(["b"]);
    });
});

describe("组成城市：选城市板块、派系的组城奖励、别的决策完全并列", () => {
    // 平原玩家换成蜥蜴；城市 0 刚组成（队列里是选城市板块），同时还有一个选能力板块的决策（比如升级大学组成的城市）
    const lizards: GameState = {
        ...game,
        players: game.players.map((p) => (p.seat === plains ? { ...p, faction: "lizards" as const } : p)),
        pending: [
            { id: "city-0", seat: plains, kind: "cityTile", cityId: 0, options: ["coins"] },
            { id: "competency-1", seat: plains, kind: "competency", options: competencyOptions(game, plains) },
        ],
    };
    const { state } = factionTriggers(lizards, [{ type: "cityFounded", seat: plains, cityId: 0, hexes: ["C6"] }]);
    const spade = state.pending.find((d) => d.kind === "spades")!;

    it("三个都在并列里", () => {
        expect(decisionGroup(state).map((d) => d.kind).sort()).toEqual(["cityTile", "competency", "spades"]);
    });
    it("城市板块还没选，也能先做派系的组城奖励、先选能力板块", () => {
        expect(validateMove(state, plains, decide(spade.id, { kind: "spades", skip: true }))).toBeNull();
        const tile = competencyOptions(game, plains)[0];
        expect(validateMove(state, plains, decide("competency-1", { kind: "competency", tile }))).toBeNull();
        const after = applyMove(state, plains, decide("competency-1", { kind: "competency", tile })).state;
        expect(after.pending.some((d) => d.id === "city-0")).toBe(true);
        expect(after.pending.some((d) => d.id === spade.id)).toBe(true);
    });
});

describe("getLegalMoves", () => {
    it("并列里每个决策的选项都列出来；别人的不列", () => {
        const moves = getLegalMoves(s, plains);
        const byId = (id: string) => moves.filter((m) => m.t === "decide" && m.id === id);
        expect(byId("a")).toHaveLength(4);              // 1 本书，4 种颜色
        expect(byId("b").length).toBeGreaterThan(1);    // 4 门学科（能前进的）+ 放弃
        expect(byId("c")).toHaveLength(0);
        expect(byId("d")).toHaveLength(0);
        expect(moves.every((m) => m.t === "decide")).toBe(true);
        expect(getLegalMoves(s, swamp)).toEqual([]);
    });
});
