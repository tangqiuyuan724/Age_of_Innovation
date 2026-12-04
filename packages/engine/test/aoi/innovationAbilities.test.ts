// 创新板块拿到以后一直有的效果：收入、pass 时得分、特殊行动
import { describe, it, expect } from "vitest";
import {
    applyPass, applySpecialAction, getLegalMoves, incomeOf, innovationPassVp, validateSpecialAction,
    type GameState, type InnovationId,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withDiy, withPlayer, withStructure } from "./fixtures.ts";

const base = readyGame();
const plains = seatOf(base, "plains");
const game = turnOf(base, plains);

/** 给平原玩家几块创新板块 */
const withInnovations = (state: GameState, innovations: InnovationId[]) => withPlayer(state, plains, { innovations });

describe("收入", () => {
    const without = incomeOf(game.players[plains]);
    const income = (innovations: InnovationId[], diyBalance = false) =>
        incomeOf(withInnovations(game, innovations).players[plains], { diyBalance });

    it("DIY：工坊 3 工具、公会 6 金币、大学 1 分 1 学者、宫殿 6 能量", () => {
        const all = income(["workshop", "guild", "university"], true);
        expect((all.tools ?? 0) - (without.tools ?? 0)).toBe(3);
        expect((all.coins ?? 0) - (without.coins ?? 0)).toBe(6);
        expect((all.vp ?? 0) - (without.vp ?? 0)).toBe(1);
        expect((all.scholars ?? 0) - (without.scholars ?? 0)).toBe(1);
        expect((income(["palace"], true).power ?? 0) - (without.power ?? 0)).toBe(6);
    });
    it("基础版：工坊 3 工具、公会 5 金币、大学 2 分、宫殿 4 能量", () => {
        const all = income(["workshop", "guild", "university"]);
        expect((all.tools ?? 0) - (without.tools ?? 0)).toBe(3);
        expect((all.coins ?? 0) - (without.coins ?? 0)).toBe(5);
        expect((all.vp ?? 0) - (without.vp ?? 0)).toBe(2);
        expect(all.scholars ?? 0).toBe(without.scholars ?? 0);
        expect((income(["palace"]).power ?? 0) - (without.power ?? 0)).toBe(4);
    });
    it("没有收入的板块不改收入", () => {
        expect(income(["census", "professors", "tradingRoutes"])).toEqual(without);
    });
});

describe("pass 时得分", () => {
    const tile = game.board.bonusTiles[0].id;

    it("商贸之路（DIY）：中立行会也算；2 座 5 分", () => {
        const s = withStructure(withInnovations(withDiy(game), ["tradingRoutes"]), "C6", plains, "guild");
        const neutral: GameState = {
            ...s,
            hexes: { ...s.hexes, A1: { ...s.hexes.A1, structure: { owner: plains, type: "guild", neutral: true, annex: false, city: null } } },
        };
        expect(innovationPassVp(neutral, plains)).toBe(5);
        const { state, events } = applyPass(neutral, plains, tile);
        expect(state.players[plains].vp - neutral.players[plains].vp).toBe(5);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { vp: 5 }, reason: "innovationPass" });
    });
    it("商贸之路（DIY）：行会 1 / 2 / 3 / 4 / 5 座得 3 / 5 / 7 / 10 / 10 分", () => {
        const hexes = ["C6", "E1", "A1", "A5", "A12"] as const;
        const guilds = (n: number) => hexes.slice(0, n).reduce((s, hex) => withStructure(s, hex, plains, "guild"), withInnovations(withDiy(game), ["tradingRoutes"]));
        expect([1, 2, 3, 4, 5].map((n) => innovationPassVp(guilds(n), plains))).toEqual([3, 5, 7, 10, 10]);
    });
    it("基础版商贸之路：每座行会 2 分", () => {
        const hexes = ["C6", "E1", "A1", "A5"] as const;
        const guilds = (n: number) => hexes.slice(0, n).reduce((s, hex) => withStructure(s, hex, plains, "guild"), withInnovations(game, ["tradingRoutes"]));
        expect([1, 2, 3, 4].map((n) => innovationPassVp(guilds(n), plains))).toEqual([2, 4, 6, 8]);
    });
    it("一座行会都没有：0 分，没有事件", () => {
        const s = withInnovations(game, ["tradingRoutes"]);
        expect(applyPass(s, plains, tile).events.some((e) => e.type === "resources" && e.reason === "innovationPass")).toBe(false);
    });
    it("没有商贸之路：0 分", () => {
        expect(innovationPassVp(withStructure(game, "C6", plains, "guild"), plains)).toBe(0);
    });
});

describe("特殊行动", () => {
    const s = withInnovations(game, ["professors", "deusExMachina"]);

    it("教授：1 学者、3 分；记下本轮用过了，算主行动", () => {
        expect(validateSpecialAction(s, plains, "innovation:professors")).toBeNull();
        const { state, events } = applySpecialAction(s, plains, "innovation:professors");
        const p = state.players[plains];
        expect(p.scholars).toBe(s.players[plains].scholars + 1);
        expect(p.vp).toBe(s.players[plains].vp + 3);
        expect(p.specialsUsed).toEqual(["innovation:professors"]);
        expect(state.turn!.mainActionDone).toBe(true);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { scholars: 1, vp: 3 }, reason: "specialAction" });
    });
    it("机械神：一次带 1 把免费铲子的改造并建造", () => {
        const { state } = applySpecialAction(s, plains, "innovation:deusExMachina");
        expect(state.pending[0]).toMatchObject({ seat: plains, kind: "spades", spades: 1, canBuild: true });
    });
    it("本轮用过了：action-taken；没有这块板块、板块没有特殊行动：bad-move", () => {
        const used = withPlayer(s, plains, { specialsUsed: ["innovation:professors"] });
        expect(validateSpecialAction(used, plains, "innovation:professors")).toBe("action-taken");
        expect(validateSpecialAction(game, plains, "innovation:professors")).toBe("bad-move");
        expect(validateSpecialAction(withInnovations(game, ["census"]), plains, "innovation:census")).toBe("bad-move");
    });
    it("不能填 hex：bad-move", () => {
        expect(validateSpecialAction(s, plains, "innovation:professors", "C6")).toBe("bad-move");
    });
    it("getLegalMoves 里有这两个特殊行动", () => {
        const sources = getLegalMoves(s, plains).filter((m) => m.t === "specialAction").map((m) => m.source);
        expect(sources).toContain("innovation:professors");
        expect(sources).toContain("innovation:deusExMachina");
    });
});