// "DIY 平衡"的板块部分（SetupOptions.diyTiles）：第 1 步只改数值的 8 处。
// 每处都测两边：开了是 DIY 版；没开、或者只开了老的 diyBalance（以前的 DIY 对局），还是官方的。
import { describe, it, expect } from "vitest";
import {
    BONUS_TILES, DIY_BONUS_TILES, DIY_BOOK_ACTIONS, DIY_PALACE_TILES, DIY_PALACE_TILE_INCOME, PALACE_TILES,
    applyBookAction, applyPalaceTile, applyPass, applySpecialAction, applyUpgrade, bonusTileDef, bookActionDef,
    createGame, incomeOf, palaceTileDef, palaceTileIncome, updateCities,
    type BookActionId, type GameState, type PalaceTileId,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withDiy, withDiyTiles, withPlayer, withStructure } from "./fixtures.ts";

// 平原玩家的工坊在 C6 和 E1
const base = readyGame();
const plains = seatOf(base, "plains");
const swamp = seatOf(base, "swamp");
const game = withPlayer(turnOf(base, plains), plains, { tools: 10, coins: 20 });
const diy = withDiyTiles(game);
/** 以前开了"DIY 平衡"的局：只有 diyBalance，没有 diyTiles */
const oldDiy = withDiy(game);

/** 平原玩家的宫殿已经建好，宫殿板块是 tile */
function withPalace(state: GameState, tile: PalaceTileId): GameState {
    const p = state.players[plains];
    return withPlayer(state, plains, { palaceTile: tile, buildingsLeft: { ...p.buildingsLeft, palace: 0 } });
}

describe("数据", () => {
    it("覆盖表里的编号都是存在的板块", () => {
        for (const id of Object.keys(DIY_PALACE_TILES)) expect(PALACE_TILES[Number(id) as PalaceTileId]).toBeDefined();
        for (const id of Object.keys(DIY_PALACE_TILE_INCOME)) expect(PALACE_TILES[Number(id) as PalaceTileId]).toBeDefined();
        for (const id of Object.keys(DIY_BONUS_TILES)) expect(BONUS_TILES[id as keyof typeof BONUS_TILES]).toBeDefined();
        for (const id of Object.keys(DIY_BOOK_ACTIONS)) expect(bookActionDef(id as BookActionId)).toBeDefined();
    });
    it("覆盖的项不带编号：盖上去以后编号还是原来的", () => {
        for (const id of [1, 3, 7, 8, 15] as PalaceTileId[]) expect(palaceTileDef(id, { diyTiles: true }).id).toBe(id);
    });
    it("没开开关：取到的就是官方那一份", () => {
        for (const id of [1, 3, 7, 8, 15] as PalaceTileId[]) {
            expect(palaceTileDef(id)).toBe(PALACE_TILES[id]);
            expect(palaceTileDef(id, { diyTiles: false })).toBe(PALACE_TILES[id]);
        }
        expect(bonusTileDef("power4coins2")).toBe(BONUS_TILES.power4coins2);
    });
    it("没改的宫殿板块：开了也和官方一样", () => {
        for (const id of [10, 13, 14, 16, 17, 18, 19, 20] as PalaceTileId[]) {
            expect(palaceTileDef(id, { diyTiles: true })).toEqual(PALACE_TILES[id]);
            expect(palaceTileIncome(id, { diyTiles: true })).toEqual(palaceTileIncome(id));
        }
    });
    it("新开的局把开关记下来：不写就是没开", () => {
        const options = { playerCount: 3, mapId: "aoi-base", setupMode: { kind: "sets" } } as const;
        expect(createGame({ ...options, diyBalance: true, diyTiles: true }, "s").options.diyTiles).toBe(true);
        expect(createGame(options, "s").options.diyTiles).toBeUndefined();
    });
});

