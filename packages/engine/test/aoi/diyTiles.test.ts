// "DIY 平衡"（现在叫 DIY@洛瑞）的板块部分和扩展派系（SetupOptions.diyTiles），当初分三步做，一步一个外层 describe。
// 每处都测两边：开了是 DIY 版；没开、或者只开了老的 diyBalance（以前的 DIY 对局），还是官方的。
// 几个 describe 里各自的小工具（game、withPalace……）写法不一样，留在各自的 describe 里
import { describe, it, expect } from "vitest";
import {
    BONUS_TILES, COMPETENCY_ROW_REWARD, DIY_BONUS_TILES, DIY_BOOK_ACTIONS, DIY_PALACE_TILES, DIY_PALACE_TILE_INCOME, PALACE_TILES, applyBookAction,
    applyMove, applyPalaceTile, applyPass, applySpecialAction, applyTerraformAndBuild, applyUpgrade, bonusTileDef, bookActionDef, collectIncome,
    competencyDef, createGame, factionCityRewards, factionDef, getLegalMoves, incomeOf, palaceIncomeLevels, palaceTileDef, palaceTileIncome,
    updateCities, upgradeWorkshopOptions, validateMove, validateSpecialAction, type BookActionId, type Decision, type FactionId, type GameState,
    type HexId, type Move, type PalaceTileId, type PlayerState, type ResourceBundle,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withDiy, withDiyTiles, withPlayer, withStructure } from "./fixtures.ts";

describe("第 1 步：只改数值的 8 处", () => {
    // "DIY 平衡"的板块部分（SetupOptions.diyTiles）：第 1 步只改数值的 8 处。
    // 每处都测两边：开了是 DIY 版；没开、或者只开了老的 diyBalance（以前的 DIY 对局），还是官方的。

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
});

