import { describe, it, expect } from "vitest";
import {
    PALACE_TILES, PALACE_TILE_IDS, activePalace, applyDecide, applyMove, applyPalaceTile, applyUpgrade,
    competencyOptions, getLegalMoves, validateDecide,
    type GameState, type HexId, type PalaceTileId,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer, withStructure } from "./fixtures.ts";

// 平原玩家的工坊在 C6 和 E1。E3 也是平原，离得远，不在可达范围内
const base = readyGame();
const plains = seatOf(base, "plains");
const game = withPlayer(turnOf(base, plains), plains, { tools: 10, coins: 20 });

/** 平原玩家把 C6 升成宫殿（先把 C6 换成行会）。palaceTile 不是 null 就是轮抽开局：板块已经在手上 */
function buildPalace(palaceTile: PalaceTileId | null): GameState {
    const s = withPlayer(withStructure(game, "C6", plains, "guild"), plains, { palaceTile });
    return applyUpgrade(s, plains, "C6", "palace").state;
}

describe("数据", () => {
    it("17 块都在表里，编号和键一样", () => {
        for (const id of PALACE_TILE_IDS) expect(PALACE_TILES[id].id).toBe(id);
    });
});

describe("宫殿建好才生效", () => {
    it("有板块、宫殿还没建：null；建好了：板块编号", () => {
        expect(activePalace(withPlayer(game, plains, { palaceTile: 17 }).players[plains])).toBeNull();
        expect(activePalace(buildPalace(17).players[plains])).toBe(17);
    });
});

describe("建宫殿时的奖励", () => {
    it("轮抽开局（板块已经在手上）：升宫殿时马上拿。17 号：10 分", () => {
        const before = withPlayer(withStructure(game, "C6", plains, "guild"), plains, { palaceTile: 17 });
        const { state, events } = applyUpgrade(before, plains, "C6", "palace");
        expect(state.players[plains].vp - before.players[plains].vp).toBe(10);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { vp: 10 }, reason: "palaceBonus" });
    });
    it("固定组合开局：升宫殿以后选板块，选的时候马上拿", () => {
        const s = buildPalace(null);
        expect(s.pending[0].kind).toBe("palaceTile");
        const { state } = applyPalaceTile(s, plains, 17);
        expect(state.players[plains].vp - s.players[plains].vp).toBe(10);
    });
    it("10 号：12 能量、2 本任选颜色的书，选颜色的决策排在最前面", () => {
        const s = withPlayer(buildPalace(null), plains, { power: [12, 0, 0] });
        const { state } = applyPalaceTile(s, plains, 10);
        expect(state.players[plains].power).toEqual([0, 12, 0]);
        expect(state.pending[0]).toMatchObject({ kind: "bookColor", count: 2 });
    });
    it("要选的东西插在队列最前面，原来排着的往后挪", () => {
        const s = buildPalace(null);
        const queued: GameState = { ...s, pending: [...s.pending, { id: "later", seat: plains, kind: "bookColor", count: 1 }] };
        const { state } = applyPalaceTile(queued, plains, 10);
        expect(state.pending.map((d) => d.id)).toEqual([`palace-${queued.version}-books`, "later"]);
    });
    it("5 号：免费选一块能力板块（照常按位置拿学科奖励）", () => {
        const s = buildPalace(null);
        const { state } = applyPalaceTile(s, plains, 5);
        expect(state.pending[0]).toMatchObject({ kind: "competency", options: competencyOptions(s, plains) });
    });
});

describe("11 号：免费拿一个城市板块", () => {
    const s = applyPalaceTile(buildPalace(null), plains, 11).state;

    it("排一个选城市板块的决策，cityId 是 -1（地图上没有这座城市）", () => {
        expect(s.pending[0]).toMatchObject({ kind: "cityTile", cityId: -1 });
    });
    it("选了以后：钥匙 +1、拿到板块；地图上的城市不变", () => {
        const { state } = applyDecide(s, plains, { kind: "cityTile", tile: "coins" });
        expect(state.players[plains].keys).toBe(s.players[plains].keys + 1);
        expect(state.players[plains].cityTiles).toEqual(["coins"]);
        expect(state.cities).toEqual(s.cities);
    });
    it("算组成了一座城市：猫人族选完城市板块，再任选学科前进 3 次、1 本任选颜色的书", () => {
        const felines = withPlayer(buildPalace(null), plains, { faction: "felines" });
        const { state } = applyPalaceTile(felines, plains, 11);
        expect(state.pending.map((d) => d.kind).slice(0, 5)).toEqual(["cityTile", "scienceLevels", "scienceLevels", "scienceLevels", "bookColor"]);
    });
    it("蜥蜴：选完城市板块，再来一次改造并建造（1 把免费铲子，工坊不花钱）；DIY 版先拿 3 能量", () => {
        const lizards = withPlayer(buildPalace(null), plains, { faction: "lizards" });
        const { state } = applyPalaceTile(lizards, plains, 11);
        expect(state.pending[1]).toMatchObject({ seat: plains, kind: "spades", spades: 1, canBuild: true, freeWorkshop: true });
        const diy = { ...lizards, options: { ...lizards.options, diyBalance: true } };
        const { events } = applyPalaceTile(diy, plains, 11);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { power: 3 }, reason: "faction" });
    });
    it("别的派系：只有选城市板块", () => {
        expect(s.pending.filter((d) => d.seat === plains).map((d) => d.kind)).toEqual(["cityTile"]);
    });
});

