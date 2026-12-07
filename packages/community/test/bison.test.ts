// 野牛族：照《实现计划-M7-1-地基》第 2.2 节的裁定表逐条测。
import { beforeAll, describe, expect, it } from "vitest";
import {
    PLANNING_DISPLAYS, incomeOf, innovationCount, leechAmounts, riverCityOptions, structurePower, updateCities,
    type GameEvent, type GameState, type PalaceTileId, type Seat, type StructureType,
} from "@aoi/engine/aoi";
import { registerCommunity } from "../src/index.ts";
import { draftGame, placeAll, seatOf, turnOf, withPlayer, withStructure, withoutStructure } from "./helpers.ts";

let game: GameState; // 第 1 轮：野牛族（平原）、圣者（沼泽）、航海家（森林），初始工坊都放好了
let lastEvents: GameEvent[]; // 放最后一座初始工坊那一步的事件：里面有第 1 轮的收入
let bison: Seat;
let other: Seat;

beforeAll(() => {
    registerCommunity();
    const start = draftGame([
        { faction: "c-bison", planning: "plains" }, { faction: "blessed", planning: "swamp" }, { faction: "navigators", planning: "forest" },
    ]);
    ({ state: game, events: lastEvents } = placeAll(start));
    bison = seatOf(game, "c-bison");
    other = seatOf(game, "blessed");
});

/** 清掉地图上野牛族的建筑，再在 hexes 上依次放 types（都是连着的格子） */
function build(state: GameState, seat: Seat, hexes: string[], types: StructureType[]): GameState {
    let next = state;
    for (const [id, h] of Object.entries(state.hexes)) if (h.structure?.owner === seat) next = withoutStructure(next, id);
    types.forEach((type, i) => { next = withStructure(next, hexes[i], seat, type); });
    return next;
}
/** aoi-base 上连成一串的四格（F8、F9 挨着，H8、H9 挨着，中间隔着河 G9）；这里只用同一边的和另外找的 */
const ROW = ["F8", "F9", "F10", "F11"];
const cities = (state: GameState, seat: Seat): number => updateCities(state, seat).state.cities.filter((c) => c.owner === seat).length;
/** 宫殿已经建好，宫殿板块是 tile */
function withPalace(state: GameState, seat: Seat, tile: PalaceTileId): GameState {
    return withPlayer(state, seat, { palaceTile: tile, buildingsLeft: { ...state.players[seat].buildingsLeft, palace: 0 } });
}

describe("野牛族：开局和收入", () => {
    it("开局工程 1 级、医学 1 级（加在规划板自己的等级上），别的和普通派系一样", () => {
        const p = game.players[bison];
        const display = PLANNING_DISPLAYS.plains.startScience;
        expect(p.science).toEqual({
            banking: display.banking ?? 0, law: display.law ?? 0,
            engineering: (display.engineering ?? 0) + 1, medicine: (display.medicine ?? 0) + 1,
        });
        expect(p.buildingsLeft.workshop).toBe(7); // 照常放了两座初始工坊
    });
    it("每轮收入多 4 能量，第 1 轮就有", () => {
        const p = game.players[bison];
        const plain = incomeOf({ ...p, faction: "blessed" }, game.options);
        expect(incomeOf(p, game.options).power).toBe((plain.power ?? 0) + 4);
        expect({ ...incomeOf(p, game.options), power: 0 }).toEqual({ ...plain, power: 0 });
        expect(game.round).toBe(1);
        const income = lastEvents.find((e) => e.type === "resources" && e.seat === bison && e.reason === "income");
        expect(income).toMatchObject({ delta: { power: (plain.power ?? 0) + 4 } });
    });
});

describe("野牛族：每座工坊算 2 点能量值", () => {
    const s = (type: StructureType, extra: { neutral?: boolean; annex?: boolean } = {}) =>
        ({ owner: bison, type, neutral: extra.neutral ?? false, annex: extra.annex ?? false, city: null });
    it("工坊 2；带附楼的工坊 3；中立工坊也是 2；别的建筑不变", () => {
        expect(structurePower(s("workshop"), game)).toBe(2);
        expect(structurePower(s("workshop", { annex: true }), game)).toBe(3);
        expect(structurePower(s("workshop", { neutral: true }), game)).toBe(2);
        expect(structurePower(s("guild"), game)).toBe(2);
        expect(structurePower(s("school"), game)).toBe(2);
        expect(structurePower(s("palace"), game)).toBe(3);
        expect(structurePower(s("university"), game)).toBe(3);
        expect(structurePower(s("tower", { neutral: true }), game)).toBe(2);
        expect(structurePower(s("monument", { neutral: true }), game)).toBe(4);
    });
    it("别人的工坊还是 1", () => {
        expect(structurePower({ ...s("workshop"), owner: other }, game)).toBe(1);
    });
    it("吸能：别人在野牛族的工坊旁边建造，野牛族吸 2；野牛族自己建造时别人吸的不变", () => {
        let state = build(game, bison, ["F8"], ["workshop"]);
        state = withStructure(state, "F9", other, "workshop");
        expect(leechAmounts(state, other, "F9")).toContainEqual({ seat: bison, power: 2 });
        expect(leechAmounts(state, bison, "F8")).toContainEqual({ seat: other, power: 1 });
        // 两座工坊都挨着：2 + 2
        state = withStructure(withStructure(state, "F10", bison, "workshop"), "F9", other, "guild");
        expect(leechAmounts(state, other, "F9")).toContainEqual({ seat: bison, power: 4 });
    });
    it("创新板块「宪法」（按建筑能量值之和算分）：工坊按 2 算", () => {
        const state = build(game, bison, ROW, ["workshop", "workshop", "guild"]);
        expect(innovationCount(state, bison, "power")).toBe(6);
        expect(innovationCount(withPlayer(state, bison, { faction: "blessed" }), bison, "power")).toBe(4);
        expect(innovationCount(state, bison, "workshop")).toBe(2); // 数座数的不受影响
    });
});