describe("第 2 步：有新效果的 8 处（宫殿板块 2、4、5、6、9、11、12，能力板块「4 能量」）", () => {
    // "DIY 平衡"的板块部分（SetupOptions.diyTiles）第 2 步：有新效果的 8 处
    // （宫殿板块 2、4、5、6、9、11、12，能力板块「4 能量」）。
    // 每处都测两边：开了是 DIY 版；没开、或者只开了老的 diyBalance（以前的 DIY 对局），还是官方的。

    // 平原玩家的工坊在 C6 和 E1
    const base = readyGame();
    const plains = seatOf(base, "plains");
    const game = withPlayer(turnOf(base, plains), plains, { tools: 10, coins: 20, scholars: 2 });
    const diy = withDiyTiles(game);
    /** 以前开了"DIY 平衡"的局：只有 diyBalance，没有 diyTiles */
    const oldDiy = withDiy(game);

    /** 平原玩家的宫殿已经建好，宫殿板块是 tile */
    function withPalace(state: GameState, tile: PalaceTileId): GameState {
        const p = state.players[plains];
        return withPlayer(state, plains, { palaceTile: tile, buildingsLeft: { ...p.buildingsLeft, palace: 0 } });
    }

    /** 在 C6 升级出宫殿、选宫殿板块 tile（建宫殿时的奖励这时候给） */
    function buildPalace(state: GameState, tile: PalaceTileId): GameState {
        const s = withPlayer(withStructure(state, "C6", plains, "guild"), plains, { palaceTile: null });
        return applyPalaceTile(applyUpgrade(s, plains, "C6", "palace").state, plains, tile).state;
    }

    /** 宫殿板块那一份收入：有这块宫殿板块和没有的收入相减 */
    function palaceIncome(state: GameState, tile: PalaceTileId): ResourceBundle {
        const p = withPalace(state, tile).players[plains];
        const all = incomeOf(p, state.options);
        const none = incomeOf({ ...p, palaceTile: null }, state.options);
        const diff: Record<string, number> = {};
        for (const k of ["power", "coins", "tools", "scholars", "vp"] as const) {
            const n = (all[k] ?? 0) - (none[k] ?? 0);
            if (n !== 0) diff[k] = n;
        }
        const books = (all.books?.gray ?? 0) - (none.books?.gray ?? 0);
        return books === 0 ? diff : { ...diff, books: { gray: books } };
    }

    const kinds = (pending: Decision[]) => pending.map((d) => d.kind);

    describe("宫殿板块 2：收入 4 能量；特殊行动 2 把铲子或者航行轨前进 1 格", () => {
        const official = withPalace(game, 2);
        const mine = withPalace(diy, 2);

        it("收入：官方没有，DIY 4 能量", () => {
            expect(palaceIncome(game, 2)).toEqual({});
            expect(palaceIncome(diy, 2)).toEqual({ power: 4 });
            expect(palaceIncome(oldDiy, 2)).toEqual({});
        });
        it("官方：不写 pick，2 把铲子；写了 pick 不认", () => {
            expect(validateSpecialAction(official, plains, "palace:2")).toBeNull();
            expect(validateSpecialAction(official, plains, "palace:2", undefined, "spades")).toBe("bad-move");
            expect(applySpecialAction(official, plains, "palace:2").state.pending[0]).toMatchObject({ kind: "spades", spades: 2 });
        });
        it("DIY：一定要写 pick", () => {
            expect(validateSpecialAction(mine, plains, "palace:2")).toBe("bad-move");
            expect(validateSpecialAction(mine, plains, "palace:2", undefined, "spades")).toBeNull();
            expect(validateSpecialAction(mine, plains, "palace:2", undefined, "sailing")).toBeNull();
        });
        it("DIY 选铲子：排 2 把免费铲子的改造并建造，航行轨不动", () => {
            const { state } = applySpecialAction(mine, plains, "palace:2", undefined, "spades");
            expect(state.pending[0]).toMatchObject({ kind: "spades", spades: 2, canBuild: true });
            expect(state.players[plains].sailing).toBe(mine.players[plains].sailing);
            expect(state.turn!.mainActionDone).toBe(true);
            expect(state.players[plains].specialsUsed).toEqual(["palace:2"]);
        });
        it("DIY 选航行：航行轨免费前进 1 格（照常拿奖励），不排铲子", () => {
            const { state, events } = applySpecialAction(mine, plains, "palace:2", undefined, "sailing");
            expect(state.players[plains].sailing).toBe(mine.players[plains].sailing + 1);
            expect(kinds(state.pending)).not.toContain("spades");
            expect(events).toContainEqual({ type: "track", seat: plains, track: "sailing", from: 0, to: 1 });
            // 航行轨不付钱：金币、学者都不少
            expect(state.players[plains].coins).toBeGreaterThanOrEqual(mine.players[plains].coins);
            expect(state.turn!.mainActionDone).toBe(true);
        });
        it("DIY：航行轨到顶了不能选航行，还能选铲子", () => {
            const top = withPlayer(mine, plains, { sailing: 3 });
            expect(validateSpecialAction(top, plains, "palace:2", undefined, "sailing")).toBe("limit-reached");
            expect(validateSpecialAction(top, plains, "palace:2", undefined, "spades")).toBeNull();
        });
        it("DIY：getLegalMoves 里两种选法都有，官方只有不写 pick 的", () => {
            const legal = getLegalMoves(mine, plains).filter((m) => m.t === "specialAction" && m.source === "palace:2");
            expect(legal).toEqual([
                { t: "specialAction", source: "palace:2", pick: "spades" },
                { t: "specialAction", source: "palace:2", pick: "sailing" },
            ]);
            expect(getLegalMoves(official, plains).filter((m) => m.t === "specialAction" && m.source === "palace:2"))
                .toEqual([{ t: "specialAction", source: "palace:2" }]);
        });
        it("只开了老的 diyBalance：还是官方的", () => {
            expect(validateSpecialAction(withPalace(oldDiy, 2), plains, "palace:2")).toBeNull();
        });
    });

    describe("宫殿板块 4：没有收入；建宫殿时 1 把免费铲子、1 工具", () => {
        it("收入：官方 2 能量，DIY 没有", () => {
            expect(palaceIncome(game, 4)).toEqual({ power: 2 });
            expect(palaceIncome(diy, 4)).toEqual({});
        });
        it("DIY：建宫殿时 1 工具，排一次 1 把免费铲子的改造并建造", () => {
            const before = withPlayer(withStructure(diy, "C6", plains, "guild"), plains, { palaceTile: null });
            const s = buildPalace(diy, 4);
            expect(s.players[plains].tools).toBe(applyUpgrade(before, plains, "C6", "palace").state.players[plains].tools + 1);
            expect(s.pending.find((d) => d.kind === "spades")).toMatchObject({ spades: 1, canBuild: true });
        });
        it("官方：建宫殿时什么都不给", () => {
            const s = buildPalace(game, 4);
            expect(kinds(s.pending)).not.toContain("spades");
        });
        it("DIY：特殊行动还是免费把工坊升成行会", () => {
            const s = withPalace(diy, 4);
            const { state } = applySpecialAction(s, plains, "palace:4", "E1");
            expect(state.hexes.E1.structure!.type).toBe("guild");
        });
    });

    describe("宫殿板块 5：建宫殿时拿的能力板块，那一格学科多 1 级、书多 1 本", () => {
        const grid = base.board.competencyGrid;
        const tile = grid.law[0]; // 法律那一列第 1 行：官方 3 级、0 本书
        const take = (state: GameState) => {
            const s = buildPalace(state, 5);
            const d = s.pending.find((x) => x.kind === "competency")!;
            return { s, d, after: applyMove(s, plains, { t: "decide", id: d.id, choice: { kind: "competency", tile } }).state };
        };
        it("DIY：选能力板块的决策上写着多给多少", () => {
            expect(take(diy).d).toMatchObject({ kind: "competency", extra: { levels: 1, books: 1 } });
            expect(take(game).d).not.toHaveProperty("extra");
        });
        it("DIY：法律比官方多前进 1 级、多拿 1 本法律书", () => {
            // 平原玩家是哲学家：拿能力板块本来就多 1 本这一列的书，两边都有，所以比两边的差
            const gained = (r: ReturnType<typeof take>) => ({
                levels: r.after.players[plains].science.law - r.s.players[plains].science.law,
                books: r.after.players[plains].books.law - r.s.players[plains].books.law,
            });
            const official = gained(take(game));
            const mine = gained(take(diy));
            expect(official.levels).toBe(COMPETENCY_ROW_REWARD[0].levels);
            expect(mine).toEqual({ levels: official.levels + 1, books: official.books + 1 });
        });
        it("DIY：升级出学校时拿的能力板块不多给", () => {
            const s = withStructure(diy, "C6", plains, "guild");
            const { state } = applyUpgrade(s, plains, "C6", "school");
            expect(state.pending.find((d) => d.kind === "competency")).not.toHaveProperty("extra");
        });
    });

    describe("宫殿板块 6：特殊行动任选学科一共前进 3 级", () => {
        it("官方：一个决策，一门学科前进 2 级", () => {
            const { state } = applySpecialAction(withPalace(game, 6), plains, "palace:6");
            expect(state.pending.filter((d) => d.kind === "scienceLevels")).toEqual([
                expect.objectContaining({ kind: "scienceLevels", levels: 2 }),
            ]);
        });
        it("DIY：三个决策，每个 1 级，编号只差最后的序号（算同一批）", () => {
            const s = withPalace(diy, 6);
            const { state } = applySpecialAction(s, plains, "palace:6");
            const levels = state.pending.filter((d) => d.kind === "scienceLevels");
            expect(levels).toHaveLength(3);
            expect(levels.every((d) => d.kind === "scienceLevels" && d.levels === 1)).toBe(true);
            expect(levels.map((d) => d.id)).toEqual([0, 1, 2].map((i) => `special-${s.version}-level-${i}`));
        });
        it("DIY：三级可以都给同一门", () => {
            let s = applySpecialAction(withPalace(diy, 6), plains, "palace:6").state;
            const start = s.players[plains].science.banking;
            for (let i = 0; i < 3; i++) {
                const d = s.pending.find((x) => x.kind === "scienceLevels")!;
                s = applyMove(s, plains, { t: "decide", id: d.id, choice: { kind: "scienceLevels", discipline: "banking" } }).state;
            }
            expect(s.players[plains].science.banking).toBe(start + 3);
        });
    });

    describe("宫殿板块 9：飞一次 3 分，再任选一门学科前进 1 级", () => {
        it("官方：5 分，不排学科", () => {
            const s = withPalace(game, 9);
            const { state } = applyTerraformAndBuild(s, plains, "E3", 0, true, true);
            expect(state.players[plains].vp - s.players[plains].vp).toBe(5);
            expect(kinds(state.pending)).not.toContain("scienceLevels");
        });
        it("DIY：3 分，排一个学科前进 1 级", () => {
            const s = withPalace(diy, 9);
            const { state, events } = applyTerraformAndBuild(s, plains, "E3", 0, true, true);
            expect(state.players[plains].vp - s.players[plains].vp).toBe(3);
            expect(events).toContainEqual({ type: "resources", seat: plains, delta: { scholars: -1, vp: 3 }, reason: "flight" });
            expect(state.pending).toContainEqual({ id: `build-${s.version}-flight`, seat: plains, kind: "scienceLevels", levels: 1 });
        });
        it("DIY：不飞就不给", () => {
            const s = withPalace(diy, 9);
            const { state } = applyTerraformAndBuild(s, plains, "D5", 1, false);
            expect(kinds(state.pending)).not.toContain("scienceLevels");
        });
        it("DIY：带免费铲子的改造并建造飞过去也给", () => {
            const s: GameState = { ...withPalace(diy, 9), pending: [{ id: "sp", seat: plains, kind: "spades", spades: 2, canBuild: true }] };
            const { state } = applyMove(s, plains, { t: "decide", id: "sp", choice: { kind: "spades", hex: "E3", build: true, flight: true } });
            expect(state.players[plains].vp - s.players[plains].vp).toBe(3);
            expect(state.pending).toContainEqual(expect.objectContaining({ id: "sp-flight", kind: "scienceLevels", levels: 1 }));
        });
    });

    describe("宫殿板块 11：收入改成一门学科前进 2 级", () => {
        it("收入的资源：官方 1 工具，DIY 没有", () => {
            expect(palaceIncome(game, 11)).toEqual({ tools: 1 });
            expect(palaceIncome(diy, 11)).toEqual({});
        });
        it("DIY：收入阶段排一个「一门学科前进 2 级」", () => {
            const s = { ...withPalace(diy, 11), round: 3 };
            expect(palaceIncomeLevels(s.players[plains], s.options)).toBe(2);
            expect(collectIncome(s).pending).toContainEqual({ id: `income-3-${plains}-palace`, seat: plains, kind: "scienceLevels", levels: 2 });
        });
        it("官方、宫殿还没建好：不排", () => {
            const official = { ...withPalace(game, 11), round: 3 };
            expect(collectIncome(official).pending.filter((d) => d.seat === plains && d.id.endsWith("-palace"))).toEqual([]);
            const notBuilt = { ...withPlayer(diy, plains, { palaceTile: 11 }), round: 3 };
            expect(palaceIncomeLevels(notBuilt.players[plains], notBuilt.options)).toBe(0);
        });
        it("DIY：建宫殿时还是拿城市板块", () => {
            expect(buildPalace(diy, 11).pending.find((d) => d.kind === "cityTile")).toMatchObject({ cityId: -1 });
        });
    });

    describe("宫殿板块 12：没有收入；特殊行动 8 能量，不算主行动；每建一座工坊 2 分不变", () => {
        it("收入：官方 8 能量，DIY 没有", () => {
            expect(palaceIncome(game, 12)).toEqual({ power: 8 });
            expect(palaceIncome(diy, 12)).toEqual({});
        });
        it("官方没有特殊行动", () => {
            expect(validateSpecialAction(withPalace(game, 12), plains, "palace:12")).toBe("bad-move");
        });
        it("DIY：8 能量，做完还能做主行动；同一轮不能再用", () => {
            const s = withPalace(diy, 12);
            const { state, events } = applySpecialAction(s, plains, "palace:12");
            expect(events).toContainEqual({ type: "resources", seat: plains, delta: { power: 8 }, reason: "specialAction" });
            expect(state.turn!.mainActionDone).toBe(false);
            expect(validateMove(state, plains, { t: "terraformAndBuild", hex: "D5", spades: 1, build: true })).toBeNull();
            expect(validateSpecialAction(state, plains, "palace:12")).toBe("action-taken");
        });
        it("DIY：主行动做过了就不能用（和通灵者一样）", () => {
            const s = withPalace(diy, 12);
            const done = { ...s, turn: { ...s.turn!, mainActionDone: true } };
            expect(validateSpecialAction(done, plains, "palace:12")).toBe("main-action-done");
        });
        it("DIY：工坊得分不变", () => {
            expect(palaceTileDef(12, { diyTiles: true }).action).toEqual(palaceTileDef(12).action);
        });
    });

    describe("能力板块「4 能量」：DIY 改成 6 能量，不算主行动", () => {
        const owning = (state: GameState) => withPlayer(state, plains, { competencies: ["actionPower4"] });
        it("官方：4 能量，算主行动", () => {
            const { state, events } = applySpecialAction(owning(game), plains, "competency:actionPower4");
            expect(events).toContainEqual({ type: "resources", seat: plains, delta: { power: 4 }, reason: "specialAction" });
            expect(state.turn!.mainActionDone).toBe(true);
        });
        it("DIY：6 能量，做完还能做主行动", () => {
            const { state, events } = applySpecialAction(owning(diy), plains, "competency:actionPower4");
            expect(events).toContainEqual({ type: "resources", seat: plains, delta: { power: 6 }, reason: "specialAction" });
            expect(state.turn!.mainActionDone).toBe(false);
            expect(validateSpecialAction(state, plains, "competency:actionPower4")).toBe("action-taken");
        });
        it("只开了老的 diyBalance：还是 4 能量", () => {
            const { events } = applySpecialAction(owning(oldDiy), plains, "competency:actionPower4");
            expect(events).toContainEqual({ type: "resources", seat: plains, delta: { power: 4 }, reason: "specialAction" });
        });
        it("别的能力板块开了也不变", () => {
            expect(competencyDef("scholarVp", { diyTiles: true })).toEqual(competencyDef("scholarVp"));
        });
    });
});

