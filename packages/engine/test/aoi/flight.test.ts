import { describe, it, expect } from "vitest";
import {
    applyDecide, applyTerraformAndBuild, getLegalMoves, largestArea, validateDecide, validateFlight, validateMove,
    type Decision, type GameState, type PalaceTileId,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer, withStructure } from "./fixtures.ts";

// 平原玩家的工坊在 C6 和 E1。
// E2 和 E1 相邻；E3（平原）离 E1 两步，中间隔着 E2；E4（沙漠，改 1 铲）离 E1 三步。都不在可达范围内
const base = readyGame();
const plains = seatOf(base, "plains");
const game = withPlayer(turnOf(base, plains), plains, { scholars: 2, coins: 20, tools: 10 });

/** 平原玩家的宫殿已经建好，宫殿板块是 tile */
function withPalace(state: GameState, tile: PalaceTileId): GameState {
    const p = state.players[plains];
    return withPlayer(state, plains, { palaceTile: tile, buildingsLeft: { ...p.buildingsLeft, palace: 0 } });
}
const flying = withPalace(game, 9);

describe("能不能飞", () => {
    it("宫殿还没建好、不是 9 号宫殿板块：bad-move；9 号宫殿建好了：可以", () => {
        expect(validateFlight(withPlayer(game, plains, { palaceTile: 9 }), plains, "E3")).toBe("bad-move");
        expect(validateFlight(withPalace(game, 17), plains, "E3")).toBe("bad-move");
        expect(validateFlight(flying, plains, "E3")).toBeNull();
    });
    it("手上没有学者：insufficient-resources", () => {
        expect(validateFlight(withPlayer(flying, plains, { scholars: 0 }), plains, "E3")).toBe("insufficient-resources");
    });
    it("和自己的建筑相邻的格子不用飞：invalid-choice", () => {
        expect(validateFlight(flying, plains, "E2")).toBe("invalid-choice");
    });
    it("最远飞过 2 格（离自己的建筑 3 步）；再远就够不着：not-in-reach", () => {
        expect(validateFlight(flying, plains, "E4")).toBeNull();
        expect(validateFlight(flying, plains, "A11")).toBe("not-in-reach");
    });
    it("中间是河、是别人的建筑也能飞过去：C6 飞过 C7（沼泽玩家的工坊）和 C8（河）到 D8", () => {
        expect(validateFlight(flying, plains, "D8")).toBeNull();
    });
});

describe("改造并建造时飞过去", () => {
    it("不飞的话 E3 够不着；飞过去可以建工坊", () => {
        expect(validateMove(flying, plains, { t: "terraformAndBuild", hex: "E3", spades: 0, build: true })).toBe("not-in-reach");
        expect(validateMove(flying, plains, { t: "terraformAndBuild", hex: "E3", spades: 0, build: true, flight: true })).toBeNull();
    });
    it("没有飞行能力时不能飞", () => {
        expect(validateMove(game, plains, { t: "terraformAndBuild", hex: "E3", spades: 0, build: true, flight: true })).toBe("bad-move");
    });
    it("飞一次：付 1 学者（放回供应区），得 5 分", () => {
        const { state, events } = applyTerraformAndBuild(flying, plains, "E3", 0, true, true);
        const before = flying.players[plains];
        const after = state.players[plains];
        expect(after.scholars).toBe(before.scholars - 1);
        expect(after.scholarsInSupply).toBe(before.scholarsInSupply + 1);
        expect(after.vp).toBe(before.vp + 5);
        expect(state.hexes.E3.structure?.owner).toBe(plains);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { scholars: -1, vp: 5 }, reason: "flight" });
    });
    it("不飞的时候不付学者、不得分", () => {
        const { state } = applyTerraformAndBuild(flying, plains, "D5", 1, false);
        expect(state.players[plains].scholars).toBe(flying.players[plains].scholars);
        expect(state.players[plains].vp).toBe(flying.players[plains].vp);
    });
    it("航行够得着、但不相邻的格子，也可以飞过去（为了那 5 分）", () => {
        // E4 上放一座平原的工坊，航行 1：F5 隔着 E5 这格河，不飞也够得着
        const s = withPlayer(withStructure(flying, "E4", plains, "workshop"), plains, { sailing: 1 });
        expect(validateMove(s, plains, { t: "terraformAndBuild", hex: "F5", spades: 2, build: true })).toBeNull();
        expect(validateMove(s, plains, { t: "terraformAndBuild", hex: "F5", spades: 2, build: true, flight: true })).toBeNull();
    });
    it("getLegalMoves 里有飞过去的改造并建造", () => {
        expect(getLegalMoves(flying, plains)).toContainEqual({ t: "terraformAndBuild", hex: "E3", spades: 0, build: true, flight: true });
    });
});

describe("带免费铲子的改造并建造也能飞", () => {
    const spades: Decision = { id: "sp", seat: plains, kind: "spades", spades: 2, canBuild: true };
    const s: GameState = { ...flying, pending: [spades] };

    it("免费铲子可以用在飞过去的格子上", () => {
        expect(validateDecide(s, plains, "sp", { kind: "spades", hex: "E4", build: false })).toBe("not-in-reach");
        expect(validateDecide(s, plains, "sp", { kind: "spades", hex: "E4", build: false, flight: true })).toBeNull();
    });
    it("飞了以后，剩下的铲子留给下一格时不能再飞", () => {
        // E4 只要 1 铲，剩 1 把
        const { state } = applyDecide(s, plains, { kind: "spades", hex: "E4", build: false, flight: true });
        expect(state.players[plains].vp).toBe(flying.players[plains].vp + 5);
        expect(state.pending[0]).toMatchObject({ kind: "spades", spades: 1, flown: true });
        expect(validateDecide(state, plains, "sp-rest", { kind: "spades", hex: "D3", build: false, flight: true })).toBe("invalid-choice");
    });
    it("没飞的话，剩下的铲子还可以飞", () => {
        const { state } = applyDecide(s, plains, { kind: "spades", hex: "D5", build: false });
        expect(state.pending[0]).not.toHaveProperty("flown");
        expect(validateDecide(state, plains, "sp-rest", { kind: "spades", hex: "E4", build: false, flight: true })).toBeNull();
    });
});

describe("终局区域计分", () => {
    it("飞得到的建筑算连在一起（不用付学者）", () => {
        const s = withPlayer(withStructure(game, "E3", plains, "workshop"), plains, { scholars: 0 });
        expect(largestArea(s, plains)).toBe(1);
        expect(largestArea(withPalace(s, 9), plains)).toBe(2);
    });
});