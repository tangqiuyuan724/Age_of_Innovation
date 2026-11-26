import { describe, it, expect } from "vitest";
import {
    actionPoints, applyPass, geometryOf, scoreActions, updateCities, type GameEvent, type GameState, type PalaceTileId,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer, withStructure } from "./fixtures.ts";

// 平原玩家的工坊在 C6 和 E1。C5、C6、D5、D6 四格连在一起
const base = readyGame();
const plains = seatOf(base, "plains");
const game = turnOf(base, plains);

/** 平原玩家的宫殿已经建好，宫殿板块是 tile */
function withPalace(state: GameState, tile: PalaceTileId): GameState {
    const p = state.players[plains];
    return withPlayer(state, plains, { palaceTile: tile, buildingsLeft: { ...p.buildingsLeft, palace: 0 } });
}

/** 只看宫殿板块给的行动分 */
const palaceVp = (state: GameState, events: GameEvent[]) =>
    actionPoints(state, events).events
        .filter((e) => e.type === "resources" && e.reason === "palaceAction")
        .map((e) => (e.type === "resources" ? e.delta.vp : 0));

describe("哪些事件算建了什么", () => {
    const geo = geometryOf(game);
    it("直接放下的行会、学校变回的行会都算建了一座行会；塔楼什么都不算", () => {
        expect(scoreActions(geo, { type: "built", seat: plains, hex: "E3", structure: "guild" })).toEqual({ guild: 1 });
        expect(scoreActions(geo, { type: "downgraded", seat: plains, hex: "C6", from: "school", to: "guild" })).toEqual({ guild: 1 });
        expect(scoreActions(geo, { type: "built", seat: plains, hex: "D5", structure: "tower" })).toEqual({});
    });
});

describe("行动得分", () => {
    it("12 号：每建一座工坊 2 分", () => {
        expect(palaceVp(withPalace(game, 12), [{ type: "built", seat: plains, hex: "D5", structure: "workshop" }])).toEqual([2]);
    });
    it("13 号：每建一座行会 3 分，升级、学校变回行会都算", () => {
        const s = withPalace(game, 13);
        expect(palaceVp(s, [{ type: "upgraded", seat: plains, hex: "C6", from: "workshop", to: "guild" }])).toEqual([3]);
        expect(palaceVp(s, [{ type: "downgraded", seat: plains, hex: "C6", from: "school", to: "guild" }])).toEqual([3]);
    });
    it("宫殿还没建好不算", () => {
        const s = withPlayer(game, plains, { palaceTile: 12 });
        expect(palaceVp(s, [{ type: "built", seat: plains, hex: "D5", structure: "workshop" }])).toEqual([]);
    });
});

describe("7 号：pass 时每座学校 3 分", () => {
    it("地图上有两座学校：6 分", () => {
        let s = withStructure(withPalace(game, 7), "C6", plains, "school");
        s = withStructure(s, "E1", plains, "school");
        const { state, events } = applyPass(s, plains, s.board.bonusTiles[0].id);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { vp: 6 }, reason: "palacePass" });
        expect(state.players[plains].vp).toBeGreaterThanOrEqual(s.players[plains].vp + 6);
    });
});

describe("8 号：6 能量就能组成城市", () => {
    // C5 工坊 1 + C6 行会 2 + D5 行会 2 + D6 工坊 1：4 座、6 能量
    let s = withStructure(game, "C5", plains, "workshop");
    s = withStructure(s, "C6", plains, "guild");
    s = withStructure(s, "D5", plains, "guild");
    s = withStructure(s, "D6", plains, "workshop");

    it("平常要 7 能量：组不成", () => {
        expect(updateCities(s, plains).state.cities).toEqual([]);
    });
    it("有 8 号宫殿板块：组成城市", () => {
        const { state, events } = updateCities(withPalace(s, 8), plains);
        expect(state.cities).toHaveLength(1);
        expect(events[0]).toMatchObject({ type: "cityFounded", hexes: ["C5", "C6", "D5", "D6"] });
    });
});