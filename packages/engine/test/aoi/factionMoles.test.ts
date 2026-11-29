// 鼹鼠：挖隧道（付 1 工具越过一格）、付 1 工具建桥（可以跨过陆地格）、终局区域计分隔一格也算连着
import { describe, it, expect } from "vitest";
import {
    BUILD_WORKSHOP_COST, applyMove, bridgeSpots, geometryOf, getLegalMoves, isAdjacent, largestArea, neighbors, tunnelFrom, validateMove,
    type GameState, type HexId, type Move,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer, withStructure } from "./fixtures.ts";

// 平原玩家（工坊在 C6、E1）换成鼹鼠
const base = readyGame();
const plains = seatOf(base, "plains");
const swamp = seatOf(base, "swamp");
const geo = geometryOf(base);
const game = withPlayer(turnOf(base, plains), plains, { faction: "moles", tools: 10, coins: 10 });
const diy = (s: GameState): GameState => ({ ...s, options: { ...s.options, diyBalance: true } });
const enhanced = (s: GameState): GameState => ({ ...s, options: { ...s.options, enhanced: true } });

const own = ["C6", "E1"];
const nearOwn = (h: HexId) => own.some((o) => isAdjacent(geo, [], o, h));
/** 和 C6 隔一格、不挨着自己建筑的空地，先改成平原（挖过去直接建，不用改造） */
const target: HexId = tunnelFrom(geo, "C6").find((h) => game.hexes[h].structure === null && !nearOwn(h))!;
const ready: GameState = { ...game, hexes: { ...game.hexes, [target]: { ...game.hexes[target], terrain: "plains" } } };
const dig: Move = { t: "terraformAndBuild", hex: target, spades: 0, build: true, tunnel: true };

describe("tunnelFrom：隔一格的陆地格", () => {
    it("走 2 步能到、走 1 步到不了；不含自己", () => {
        const two = tunnelFrom(geo, "C6");
        expect(two).not.toContain("C6");
        for (const h of two) {
            expect(neighbors(geo, "C6")).not.toContain(h);
            expect(neighbors(geo, h).some((m) => neighbors(geo, "C6").includes(m))).toBe(true);
            expect(geo.byId[h].river).toBe(false);
        }
    });
});