describe("16 号：一座行会放到任意一个家园地形格上", () => {
    const s = applyPalaceTile(buildPalace(null), plains, 16).state;
    const check = (state: GameState, hex: HexId) => validateDecide(state, plains, state.pending[0].id, { kind: "placeBuilding", hex });

    it("排一个放行会的决策", () => {
        expect(s.pending[0]).toMatchObject({ kind: "placeBuilding", structure: "guild" });
    });
    it("E3 是平原，离得远也能放：行会从规划板上拿走，算建造", () => {
        expect(check(s, "E3")).toBeNull();
        const { state, events } = applyDecide(s, plains, { kind: "placeBuilding", hex: "E3" });
        expect(state.hexes.E3.structure).toEqual({ owner: plains, type: "guild", neutral: false, annex: false, city: null });
        expect(state.players[plains].buildingsLeft.guild).toBe(s.players[plains].buildingsLeft.guild - 1);
        expect(state.turn!.builtHexes).toContain("E3");
        expect(events).toEqual([{ type: "built", seat: plains, hex: "E3", structure: "guild" }]);
    });
    it("不是家园地形：not-home-terrain（不能改造）；有建筑：hex-occupied；规划板上没有行会：limit-reached", () => {
        expect(check(s, "D5")).toBe("not-home-terrain");
        expect(check(s, "E1")).toBe("hex-occupied");
        const noGuild = withPlayer(s, plains, { buildingsLeft: { ...s.players[plains].buildingsLeft, guild: 0 } });
        expect(check(noGuild, "E3")).toBe("limit-reached");
    });
    it("可以不放", () => {
        expect(applyDecide(s, plains, { kind: "placeBuilding", skip: true }).state.pending).toEqual(s.pending.slice(1));
    });
});

describe("15 号：三份奖励，自己定顺序", () => {
    const s = applyPalaceTile(buildPalace(null), plains, 15).state;

    it("排一个选顺序的决策，三份都能选", () => {
        expect(s.pending[0]).toMatchObject({ kind: "rewardOrder", rewards: ["spades", "bridges", "books"] });
        expect(getLegalMoves(s, plains).map((m) => (m.t === "decide" && m.choice.kind === "rewardOrder" ? m.choice.next : null)))
            .toEqual(["spades", "bridges", "books"]);
    });
    it("先建桥：两座桥排在最前面，后面再选剩下两份", () => {
        const { state } = applyDecide(s, plains, { kind: "rewardOrder", next: "bridges" });
        expect(state.pending.slice(0, 3).map((d) => d.kind)).toEqual(["bridge", "bridge", "rewardOrder"]);
        expect(state.pending[2]).toMatchObject({ rewards: ["spades", "books"] });
    });
    it("先拿书：书马上到手（选颜色），只剩两份时还要再选一次；最后一份不用选", () => {
        const first = applyDecide(s, plains, { kind: "rewardOrder", next: "books" }).state;
        expect(first.players[plains].books).toEqual(s.players[plains].books); // 灰色的书要先选颜色
        expect(first.pending.slice(0, 2).map((d) => d.kind)).toEqual(["bookColor", "rewardOrder"]);
        const afterBooks = applyMove(first, plains, { t: "decide", id: first.pending[0].id, choice: { kind: "bookColor", books: { law: 2 } } }).state;
        const second = applyMove(afterBooks, plains, { t: "decide", id: afterBooks.pending[0].id, choice: { kind: "rewardOrder", next: "spades" } }).state;
        expect(second.pending.slice(0, 3).map((d) => d.kind)).toEqual(["spades", "bridge", "bridge"]);
        expect(second.pending[0]).toMatchObject({ spades: 2, canBuild: true });
    });
});