describe("野牛族：3 座建筑就能组成城市", () => {
    it("3 座、能量值够 7：组成城市（官方派系要 4 座）", () => {
        const state = build(game, bison, ROW, ["workshop", "workshop", "palace"]); // 2 + 2 + 3 = 7
        expect(cities(state, bison)).toBe(1);
        expect(cities(withPlayer(state, bison, { faction: "blessed" }), bison)).toBe(0);
    });
    it("能量值的要求不变：3 座工坊只有 6，不够", () => {
        expect(cities(build(game, bison, ROW, ["workshop", "workshop", "workshop"]), bison)).toBe(0);
        expect(cities(build(game, bison, ROW, ["workshop", "guild", "school"]), bison)).toBe(0);
    });
    it("4 座工坊：能量值 8，组成城市（官方派系 4 座工坊只有 4 点，不够）", () => {
        const state = build(game, bison, ROW, ["workshop", "workshop", "workshop", "workshop"]);
        expect(cities(state, bison)).toBe(1);
        expect(cities(withPlayer(state, bison, { faction: "blessed" }), bison)).toBe(0);
    });
    it("带附楼的工坊：能量值 3，座数照旧算 2 座", () => {
        let state = build(game, bison, ROW, ["workshop", "guild"]); // 一座带附楼的工坊 + 一座行会：3 + 2 = 5，座数 3
        state = withStructure(state, "F8", bison, "workshop", { annex: true });
        expect(cities(state, bison)).toBe(0); // 能量值不够
        state = withStructure(state, "F10", bison, "workshop"); // 再加一座工坊：7
        expect(cities(state, bison)).toBe(1);
    });
    it("有纪念碑的还是 2 座就行", () => {
        let state = build(game, bison, ROW, ["palace"]);
        state = withStructure(state, "F9", bison, "monument", { neutral: true }); // 3 + 4 = 7，两座
        expect(cities(state, bison)).toBe(1);
    });
    it("中立工坊也算 2", () => {
        let state = build(game, bison, ROW, ["workshop", "palace"]);
        state = withStructure(state, "F10", bison, "workshop", { neutral: true }); // 2 + 3 + 2 = 7
        expect(cities(state, bison)).toBe(1);
    });
    it("和宫殿板块 8 的 DIY 版（3 座、6 点就能组城）：座数不叠加还是 3，它的 6 点照常生效", () => {
        const diy: GameState = { ...game, options: { ...game.options, diyTiles: true } };
        const three = build(withPalace(diy, bison, 8), bison, ROW, ["workshop", "workshop", "workshop"]); // 6 点、3 座
        expect(cities(three, bison)).toBe(1);
        const two = build(withPalace(diy, bison, 8), bison, ROW, ["workshop", "palace"]); // 5 点、2 座
        expect(cities(two, bison)).toBe(0);
    });
    it("隔河组城（宫殿板块 14）：同样按工坊 2、最少 3 座算", () => {
        // 河流格 G9 上边 F8、F9，下边 H8：三座工坊 6 点不够；把 H8 换成宫殿就是 2 + 2 + 3 = 7
        let state = turnOf(withPalace(game, bison, 14), bison);
        state = build(state, bison, ["F8", "F9", "H8"], ["workshop", "workshop", "workshop"]);
        expect(riverCityOptions(state, bison)).toEqual([]);
        state = withStructure(state, "H8", bison, "guild");
        expect(riverCityOptions(state, bison)).toEqual([]); // 2 + 2 + 2 = 6
        state = withStructure(state, "H8", bison, "school", { annex: true }); // 2 + 2 + 3 = 7，座数 4
        expect(riverCityOptions(state, bison).length).toBeGreaterThan(0);
        expect(riverCityOptions(withPlayer(state, bison, { faction: "blessed" }), bison)).toEqual([]); // 官方派系：1 + 1 + 3 = 5
    });
});
