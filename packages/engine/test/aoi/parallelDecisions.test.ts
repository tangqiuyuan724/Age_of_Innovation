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

describe("一件事开始了，做完之前别的都不能动", () => {
    // D5 是沙漠，离平原 1 铲。a 有 2 把铲子（在 D5 用 1 把还多 1 把），b 是另一次铲子，x 是选书
    const two: GameState = {
        ...game,
        pending: [
            { id: "a", seat: plains, kind: "spades", spades: 2, canBuild: true },
            { id: "b", seat: plains, kind: "spades", spades: 1, canBuild: true },
            { id: "x", seat: plains, kind: "bookColor", count: 1 },
        ],
    };
    const skip = { kind: "spades", skip: true } as const;
    const book = { kind: "bookColor", books: { law: 1 } } as const;
    const answer = (state: GameState, id: string, choice: DecisionChoice) => applyMove(state, plains, decide(id, choice)).state;

    it("都还没开始：先做哪件都行", () => {
        expect(ids(decisionGroup(two))).toEqual(["a", "b", "x"]);
    });
    it("铲子的第一格改好、还多 1 把：另一次铲子、选书都不能动（放弃也不行）", () => {
        const one = answer(two, "a", { kind: "spades", hex: "D5", build: false });
        expect(one.hexes.D5.terrain).toBe("plains");
        expect(ids(one.pending)).toEqual(["a-rest", "b", "x"]);
        expect(one.pending[0]).toMatchObject({ spades: 1, firstHex: "D5" });
        expect(ids(decisionGroup(one))).toEqual(["a-rest"]);
        expect(validateMove(one, plains, decide("b", { kind: "spades", hex: "D6", build: false }))).toBe("invalid-choice");
        expect(validateMove(one, plains, decide("b", skip))).toBe("invalid-choice");
        expect(validateMove(one, plains, decide("x", book))).toBe("invalid-choice");
        expect(getLegalMoves(one, plains).every((m) => m.t === "decide" && m.id === "a-rest")).toBe(true);
    });
    it("多的铲子放弃了，还要决定第一格建不建工坊：别的还是不能动；建不建定了才放开", () => {
        const one = answer(two, "a", { kind: "spades", hex: "D5", build: false });
        const asked = answer(one, "a-rest", skip);
        expect(ids(decisionGroup(asked))).toEqual(["a-rest-build"]);
        expect(validateMove(asked, plains, decide("b", skip))).toBe("invalid-choice");
        expect(validateMove(asked, plains, decide("x", book))).toBe("invalid-choice");
        expect(ids(decisionGroup(answer(asked, "a-rest-build", skip)))).toEqual(["b", "x"]);
        expect(ids(decisionGroup(answer(asked, "a-rest-build", { kind: "spades", hex: "D5", build: true })))).toEqual(["b", "x"]);
    });
    it("开局、轮末奖励的铲子（不能建工坊）：多的铲子用完或放弃就做完了", () => {
        const reward: GameState = { ...two, pending: [{ id: "a", seat: plains, kind: "spades", spades: 2, canBuild: false }, two.pending[2]] };
        const one = answer(reward, "a", { kind: "spades", hex: "D5", build: false });
        expect(ids(decisionGroup(one))).toEqual(["a-rest"]);
        expect(ids(decisionGroup(answer(one, "a-rest", skip)))).toEqual(["x"]);
    });
    it("一步就做完的（没有多的铲子）不锁别的", () => {
        const one = answer(two, "b", { kind: "spades", hex: "D5", build: false });
        expect(ids(decisionGroup(one))).toEqual(["a", "x"]);
        expect(ids(decisionGroup(answer(two, "x", book)))).toEqual(["a", "b"]);
    });
    it("蜥蜴的那一次：铲子放弃了、免费工坊还没放，也算做到一半", () => {
        const lizard: GameState = {
            ...game,
            pending: [
                { id: "liz", seat: plains, kind: "spades", spades: 1, canBuild: true, freeWorkshop: true },
                { id: "x", seat: plains, kind: "bookColor", count: 1 },
            ],
        };
        const one = answer(lizard, "liz", skip);
        expect(one.pending[0]).toMatchObject({ id: "liz-rest", spades: 0, freeWorkshop: true });
        expect(ids(decisionGroup(one))).toEqual(["liz-rest"]);
        expect(ids(decisionGroup(answer(one, "liz-rest", skip)))).toEqual(["x"]);
    });

    // 同一批：编号只差最后的序号（3 次"学科前进 1 级"）。y 是另一批的学科前进
    const levels: GameState = {
        ...game,
        pending: [
            { id: "r-level-0", seat: plains, kind: "scienceLevels", levels: 1 },
            { id: "r-level-1", seat: plains, kind: "scienceLevels", levels: 1 },
            { id: "r-level-2", seat: plains, kind: "scienceLevels", levels: 1 },
            { id: "y-level-0", seat: plains, kind: "scienceLevels", levels: 1 },
            { id: "x", seat: plains, kind: "bookColor", count: 1 },
        ],
    };
    const pass = { kind: "scienceLevels", skip: true } as const;
    it("同一批的几个决策做了（或放弃了）一个：剩下的做完之前，别的不能动", () => {
        expect(ids(decisionGroup(levels))).toEqual(["r-level-0", "r-level-1", "r-level-2", "y-level-0", "x"]);
        const one = answer(levels, "r-level-1", pass);
        expect(one.pending.map((d) => d.begun)).toEqual([true, true, undefined, undefined]);
        expect(ids(decisionGroup(one))).toEqual(["r-level-0", "r-level-2"]);
        expect(validateMove(one, plains, decide("y-level-0", pass))).toBe("invalid-choice");
        expect(validateMove(one, plains, decide("x", book))).toBe("invalid-choice");
        const next = answer(one, "r-level-0", { kind: "scienceLevels", discipline: "law" });
        expect(ids(decisionGroup(next))).toEqual(["r-level-2"]);
        expect(ids(decisionGroup(answer(next, "r-level-2", pass)))).toEqual(["y-level-0", "x"]);
    });
    it("先做别的（选书）不算开始这一批", () => {
        const one = answer(levels, "x", book);
        expect(one.pending.some((d) => d.begun === true)).toBe(false);
        expect(ids(decisionGroup(one))).toEqual(["r-level-0", "r-level-1", "r-level-2", "y-level-0"]);
    });
    it("开局阶段本来就是一个个来，不标 begun", () => {
        const setup: GameState = { ...levels, phase: "setup" };
        const one = answer(setup, "r-level-0", pass);
        expect(one.pending.some((d) => d.begun === true)).toBe(false);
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