describe("收入", () => {
    const p = (palaceTile: PalaceTileId) => ({
        ...game.players[plains], palaceTile, buildingsLeft: { ...game.players[plains].buildingsLeft, palace: 0 },
        bonusTile: null,
    });
    // 宫殿建出去以后规划板上露出来的格子另有收入，这里只看宫殿板块那一份：两边相减
    const palacePart = (tile: PalaceTileId, options: object) => {
        const all = incomeOf(p(tile), options);
        const none = incomeOf({ ...p(tile), palaceTile: null }, options);
        const diff: Record<string, number> = {};
        for (const k of ["power", "coins", "tools"] as const) {
            const n = (all[k] ?? 0) - (none[k] ?? 0);
            if (n !== 0) diff[k] = n;
        }
        return diff;
    };
    it("宫殿板块 1：5 能量 → 5 能量、1 工具", () => {
        expect(palacePart(1, {})).toEqual({ power: 5 });
        expect(palacePart(1, { diyTiles: true })).toEqual({ power: 5, tools: 1 });
    });
    it("宫殿板块 3：2 能量 → 5 能量、1 工具", () => {
        expect(palacePart(3, {})).toEqual({ power: 2 });
        expect(palacePart(3, { diyTiles: true })).toEqual({ power: 5, tools: 1 });
    });
    it("宫殿板块 7：4 能量 → 6 能量、2 金币", () => {
        expect(palacePart(7, {})).toEqual({ power: 4 });
        expect(palacePart(7, { diyTiles: true })).toEqual({ power: 6, coins: 2 });
    });
    it("宫殿板块 8：2 金币、2 能量、1 工具 → 2 金币、4 能量、1 工具", () => {
        expect(palacePart(8, {})).toEqual({ coins: 2, power: 2, tools: 1 });
        expect(palacePart(8, { diyTiles: true })).toEqual({ coins: 2, power: 4, tools: 1 });
    });
    it("只开了老的 diyBalance：宫殿收入还是官方的", () => {
        expect(palacePart(7, { diyBalance: true })).toEqual({ power: 4 });
    });
    it("回合奖励板块「能量和金币」：4 能量 2 金币 → 4 能量 3 金币", () => {
        const q = { ...game.players[plains], bonusTile: "power4coins2" as const };
        const none = { ...q, bonusTile: null };
        expect((incomeOf(q).coins ?? 0) - (incomeOf(none).coins ?? 0)).toBe(2);
        expect((incomeOf(q, { diyTiles: true }).coins ?? 0) - (incomeOf(none, { diyTiles: true }).coins ?? 0)).toBe(3);
        expect((incomeOf(q, { diyTiles: true }).power ?? 0) - (incomeOf(none, { diyTiles: true }).power ?? 0)).toBe(4);
        expect((incomeOf(q, { diyBalance: true }).coins ?? 0) - (incomeOf(none, { diyBalance: true }).coins ?? 0)).toBe(2);
    });
});

describe("宫殿板块 3：学校变回行会，DIY 版不再另得 3 分、1 工具", () => {
    const at = (state: GameState) => withStructure(withPalace(state, 3), "C6", plains, "school");
    it("官方：3 分、1 工具", () => {
        const s = at(game);
        const { state } = applySpecialAction(s, plains, "palace:3", "C6");
        expect(state.players[plains].vp - s.players[plains].vp).toBe(3);
        expect(state.players[plains].tools - s.players[plains].tools).toBe(1);
    });
    it("DIY：学校照样变回行会、算建了一座行会，但不拿分和工具", () => {
        const s = at(diy);
        const { state, events } = applySpecialAction(s, plains, "palace:3", "C6");
        expect(state.hexes.C6.structure!.type).toBe("guild");
        expect(state.turn!.builtHexes).toEqual(["C6"]);
        expect(state.players[plains].vp).toBe(s.players[plains].vp);
        expect(state.players[plains].tools).toBe(s.players[plains].tools);
        expect(events.filter((e) => e.type === "resources")).toEqual([]);
    });
    it("只开了老的 diyBalance：还是 3 分、1 工具", () => {
        const s = at(oldDiy);
        const { state } = applySpecialAction(s, plains, "palace:3", "C6");
        expect(state.players[plains].vp - s.players[plains].vp).toBe(3);
    });
});

describe("宫殿板块 7：pass 时每座学校 3 分 → 2 分", () => {
    const passVp = (state: GameState) => {
        let s = withStructure(withPalace(state, 7), "C6", plains, "school");
        s = withStructure(s, "E1", plains, "school");
        const { events } = applyPass(s, plains, s.board.bonusTiles[0].id);
        return events.find((e) => e.type === "resources" && e.reason === "palacePass");
    };
    it("官方：2 座学校 6 分", () => {
        expect(passVp(game)).toEqual({ type: "resources", seat: plains, delta: { vp: 6 }, reason: "palacePass" });
    });
    it("DIY：2 座学校 4 分", () => {
        expect(passVp(diy)).toEqual({ type: "resources", seat: plains, delta: { vp: 4 }, reason: "palacePass" });
    });
});