describe("第 3 步：过去与未来扩展的机械人、城市规划师", () => {
    // "DIY 平衡"补全第 3 步（SetupOptions.diyTiles）：过去与未来扩展的机械人、城市规划师。
    // 每处都测两边：开了是 DIY 版；没开、或者只开了老的 diyBalance（以前的 DIY 对局），还是官方的。

    const base = readyGame();
    const plains = seatOf(base, "plains"); // 工坊在 C6、E1
    const swamp = seatOf(base, "swamp");
    /** 轮到 plains，换成 faction 这个派系，资源给够 */
    const as = (faction: FactionId, s: GameState, overrides: Partial<PlayerState> = {}): GameState =>
        withPlayer(turnOf(s, plains), plains, {
            faction, coins: 30, tools: 20, power: [0, 0, 12], books: { banking: 3, law: 3, engineering: 3, medicine: 0 }, ...overrides,
        });
    /** 这局翻开的书本行动换成这 3 个 */
    const withBooks = (s: GameState, ids: GameState["board"]["bookActions"], used: GameState["board"]["bookActionsUsed"] = []): GameState =>
        ({ ...s, board: { ...s.board, bookActions: ids, bookActionsUsed: used } });

    const diy = withDiyTiles(base);
    const oldDiy = withDiy(base);

    describe("开关：只有 diyTiles 才换成 DIY 版", () => {
        it("机械人", () => {
            expect(factionDef("mechas").bookAction).toEqual({ vp: 3, levels: 1 });
            expect(factionDef("mechas", { diyBalance: true }).bookAction).toEqual({ vp: 3, levels: 1 });
            expect(factionDef("mechas", { diyBalance: true, diyTiles: true }).bookAction).toEqual({ vp: 1, levels: 1, perBook: true });
            expect(factionDef("mechas", { diyTiles: true }).occupiedActions).toBe(true);
            expect(factionDef("mechas").occupiedActions).toBeUndefined();
            // 开局不变：工程 2 级、1 解锁
            expect(factionDef("mechas", { diyTiles: true }).start).toEqual({ unlocks: 1 });
        });
        it("城市规划师", () => {
            expect(factionDef("urbaneers").start).toEqual({});
            expect(factionDef("urbaneers", { diyBalance: true }).city).toEqual({ power: 3, freeGuild: true });
            expect(factionDef("urbaneers", { diyTiles: true }).start).toEqual({ books: { gray: 1 } });
            expect(factionDef("urbaneers", { diyTiles: true }).city).toEqual({ power: 3, freeGuild: true, schoolGuildVp: 1 });
        });
        it("别的扩展派系不变", () => {
            for (const id of ["aristocrats", "riverguards", "libellas", "futurists"] as const) {
                expect(factionDef(id, { diyBalance: true, diyTiles: true })).toEqual(factionDef(id));
            }
        });
    });

    describe("机械人 DIY：书本行动付 X 本书，得 X 分、一门学科前进 X 级", () => {
        const books = (n: number) => ({ banking: n });
        for (const [id, cost] of [["levels2", 1], ["coins6", 2], ["spade3", 3]] as const) {
            it(`${id}（付 ${cost} 本）：${cost} 分，一个"前进 ${cost} 级"的决策`, () => {
                const s = withBooks(as("mechas", diy), ["levels2", "coins6", "spade3"]);
                const { state, events } = applyMove(s, plains, { t: "bookAction", id, books: books(cost) });
                expect(events).toContainEqual({ type: "resources", seat: plains, delta: { vp: cost }, reason: "faction" });
                const mine = state.pending.filter((d) => d.id.startsWith("faction-"));
                expect(mine).toEqual([{ id: expect.stringMatching(/-level-0$/), seat: plains, kind: "scienceLevels", levels: cost }]);
                // 书本行动自己排的决策在前面
                expect(state.pending[state.pending.length - 1]).toBe(mine[0]);
            });
        }
        it("官方、老的 DIY 局：还是 3 分、1 级", () => {
            for (const g of [base, oldDiy]) {
                const s = withBooks(as("mechas", g), ["levels2", "coins6", "spade3"]);
                const { state, events } = applyMove(s, plains, { t: "bookAction", id: "spade3", books: books(3) });
                expect(events).toContainEqual({ type: "resources", seat: plains, delta: { vp: 3 }, reason: "faction" });
                expect(state.pending.filter((d) => d.id.startsWith("faction-"))).toMatchObject([{ kind: "scienceLevels", levels: 1 }]);
            }
        });
    });

    describe("机械人 DIY：派系特殊行动，做一个这轮已经有人做过的书本行动或能量行动", () => {
        const used = (g: GameState) => withBooks(as("mechas", g), ["levels2", "coins6", "spade3"], ["coins6"]);
        const occupiedBook: Move = { t: "bookAction", id: "coins6", books: { banking: 2 }, occupied: true };
        const plainBook: Move = { t: "bookAction", id: "coins6", books: { banking: 2 } };

        it("有人做过的书本行动：平常做不了，写 occupied 能做", () => {
            expect(validateMove(used(diy), plains, plainBook)).toBe("action-taken");
            expect(validateMove(used(diy), plains, occupiedBook)).toBeNull();
        });
        it("书照付，照样拿行动的东西和 X 分 X 级；行动格不再盖叉，记下派系特殊行动用过了；算主行动", () => {
            const s = used(diy);
            const { state, events } = applyMove(s, plains, occupiedBook);
            const p = state.players[plains];
            expect(p.books.banking).toBe(s.players[plains].books.banking - 2);
            expect(p.coins).toBe(s.players[plains].coins + 7); // DIY 版「金币」7 金币
            expect(events).toContainEqual({ type: "resources", seat: plains, delta: { vp: 2 }, reason: "faction" });
            expect(p.specialsUsed).toContain("faction");
            expect(state.board.bookActionsUsed).toEqual(["coins6"]);
            expect(state.turn!.mainActionDone).toBe(true);
        });
        it("没人做过的不能写 occupied；官方机械人、老的 DIY 局、别的派系都不能", () => {
            expect(validateMove(used(diy), plains, { t: "bookAction", id: "levels2", books: { banking: 1 }, occupied: true })).toBe("bad-move");
            expect(validateMove(used(base), plains, occupiedBook)).toBe("bad-move");
            expect(validateMove(used(oldDiy), plains, occupiedBook)).toBe("bad-move");
            const other = withBooks(as("philosophers", diy), ["levels2", "coins6", "spade3"], ["coins6"]);
            expect(validateMove(other, plains, occupiedBook)).toBe("bad-move");
        });
        it("能量行动也能做：不少花能量、不得分", () => {
            const s = { ...used(diy), board: { ...used(diy).board, powerActionsUsed: ["coins7" as const] } };
            expect(validateMove(s, plains, { t: "powerAction", id: "coins7" })).toBe("action-taken");
            const { state, events } = applyMove(s, plains, { t: "powerAction", id: "coins7", occupied: true });
            expect(state.players[plains].power).toEqual([4, 0, 8]); // coins7 花 4 能量
            expect(state.players[plains].vp).toBe(s.players[plains].vp);
            expect(events.filter((e) => e.type === "resources" && e.reason === "faction")).toEqual([]);
            expect(state.players[plains].specialsUsed).toContain("faction");
            expect(state.board.powerActionsUsed).toEqual(["coins7"]);
        });
        it("每轮一次：书本行动、能量行动合起来算", () => {
            const s = { ...used(diy), board: { ...used(diy).board, powerActionsUsed: ["coins7" as const] } };
            const after = withPlayer(s, plains, { specialsUsed: ["faction"] });
            expect(validateMove(after, plains, occupiedBook)).toBe("action-taken");
            expect(validateMove(after, plains, { t: "powerAction", id: "coins7", occupied: true })).toBe("action-taken");
        });
        it("getLegalMoves 列出有人做过的书本行动（occupied）；机械人没有别的派系特殊行动", () => {
            const legal = getLegalMoves(used(diy), plains);
            expect(legal).toContainEqual(occupiedBook);
            expect(legal.some((m) => m.t === "bookAction" && m.id === "coins6" && m.occupied !== true)).toBe(false);
            expect(legal.some((m) => m.t === "specialAction" && m.source === "faction")).toBe(false);
            expect(getLegalMoves(used(base), plains).some((m) => m.t === "bookAction" && m.id === "coins6")).toBe(false);
        });
    });

    describe("城市规划师 DIY：开局多 1 本任选颜色的书", () => {
        /** 开一局固定组合的扩展局，plains 拿城市规划师，打到开局的书要选颜色为止 */
        function setupBooks(options: { diyBalance?: boolean; diyTiles?: boolean }): number[] {
            const counts: number[] = [];
            let g = createGame({ playerCount: 3, mapId: "aoi-base", setupMode: { kind: "sets" }, expansion: true, ...options }, "diy3-urb");
            // 只留一个城市规划师（别的组合里有的话换成发明家）
            const sets = g.board.setupSets.map((s, i) => (i === 0 ? { ...s, faction: "urbaneers" as const } : s.faction === "urbaneers" ? { ...s, faction: "inventors" as const } : s));
            g = { ...g, board: { ...g.board, setupSets: sets } };
            // 放完初始工坊以后进入第 1 轮，开局的书、学科这些决策还在队列里：打到队列空为止
            for (let step = 0; step < 200 && (g.phase === "setup" || g.pending.length > 0); step++) {
                const d = g.pending[0];
                if (d?.kind === "bookColor" && d.id.startsWith("setup-book-")) {
                    const p = g.players[d.seat];
                    if (p.faction === "urbaneers") counts.push(d.count);
                }
                const seat = d?.seat ?? g.turn?.seat;
                if (seat === undefined) break;
                const move = getLegalMoves(g, seat)[0];
                if (move === undefined) break;
                g = applyMove(g, seat, move).state;
            }
            return counts;
        }
        it("开了 diyTiles：城市规划师那一份多 1 本", () => {
            const official = setupBooks({});
            const mine = setupBooks({ diyBalance: true, diyTiles: true });
            expect(mine.length).toBe(1);
            expect(mine[0]).toBe((official[0] ?? 0) + 1);
            expect(setupBooks({ diyBalance: true })).toEqual(official);
        });
    });

    describe("城市规划师 DIY：组成城市时，工坊升行会，或者学校降行会并得 1 分", () => {
        const rewarded = (s: GameState) => factionCityRewards({ ...s, pending: [] }, plains, -1, "city-test");
        const decision = (s: GameState): GameState => ({ ...s, pending: [{ id: "g", seat: plains, kind: "upgradeWorkshop", schoolVp: 1 }] });
        const at = (hex: HexId): Move => ({ t: "decide", id: "g", choice: { kind: "upgradeWorkshop", hex } });
        /** C6 是学校：规划板上少一座学校 */
        const withSchool = (s: GameState): GameState => {
            const t = withStructure(s, "C6", plains, "school");
            const left = t.players[plains].buildingsLeft;
            return withPlayer(t, plains, { buildingsLeft: { ...left, workshop: left.workshop + 1, school: left.school - 1 } });
        };

        it("决策带 schoolVp；官方、老的 DIY 局不带", () => {
            expect(rewarded(as("urbaneers", diy)).state.pending).toEqual([{ id: "city-test-guild", seat: plains, kind: "upgradeWorkshop", schoolVp: 1 }]);
            expect(rewarded(as("urbaneers", base)).state.pending).toEqual([{ id: "city-test-guild", seat: plains, kind: "upgradeWorkshop" }]);
            expect(rewarded(as("urbaneers", oldDiy)).state.pending).toEqual([{ id: "city-test-guild", seat: plains, kind: "upgradeWorkshop" }]);
        });
        it("能选的建筑：工坊和学校都列出来", () => {
            const s = decision(withSchool(as("urbaneers", diy)));
            expect(upgradeWorkshopOptions(s, plains)).toEqual(["E1"]);
            expect(upgradeWorkshopOptions(s, plains, true)).toEqual(["C6", "E1"]);
            expect(getLegalMoves(s, plains)).toEqual([at("C6"), at("E1"), { t: "decide", id: "g", choice: { kind: "upgradeWorkshop", skip: true } }]);
        });
        it("学校降成行会：学校放回规划板、行会拿走，得 1 分，算建了一座行会", () => {
            const s = decision(withSchool(as("urbaneers", diy)));
            expect(validateMove(s, plains, at("C6"))).toBeNull();
            const { state, events } = applyMove(s, plains, at("C6"));
            const before = s.players[plains];
            const p = state.players[plains];
            expect(state.hexes.C6.structure).toMatchObject({ owner: plains, type: "guild" });
            expect(p.buildingsLeft.school).toBe(before.buildingsLeft.school + 1);
            expect(p.buildingsLeft.guild).toBe(before.buildingsLeft.guild - 1);
            expect(p.buildingsLeft.workshop).toBe(before.buildingsLeft.workshop);
            expect(p.vp).toBe(before.vp + 1);
            expect(events).toEqual([
                { type: "downgraded", seat: plains, hex: "C6", from: "school", to: "guild" },
                { type: "resources", seat: plains, delta: { vp: 1 }, reason: "faction" },
            ]);
            expect(state.turn!.builtHexes).toContain("C6");
            expect(state.pending).toEqual([]);
        });
        it("工坊升行会照旧，不得分", () => {
            const s = decision(withSchool(as("urbaneers", diy)));
            const { state, events } = applyMove(s, plains, at("E1"));
            expect(state.players[plains].vp).toBe(s.players[plains].vp);
            expect(events).toEqual([{ type: "upgraded", seat: plains, hex: "E1", from: "workshop", to: "guild" }]);
        });
        it("不带 schoolVp（官方）时学校不行；别人的学校、规划板上没有行会都不行", () => {
            const official = { ...withSchool(as("urbaneers", base)), pending: [{ id: "g", seat: plains, kind: "upgradeWorkshop" as const }] };
            expect(validateMove(official, plains, at("C6"))).toBe("cannot-upgrade");
            const s = decision(withSchool(as("urbaneers", diy)));
            const theirs = withStructure(s, "C7", swamp, "school");
            expect(validateMove(theirs, plains, at("C7"))).toBe("no-own-building");
            const noGuild = withPlayer(s, plains, { buildingsLeft: { ...s.players[plains].buildingsLeft, guild: 0 } });
            expect(validateMove(noGuild, plains, at("C6"))).toBe("limit-reached");
        });
    });
});
