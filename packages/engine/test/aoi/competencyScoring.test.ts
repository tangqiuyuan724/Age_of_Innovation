import { describe, it, expect } from "vitest";
import {
    actionPoints, applyMove, applyPass, applySpecialAction, getLegalMoves, validateSpecialAction,
    type CompetencyId, type GameState,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer, withStructure } from "./fixtures.ts";

const base = readyGame();
const plains = seatOf(base, "plains");
const game = turnOf(base, plains);

/** 给平原玩家几块能力板块 */
const withCompetencies = (state: GameState, competencies: CompetencyId[]) => withPlayer(state, plains, { competencies });

describe("pass 时得分", () => {
    const tile = game.board.bonusTiles[0].id;
    const pass = (state: GameState) => applyPass(state, plains, tile);

    it("最低的学科：四门是 1、3、2、5 级，得 1 分", () => {
        const s = withPlayer(game, plains, {
            competencies: ["passLowestScience"],
            science: { banking: 1, law: 3, engineering: 2, medicine: 5 },
        });
        const { state, events } = pass(s);
        expect(state.players[plains].vp - s.players[plains].vp).toBe(1);
        expect(events).toContainEqual({ type: "resources", seat: plains, delta: { vp: 1 }, reason: "competencyPass" });
    });
    it("有一门是 0 级：得 0 分，没有事件", () => {
        const s = withPlayer(game, plains, {
            competencies: ["passLowestScience"],
            science: { banking: 0, law: 7, engineering: 7, medicine: 7 },
        });
        const { events } = pass(s);
        expect(events.some((e) => e.type === "resources" && e.reason === "competencyPass")).toBe(false);
    });
    it("城市板块：每个 2 分；两块能力板块的分加在一起", () => {
        const s = withPlayer(game, plains, {
            competencies: ["passCityVp", "passLowestScience"],
            cityTiles: ["tools", "coins"],
            science: { banking: 2, law: 2, engineering: 2, medicine: 2 },
        });
        expect(pass(s).state.players[plains].vp - s.players[plains].vp).toBe(4 + 2);
    });
});

describe("最低的学科：pass 时拿到的学科前进也算（先前进、再算分）", () => {
    // 回合奖励板块"学校"：pass 时每座学校任选学科前进 1 级。平原给 2 座学校
    const withSchools = (state: GameState) => {
        const p = state.players[plains];
        let s = withPlayer(state, plains, { bonusTile: "schoolsPass", buildingsLeft: { ...p.buildingsLeft, school: p.buildingsLeft.school - 2 } });
        s = withStructure(withStructure(s, "C6", plains, "school"), "E1", plains, "school");
        return s;
    };
    const tile = game.board.bonusTiles.find((t) => t.id !== "schoolsPass")!.id;
    const start = withSchools(withPlayer(game, plains, {
        competencies: ["passLowestScience"],
        science: { banking: 6, law: 7, engineering: 6, medicine: 9 },
    }));
    const pick = (state: GameState, discipline: "banking" | "law" | "engineering" | "medicine") => {
        const d = state.pending.find((x) => x.seat === plains && x.kind === "scienceLevels")!;
        return applyMove(state, plains, { t: "decide", id: d.id, choice: { kind: "scienceLevels", discipline } });
    };

    it("pass 时先按当时最低的 6 级给 6 分；两次前进把银行、工程都推到 7 级，最低变成 7 级，再补 1 分", () => {
        const passed = applyMove(start, plains, { t: "pass", bonusTile: tile }).state;
        expect(passed.players[plains].vp - start.players[plains].vp).toBe(6);
        const one = pick(passed, "banking"); // 最低还是工程 6 级
        expect(one.state.players[plains].vp).toBe(passed.players[plains].vp);
        const two = pick(one.state, "engineering"); // 最低变成 7 级
        expect(two.state.players[plains].vp - passed.players[plains].vp).toBe(1);
        expect(two.events).toContainEqual({ type: "resources", seat: plains, delta: { vp: 1 }, reason: "competencyPass" });
    });
    it("前进的不是最低的那门：不补分", () => {
        const passed = applyMove(start, plains, { t: "pass", bonusTile: tile }).state;
        const after = pick(pick(passed, "medicine").state, "law").state;
        expect(after.players[plains].vp).toBe(passed.players[plains].vp);
    });
    it("没有这块能力板块：不补分；不是 pass 时的学科前进：不补分", () => {
        const none = withPlayer(start, plains, { competencies: [] });
        const passed = applyMove(none, plains, { t: "pass", bonusTile: tile }).state;
        const after = pick(pick(passed, "banking").state, "engineering").state;
        expect(after.players[plains].vp).toBe(passed.players[plains].vp);
        const other: GameState = { ...start, pending: [{ id: "x-1", seat: plains, kind: "scienceLevels", levels: 1 }] };
        expect(applyMove(other, plains, { t: "decide", id: "x-1", choice: { kind: "scienceLevels", discipline: "banking" } }).state.players[plains].vp)
            .toBe(start.players[plains].vp);
    });
});