describe("宫殿板块 8：6 能量；DIY 版只要 3 座建筑", () => {
    // C6 行会 2 + D5 行会 2 + D6 行会 2：3 座、6 能量
    let three = withStructure(game, "C6", plains, "guild");
    three = withStructure(three, "D5", plains, "guild");
    three = withStructure(three, "D6", plains, "guild");
    it("官方：3 座组不成", () => {
        expect(updateCities(withPalace(three, 8), plains).state.cities).toEqual([]);
    });
    it("DIY：3 座、6 能量就组成城市", () => {
        const { state, events } = updateCities(withPalace(withDiyTiles(three), 8), plains);
        expect(state.cities).toHaveLength(1);
        expect(events[0]).toMatchObject({ type: "cityFounded", hexes: ["C6", "D5", "D6"] });
    });
    it("DIY 也还要 6 能量：3 座工坊（3 能量）组不成", () => {
        let s = withStructure(game, "C6", plains, "workshop");
        s = withStructure(s, "D5", plains, "workshop");
        s = withStructure(s, "D6", plains, "workshop");
        expect(updateCities(withPalace(withDiyTiles(s), 8), plains).state.cities).toEqual([]);
    });
    it("DIY：别的宫殿板块还是要 4 座（3 座、7 能量也组不成）", () => {
        // C6 行会 2 + D5 行会 2 + D6 宫殿 3：3 座、7 能量
        const seven = withStructure(three, "D6", plains, "palace");
        expect(updateCities(withPalace(withDiyTiles(seven), 1), plains).state.cities).toEqual([]);
        expect(updateCities(withPalace(withDiyTiles(seven), 8), plains).state.cities).toHaveLength(1);
    });
    it("DIY：有纪念碑的城还是只要 2 座", () => {
        // C6 纪念碑 4 + D5 行会 2：2 座、6 能量
        let s = withStructure(game, "D5", plains, "guild");
        s = { ...s, hexes: { ...s.hexes, C6: { ...s.hexes.C6, structure: { owner: plains, type: "monument", neutral: true, annex: false, city: null } } } };
        expect(updateCities(withPalace(withDiyTiles(s), 8), plains).state.cities).toHaveLength(1);
    });
    it("DIY：宫殿还没建好不算", () => {
        const s = withPlayer(withDiyTiles(three), plains, { palaceTile: 8 });
        expect(updateCities(s, plains).state.cities).toEqual([]);
    });
});

describe("宫殿板块 15：三份奖励里的铲子 2 把 → 3 把", () => {
    const built = (state: GameState) => {
        const s = withPlayer(withStructure(state, "C6", plains, "guild"), plains, { palaceTile: null });
        return applyPalaceTile(applyUpgrade(s, plains, "C6", "palace").state, plains, 15).state;
    };
    it("官方：2 把", () => {
        expect(built(game).pending.find((d) => d.kind === "spades")).toMatchObject({ spades: 2, canBuild: true });
    });
    it("DIY：3 把，桥和书不变", () => {
        const s = built(diy);
        expect(s.pending.find((d) => d.kind === "spades")).toMatchObject({ spades: 3, canBuild: true, pack: { part: "spades" } });
        expect(s.pending.filter((d) => d.kind === "bridge")).toHaveLength(2);
        expect(s.pending.find((d) => d.kind === "bookColor")).toMatchObject({ count: 2 }); // 能不能同一学科跟官方走，这里不管
    });
});

describe("书本行动", () => {
    const ready = (state: GameState) => {
        const s = withPlayer(state, plains, { books: { banking: 2, law: 1, engineering: 0, medicine: 0 } });
        return { ...s, board: { ...s.board, bookActions: ["coins6", "guildVp", "power5"] as BookActionId[] } };
    };
    it("2 本书换金币：官方 6，DIY 7", () => {
        const a = ready(game);
        expect(applyBookAction(a, plains, "coins6", { banking: 2 }).state.players[plains].coins - a.players[plains].coins).toBe(6);
        const b = ready(diy);
        expect(applyBookAction(b, plains, "coins6", { banking: 2 }).state.players[plains].coins - b.players[plains].coins).toBe(7);
    });
    it("行会得分：官方每座 2 分；DIY 先得 1 分，每座再 2 分（别人的行会不算）", () => {
        const guilds = (state: GameState) => withStructure(withStructure(ready(state), "C6", plains, "guild"), "C7", swamp, "guild");
        const a = guilds(game);
        expect(applyBookAction(a, plains, "guildVp", { banking: 2 }).state.players[plains].vp - a.players[plains].vp).toBe(2);
        const b = guilds(diy);
        const { state, events } = applyBookAction(b, plains, "guildVp", { banking: 2 });
        expect(state.players[plains].vp - b.players[plains].vp).toBe(3);
        expect(events).toEqual([
            { type: "resources", seat: plains, delta: { vp: 3, books: { banking: -2 } }, reason: "bookAction" },
        ]);
    });
    it("DIY 行会得分：一座行会都没有也得 1 分", () => {
        const b = ready(diy);
        expect(applyBookAction(b, plains, "guildVp", { banking: 2 }).state.players[plains].vp - b.players[plains].vp).toBe(1);
    });
    it("只开了老的 diyBalance：还是 6 金币", () => {
        const a = ready(oldDiy);
        expect(applyBookAction(a, plains, "coins6", { banking: 2 }).state.players[plains].coins - a.players[plains].coins).toBe(6);
    });
    it("没改的书本行动开了也一样：5 能量", () => {
        expect(bookActionDef("power5", { diyTiles: true })).toEqual(bookActionDef("power5"));
    });
});
