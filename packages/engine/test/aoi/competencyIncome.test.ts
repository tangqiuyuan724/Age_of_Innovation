import { describe, it, expect } from "vitest";
import {
    COMPETENCIES, COMPETENCY_IDS, addBundles, advanceScience, applyMove, collectIncome, getLegalMoves, incomeOf, startRound,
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

describe("收入阶段前进到 9 级：当场补发这门学科 9 级的收入（规则书附录 VIII）", () => {
    // 回到第 1 轮开头：收入阶段，还没拿收入。平原有能力板块"1 工具 + 任选学科前进 1 级"，有 4 把城市钥匙
    const atIncome = (science: Partial<GameState["players"][number]["science"]>): GameState => {
        const s = withCompetencies(base, ["incomeToolLevel"]);
        const p = s.players[plains];
        return { ...withPlayer(s, plains, { keys: 4, science: { ...p.science, ...science } }), phase: "income", turn: null };
    };
    /** 拿收入，再在 discipline 上用掉"前进 1 级" */
    const advance = (start: GameState, discipline: "banking" | "law" | "engineering" | "medicine") => {
        const collected = startRound(start).state;
        expect(collected.pending[0]).toMatchObject({ seat: plains, kind: "scienceLevels" });
        const after = applyMove(collected, plains, { t: "decide", id: collected.pending[0].id, choice: { kind: "scienceLevels", discipline } });
        return { collected, after };
    };

    it("银行 8 → 9 级：补 3 金币，日志里记一笔", () => {
        const { collected, after } = advance(atIncome({ banking: 8 }), "banking");
        expect(after.state.players[plains].science.banking).toBe(9);
        expect(after.state.players[plains].coins).toBe(collected.players[plains].coins + 3);
        expect(after.events).toContainEqual({ type: "resources", seat: plains, delta: { coins: 3 }, reason: "scienceIncome" });
    });
    it("工程 8 → 9 级补 1 工具；医学 8 → 9 级补 3 分", () => {
        const eng = advance(atIncome({ engineering: 8 }), "engineering");
        expect(eng.after.state.players[plains].tools).toBe(eng.collected.players[plains].tools + 1);
        const med = advance(atIncome({ medicine: 8 }), "medicine");
        expect(med.after.state.players[plains].vp).toBe(med.collected.players[plains].vp + 3);
    });
    it("和先前进、再拿收入一样多：8 级时用掉前进，等于开局就在 9 级", () => {
        const late = advance(atIncome({ banking: 8 }), "banking").after.state.players[plains];
        const early = advance(atIncome({ banking: 9, law: 0 }), "law").after.state.players[plains];
        expect(late.coins).toBe(early.coins);
    });
    it("本来就在 9 级以上（发收入时已经拿过）：9 → 10 级不再拿", () => {
        const { collected, after } = advance(atIncome({ banking: 9 }), "banking");
        expect(after.state.players[plains].science.banking).toBe(10);
        expect(after.state.players[plains].coins).toBe(collected.players[plains].coins);
    });
    it("没到 9 级（7 → 8）不拿", () => {
        const { collected, after } = advance(atIncome({ banking: 7 }), "banking");
        expect(after.state.players[plains].coins).toBe(collected.players[plains].coins);
    });
    it("行动阶段前进到 9 级不补：等下一轮收入", () => {
        const s = withPlayer(game, plains, { keys: 4, science: { ...game.players[plains].science, banking: 8 } });
        const { state, events } = advanceScience(s, plains, "banking", 1);
        expect(state.players[plains].science.banking).toBe(9);
        expect(state.players[plains].coins).toBe(s.players[plains].coins);
        expect(events.some((e) => e.type === "resources" && e.reason === "scienceIncome")).toBe(false);
    });
});