describe("拿着板块时的行动得分", () => {
    /** 只看能力板块给的分 */
    const competencyVp = (state: GameState, events: Parameters<typeof actionPoints>[1]) =>
        actionPoints(state, events).events
            .filter((e) => e.type === "resources" && e.reason === "competencyAction")
            .map((e) => (e.type === "resources" ? e.delta.vp : 0));

    it("在版图边缘建工坊得 3 分；不在边缘的不得分", () => {
        const s = withCompetencies(game, ["borderWorkshopVp"]);
        expect(competencyVp(s, [{ type: "built", seat: plains, hex: "A1", structure: "workshop" }])).toEqual([3]);
        expect(competencyVp(s, [{ type: "built", seat: plains, hex: "D5", structure: "workshop" }])).toEqual([]);
    });
    it("派学者得 2 分，退回学者也算", () => {
        const s = withCompetencies(game, ["scholarVp"]);
        expect(competencyVp(s, [{ type: "scholarSent", seat: plains, discipline: "law", space: 0 }])).toEqual([2]);
        expect(competencyVp(s, [{ type: "scholarSent", seat: plains, discipline: "law", space: "return" }])).toEqual([2]);
    });
    it("只在行动阶段算", () => {
        const s = { ...withCompetencies(game, ["scholarVp"]), phase: "scienceBonus" as const };
        expect(competencyVp(s, [{ type: "scholarSent", seat: plains, discipline: "law", space: 0 }])).toEqual([]);
    });
});

describe("特殊行动：获得 4 能量", () => {
    const source = "competency:actionPower4";
    const s = withPlayer(withCompetencies(game, ["actionPower4"]), plains, { power: [6, 0, 0] });

    it("有这块板块就能做：拿 4 能量，记下本轮用过了，主行动做完了", () => {
        expect(validateSpecialAction(s, plains, source)).toBeNull();
        const { state, events } = applySpecialAction(s, plains, source);
        expect(state.players[plains].power).toEqual([2, 4, 0]);
        expect(state.players[plains].specialsUsed).toEqual([source]);
        expect(state.turn!.mainActionDone).toBe(true);
        expect(state.pending).toEqual([]);
        expect(events).toEqual([{ type: "resources", seat: plains, delta: { power: 4 }, reason: "specialAction" }]);
    });
    it("本轮用过了：action-taken；没有这块板块、板块没有特殊行动：bad-move", () => {
        expect(validateSpecialAction(withPlayer(s, plains, { specialsUsed: [source] }), plains, source)).toBe("action-taken");
        expect(validateSpecialAction(game, plains, source)).toBe("bad-move");
        expect(validateSpecialAction(withCompetencies(game, ["scholarVp"]), plains, "competency:scholarVp")).toBe("bad-move");
    });
    it("getLegalMoves 里有这个特殊行动", () => {
        expect(getLegalMoves(s, plains)).toContainEqual({ t: "specialAction", source });
    });
});