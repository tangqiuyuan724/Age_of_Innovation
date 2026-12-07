import { describe, it, expect } from "vitest";
import {
    PALACE_TILES, PALACE_TILE_IDS, activePalace, applyDecide, applyMove, applyPalaceTile, applyUpgrade,
    competencyOptions, decisionGroup, getLegalMoves, validateDecide, validateMove,
    type DecisionChoice, type GameState, type HexId, type PalaceTileId,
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

describe("15 号：三份奖励直接并列，顺序自己定，但不能混着做", () => {
    const s = applyPalaceTile(buildPalace(null), plains, 15).state;
    const [spades, bridge1, bridge2, books] = s.pending.map((d) => d.id);
    const ids = (state: GameState) => decisionGroup(state).map((d) => d.id);
    const answer = (state: GameState, id: string, choice: DecisionChoice) => applyMove(state, plains, { t: "decide", id, choice }).state;
    const check = (state: GameState, id: string, choice: DecisionChoice) => validateMove(state, plains, { t: "decide", id, choice });

    it("建好宫殿：2 把铲子、桥、桥、2 本书直接排上，不用先选顺序，哪一份都能先做", () => {
        expect(s.pending.map((d) => [d.kind, d.pack?.part])).toEqual([
            ["spades", "spades"], ["bridge", "bridges"], ["bridge", "bridges"], ["bookColor", "books"],
        ]);
        expect(s.pending[0]).toMatchObject({ spades: 2, canBuild: true });
        expect(s.pending[3]).toEqual({ id: books, seat: plains, kind: "bookColor", count: 2, pack: s.pending[3].pack });
        expect(s.players[plains].books).toEqual(buildPalace(null).players[plains].books); // 书要先选颜色
        expect(ids(s)).toEqual([spades, bridge1, bridge2, books]);
        const kinds = new Set(getLegalMoves(s, plains).map((m) => (m.t === "decide" ? m.choice.kind : m.t)));
        expect(kinds).toEqual(new Set(["spades", "bridge", "bookColor"]));
    });
    it("建桥开始了（放弃第 1 座也算）：第 2 座做完或放弃之前，铲子和书不能动", () => {
        const one = answer(s, bridge1, { kind: "bridge", skip: true });
        expect(one.pending.find((d) => d.id === bridge2)!.pack).toEqual({ set: s.pending[0].pack!.set, part: "bridges", started: true });
        expect(ids(one)).toEqual([bridge2]);
        expect(check(one, spades, { kind: "spades", skip: true })).toBe("invalid-choice");
        expect(check(one, books, { kind: "bookColor", books: { law: 1, banking: 1 } })).toBe("invalid-choice");
        expect(getLegalMoves(one, plains).every((m) => m.t === "decide" && m.id === bridge2)).toBe(true);
        const two = answer(one, bridge2, { kind: "bridge", skip: true });
        expect(ids(two)).toEqual([spades, books]);
    });
    it("先建第 2 座桥也一样：剩下的那座桥做完才放开", () => {
        const one = answer(s, bridge2, { kind: "bridge", skip: true });
        expect(ids(one)).toEqual([bridge1]);
    });
    it("2 把铲子、第一格只差 1 铲：多的 1 把、第一格建不建工坊都定了之前，桥和书不能动", () => {
        // D5 是沙漠，离平原 1 铲：改成平原，还多 1 把
        const one = answer(s, spades, { kind: "spades", hex: "D5", build: false });
        expect(one.pending[0]).toMatchObject({ id: `${spades}-rest`, spades: 1, firstHex: "D5", pack: { part: "spades", started: true } });
        expect(ids(one)).toEqual([`${spades}-rest`]);
        expect(check(one, bridge1, { kind: "bridge", skip: true })).toBe("invalid-choice");
        // 放弃多的那 1 把：接着问要不要在 D5 建工坊，还是"铲子"这一份，桥和书还不能动
        const two = answer(one, `${spades}-rest`, { kind: "spades", skip: true });
        expect(two.pending[0]).toMatchObject({ id: `${spades}-rest-build`, spades: 0, firstHex: "D5", pack: { part: "spades", started: true } });
        expect(ids(two)).toEqual([`${spades}-rest-build`]);
        expect(check(two, books, { kind: "bookColor", books: { law: 1, banking: 1 } })).toBe("invalid-choice");
        // 在 D5 建工坊（不建也一样）：这一份做完了
        const three = answer(two, `${spades}-rest-build`, { kind: "spades", hex: "D5", build: true });
        expect(three.hexes.D5.structure).toMatchObject({ type: "workshop", owner: plains });
        expect(ids(three)).toEqual([bridge1, bridge2, books]);
        expect(ids(answer(two, `${spades}-rest-build`, { kind: "spades", skip: true }))).toEqual([bridge1, bridge2, books]);
    });
    it("铲子这一份做到一半：排在一起的别的免费铲子（比如派系能力给的）也要等它整个做完", () => {
        const one = answer(s, spades, { kind: "spades", hex: "D5", build: false });
        const withOther: GameState = { ...one, pending: [...one.pending, { id: "other", seat: plains, kind: "spades", spades: 2, canBuild: true }] };
        expect(ids(withOther)).toEqual([`${spades}-rest`]);
        const asked = answer(withOther, `${spades}-rest`, { kind: "spades", skip: true });
        expect(ids(asked)).toEqual([`${spades}-rest-build`]);
        expect(check(asked, "other", { kind: "spades", skip: true })).toBe("invalid-choice");
        expect(ids(answer(asked, `${spades}-rest-build`, { kind: "spades", skip: true }))).toEqual([bridge1, bridge2, books, "other"]);
    });
    it("2 把铲子没把第一格改成家园地形：没用的那把作废，这一份就做完了", () => {
        // D6 是荒地，离平原 2 铲：只用 1 把，变成沙漠
        const one = answer(s, spades, { kind: "spades", hex: "D6", build: false, use: 1 });
        expect(ids(one)).toEqual([bridge1, bridge2, books]);
    });
    it("2 把铲子一次用完：这一份做完了，不锁别的", () => {
        const one = answer(s, spades, { kind: "spades", hex: "D6", build: false });
        expect(one.hexes.D6.terrain).toBe("plains");
        expect(ids(one)).toEqual([bridge1, bridge2, books]);
    });
    it("2 本书任选颜色：同一学科、不同学科都行；选完这一份就做完了", () => {
        expect(check(s, books, { kind: "bookColor", books: { law: 2 } })).toBeNull();
        expect(check(s, books, { kind: "bookColor", books: { law: 1, medicine: 1 } })).toBeNull();
        expect(check(s, books, { kind: "bookColor", books: { law: 2, medicine: 1 } })).toBe("invalid-choice"); // 一共只有 2 本
        const splits = getLegalMoves(s, plains).filter((m) => m.t === "decide" && m.id === books);
        expect(splits).toHaveLength(10); // 2 本同一学科 4 种，不同学科 6 种
        const same = answer(s, books, { kind: "bookColor", books: { law: 2 } });
        expect(same.players[plains].books.law).toBe(s.players[plains].books.law + 2);
        expect(ids(same)).toEqual([spades, bridge1, bridge2]);
        const one = answer(s, books, { kind: "bookColor", books: { law: 1, medicine: 1 } });
        expect(one.players[plains].books.law).toBe(s.players[plains].books.law + 1);
        expect(ids(one)).toEqual([spades, bridge1, bridge2]);
    });
    it("桥做到一半：排在一起的别的决策也要等第 2 座桥做完或放弃", () => {
        const one = answer(s, bridge1, { kind: "bridge", skip: true });
        const withOther: GameState = { ...one, pending: [...one.pending, { id: "other", seat: plains, kind: "scienceLevels", levels: 1 }] };
        expect(ids(withOther)).toEqual([bridge2]);
        expect(check(withOther, "other", { kind: "scienceLevels", skip: true })).toBe("invalid-choice");
        expect(ids(answer(withOther, bridge2, { kind: "bridge", skip: true }))).toEqual([spades, books, "other"]);
    });
});
