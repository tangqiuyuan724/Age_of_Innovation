import { describe, it, expect } from "vitest";
import {
    applyDecide, geometryOf, getLegalMoves, isAdjacent, leechAmounts, tunnelFrom, validateDecide, validateUpgrade,
    type DecisionChoice, type GameState, type HexId,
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
describe("行动阶段：飞过去（宫殿板块 9）、挖隧道过去（鼹鼠）", () => {
    // E3（平原）离 E1 两步，中间隔着 E2：够不着，但飞得到
    const fly = (state: GameState, hex: HexId): DecisionChoice => ({ kind: "neutralBuilding", hex, flight: true });
    const dig = (hex: HexId): DecisionChoice => ({ kind: "neutralBuilding", hex, tunnel: true });
    const palace9 = (state: GameState) => {
        const p = state.players[plains];
        return withPlayer(state, plains, { scholars: 2, palaceTile: 9, buildingsLeft: { ...p.buildingsLeft, palace: 0 } });
    };
    const flying = palace9(game);

    it("宫殿板块 9：够不着的 E3 飞过去放塔楼，付 1 学者得 5 分；不飞是 not-in-reach", () => {
        expect(check(flying, "E3")).toBe("not-in-reach");
        expect(validateDecide(flying, plains, "nb", fly(flying, "E3"))).toBeNull();
        const { state, events } = applyDecide(flying, plains, fly(flying, "E3"));
        expect(state.hexes.E3.structure).toMatchObject({ owner: plains, type: "tower", neutral: true });
        expect(state.players[plains].scholars).toBe(1);
        expect(state.players[plains].vp).toBe(flying.players[plains].vp + 5);
        expect(state.turn!.builtHexes).toEqual(["E3"]);
        expect(state.pending).toEqual([]);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { scholars: -1, vp: 5 }, reason: "flight" });
    });
    it("DIY 版飞行：3 分，再任选学科前进 1 级（排在队列最前面）", () => {
        const diy: GameState = { ...flying, options: { ...flying.options, diyTiles: true } };
        const { state, events } = applyDecide(diy, plains, fly(diy, "E3"));
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { scholars: -1, vp: 3 }, reason: "flight" });
        expect(state.pending[0]).toMatchObject({ seat: plains, kind: "scienceLevels", levels: 1 });
    });
    it("飞不了：没有宫殿板块 9（bad-move）、没有学者、挨着自己的建筑、开局阶段", () => {
        expect(validateDecide(game, plains, "nb", fly(game, "E3"))).toBe("bad-move");
        expect(validateDecide(withPlayer(flying, plains, { scholars: 0 }), plains, "nb", fly(flying, "E3"))).toBe("insufficient-resources");
        expect(validateDecide(flying, plains, "nb", fly(flying, "D5"))).toBe("invalid-choice"); // D5 挨着 C6，不用飞
        expect(validateDecide({ ...flying, phase: "setup" }, plains, "nb", fly(flying, "E3"))).toBe("invalid-choice");
        expect(validateDecide(flying, plains, "nb", { kind: "neutralBuilding", hex: "E3", flight: true, tunnel: true })).toBe("bad-move");
    });

    // 鼹鼠：和 C6 隔一格、不挨着自己建筑的空地
    const geo = geometryOf(base);
    const own = ["C6", "E1"];
    const moles = withPlayer(game, plains, { faction: "moles" });
    const target: HexId = tunnelFrom(geo, "C6").find((h) => moles.hexes[h].structure === null && !own.some((o) => isAdjacent(geo, [], o, h)))!;
    const toolsFor = (state: GameState) => {
        // 改成家园地形要买的铲子，加上挖隧道的 1 工具
        const before = state.players[plains].tools;
        return before - applyDecide(state, plains, dig(target)).state.players[plains].tools;
    };

    it("鼹鼠：挖隧道过去放塔楼，多付 1 工具，得 4 分", () => {
        expect(validateDecide(moles, plains, "nb", dig(target))).toBeNull();
        const { state, events } = applyDecide(moles, plains, dig(target));
        expect(state.hexes[target].structure).toMatchObject({ owner: plains, type: "tower", neutral: true });
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { tools: -1, vp: 4 }, reason: "tunnel" });
        const plainTarget: GameState = { ...moles, hexes: { ...moles.hexes, [target]: { ...moles.hexes[target], terrain: "plains" } } };
        expect(toolsFor(plainTarget)).toBe(1); // 已经是家园地形：只付挖隧道的 1 工具
    });
    it("挖不了：不是鼹鼠（bad-move）、挨着自己的建筑、工具不够、开局阶段", () => {
        expect(validateDecide(game, plains, "nb", dig(target))).toBe("bad-move");
        expect(validateDecide(moles, plains, "nb", dig("D5"))).toBe("invalid-choice");
        expect(validateDecide(withPlayer(moles, plains, { tools: 0 }), plains, "nb", dig(target))).toBe("insufficient-resources");
        expect(validateDecide({ ...moles, phase: "setup" }, plains, "nb", dig(target))).toBe("invalid-choice");
    });
    it("getLegalMoves 列出飞过去、挖过去的写法", () => {
        expect(getLegalMoves(flying, plains)).toContainEqual({ t: "decide", id: "nb", choice: fly(flying, "E3") });
        expect(getLegalMoves(moles, plains)).toContainEqual({ t: "decide", id: "nb", choice: dig(target) });
    });
});
