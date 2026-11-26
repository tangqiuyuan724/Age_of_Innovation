import { describe, it, expect } from "vitest";
import {
    COMPETENCIES, COMPETENCY_IDS, addBundles, applyMove, collectIncome, getLegalMoves, incomeOf, startRound,
    type CompetencyId, type GameState,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer } from "./fixtures.ts";

const base = readyGame();
const plains = seatOf(base, "plains");
const game = turnOf(base, plains);

/** 给平原玩家几块能力板块 */
const withCompetencies = (state: GameState, competencies: CompetencyId[]) => withPlayer(state, plains, { competencies });

describe("数据", () => {
    it("12 种都有效果，编号和键一样", () => {
        for (const id of COMPETENCY_IDS) {
            const { id: own, ...effects } = COMPETENCIES[id];
            expect(own).toBe(id);
            expect(Object.keys(effects).length).toBeGreaterThan(0);
        }
    });
});

describe("收入", () => {
    it("书和能量、分数和金币、塔楼的能量和金币、工具：都算进收入", () => {
        const s = withCompetencies(game, ["incomeBookPower", "incomeVpCoins", "tower", "incomeToolLevel"]);
        expect(incomeOf(s.players[plains])).toEqual(
            addBundles(incomeOf(game.players[plains]), { books: { gray: 1 }, power: 3, vp: 3, coins: 4, tools: 1 }),
        );
    });
    it("没有收入的板块不改变收入", () => {
        const s = withCompetencies(game, ["bonusToolVpCoins", "passCityVp", "annexes", "actionPower4"]);
        expect(incomeOf(s.players[plains])).toEqual(incomeOf(game.players[plains]));
    });
    it("任选学科前进 1 级：拿收入时排一个前进 1 级的决策", () => {
        const s = withCompetencies(game, ["incomeToolLevel"]);
        const { pending } = collectIncome(s);
        expect(pending).toContainEqual({
            id: `income-${s.round}-${plains}-incomeToolLevel-0`, seat: plains, kind: "scienceLevels", levels: 1,
        });
    });
});

describe("收入阶段的选择做完，才开始行动阶段", () => {
    // 回到第 1 轮开头：收入阶段，还没拿收入。第 1 轮的回合计分板块换成"学科每前进 1 级 1 分"
    const atIncome: GameState = {
        ...withCompetencies(base, ["incomeToolLevel"]),
        phase: "income",
        turn: null,
        board: { ...base.board, roundScores: ["levelMedicine", ...base.board.roundScores.slice(1)] },
    };

    it("拿完收入，停在收入阶段等平原选学科；turn 已经填好", () => {
        const { state, events } = startRound(atIncome);
        expect(state.phase).toBe("income");
        expect(state.turn).toEqual({ seat: state.turnOrder[0], mainActionDone: false, builtHexes: [] });
        expect(state.pending.map((d) => d.kind)).toContain("scienceLevels");
        expect(events.some((e) => e.type === "phase" && e.phase === "actions")).toBe(false);
    });
    it("选完以后进入行动阶段；收入阶段的学科前进不得回合计分板块的分", () => {
        let state = startRound(atIncome).state;
        while (state.pending.length > 0) {
            const d = state.pending[0];
            state = applyMove(state, d.seat, getLegalMoves(state, d.seat)[0]).state;
        }
        expect(state.phase).toBe("actions");
        expect(state.players[plains].vp).toBe(atIncome.players[plains].vp);
    });
    it("收入里没有要选的：和以前一样直接进入行动阶段", () => {
        const { state, events } = startRound({ ...base, phase: "income", turn: null });
        expect(state.phase).toBe("actions");
        expect(events.at(-1)).toEqual({ type: "turn", seat: state.turnOrder[0] });
    });
});