describe("挖隧道", () => {
    it("隔一格的空地：付 1 工具，得 4 分", () => {
        expect(validateMove(ready, plains, dig)).toBeNull();
        const { state, events } = applyMove(ready, plains, dig);
        expect(state.hexes[target].structure).toMatchObject({ owner: plains, type: "workshop" });
        expect(state.players[plains].tools).toBe(ready.players[plains].tools - 1 - (BUILD_WORKSHOP_COST.tools ?? 0)); // 挖隧道 1 工具，另外是工坊的钱
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { tools: -1, vp: 4 }, reason: "tunnel" });
    });
    it("强化包：3 人局得 5 分（2 + 人数）", () => {
        const { events } = applyMove(enhanced(ready), plains, dig);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { tools: -1, vp: 5 }, reason: "tunnel" });
    });
    it("DIY：4 分，再任选学科前进 1 级", () => {
        const { state, events } = applyMove(diy(ready), plains, dig);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { tools: -1, vp: 4 }, reason: "tunnel" });
        expect(state.pending[0]).toMatchObject({ seat: plains, kind: "scienceLevels", levels: 1 });
    });
    it("挨着自己建筑的格子：invalid-choice；离得太远：not-in-reach", () => {
        const next = neighbors(geo, "C6").find((h) => !geo.byId[h].river && ready.hexes[h].structure === null)!;
        expect(validateMove(ready, plains, { ...dig, hex: next })).toBe("invalid-choice");
        const far = Object.keys(ready.hexes).find((h) => ready.hexes[h].structure === null && !nearOwn(h)
            && !own.some((o) => tunnelFrom(geo, o).includes(h)))!;
        expect(validateMove(ready, plains, { ...dig, hex: far })).toBe("not-in-reach");
    });
    it("工具不够：insufficient-resources；不是鼹鼠：bad-move；又飞又挖：bad-move", () => {
        expect(validateMove(withPlayer(ready, plains, { tools: 0 }), plains, dig)).toBe("insufficient-resources");
        expect(validateMove(withPlayer(ready, plains, { faction: "goblins" }), plains, dig)).toBe("bad-move");
        expect(validateMove(ready, plains, { ...dig, flight: true })).toBe("bad-move");
    });
    it("getLegalMoves 里有挖隧道的走法", () => {
        expect(getLegalMoves(ready, plains)).toContainEqual(dig);
    });
    it("行动阶段的免费铲子也能挖", () => {
        const id = "s";
        const s: GameState = {
            ...game,
            pending: [{ id, seat: plains, kind: "spades", spades: 3, canBuild: true }],
        };
        // 要用得上铲子：挑一块不是平原的
        const hex = tunnelFrom(geo, "C6").find((h) => game.hexes[h].structure === null && !nearOwn(h) && game.hexes[h].terrain !== "plains")!;
        const choice = { kind: "spades", hex, build: false, tunnel: true } as const;
        expect(validateMove(s, plains, { t: "decide", id, choice })).toBeNull();
        expect(validateMove({ ...s, phase: "scienceBonus" }, plains, { t: "decide", id, choice })).toBe("invalid-choice");
    });
    it("一次只能挖一次：铲子一格用不完，剩下的不能再挖", () => {
        // 挑一块只差 1 铲的（沼泽、沙漠挨着平原），3 把铲子用 1 把、剩 2 把
        const hex = tunnelFrom(geo, "C6").find((h) => game.hexes[h].structure === null && !nearOwn(h)
            && ["swamp", "desert"].includes(game.hexes[h].terrain))!;
        const s: GameState = { ...game, pending: [{ id: "s", seat: plains, kind: "spades", spades: 3, canBuild: false }] };
        const { state } = applyMove(s, plains, { t: "decide", id: "s", choice: { kind: "spades", hex, build: false, tunnel: true } });
        expect(state.pending[0]).toMatchObject({ kind: "spades", spades: 2, tunneled: true });
        const next = tunnelFrom(geo, "C6").find((h) => h !== hex && state.hexes[h].structure === null && !nearOwn(h)
            && state.hexes[h].terrain !== "plains")!;
        const again = { kind: "spades", hex: next, build: false, tunnel: true } as const;
        expect(validateMove(state, plains, { t: "decide", id: state.pending[0].id, choice: again })).toBe("invalid-choice");
    });
});

describe("付 1 工具建桥", () => {
    const land = bridgeSpots(geo, "C6", true).find((b) => !bridgeSpots(geo, "C6").includes(b))!;
    const move: Move = { t: "toolBridge", a: "C6", b: land };
    it("可以跨过陆地格；付 1 工具，算主行动", () => {
        expect(validateMove(game, plains, move)).toBeNull();
        const { state, events } = applyMove(game, plains, move);
        expect(state.bridges).toContainEqual({ owner: plains, a: "C6", b: land });
        expect(state.players[plains].tools).toBe(game.players[plains].tools - 1);
        expect(state.players[plains].bridges).toBe(game.players[plains].bridges - 1);
        expect(state.turn!.mainActionDone).toBe(true);
        expect(events).toContainEqual({ type: "bridgeBuilt", seat: plains, a: "C6", b: land });
    });
    it("不是鼹鼠：bad-move；没有工具：insufficient-resources", () => {
        expect(validateMove(withPlayer(game, plains, { faction: "goblins" }), plains, move)).toBe("bad-move");
        expect(validateMove(withPlayer(game, plains, { tools: 0 }), plains, move)).toBe("insufficient-resources");
    });
    it("普通的桥（能量行动）还是只能跨河", () => {
        expect(bridgeSpots(geo, "C6")).not.toContain(land);
    });
});

describe("终局区域计分：隔一格的鼹鼠建筑算连在一起", () => {
    const t = tunnelFrom(geo, "C6").find((h) => base.hexes[h].structure === null && !nearOwn(h)
        && !Object.keys(base.hexes).some((x) => base.hexes[x].structure?.owner === swamp && isAdjacent(geo, [], x, h)))!;
    const s = withStructure(game, t, plains, "workshop");
    it("鼹鼠：C6 和隔一格的那座连成一片", () => {
        const goblins = withPlayer(s, plains, { faction: "goblins" });
        expect(largestArea(s, plains)).toBeGreaterThan(largestArea(goblins, plains));
    });
});
