// 学科：在 4 门学科上前进。规则印在学科展示板上：
//  - 升到 3、5、7、12 级时获得能量
//  - 升到 8 级以上要有城市钥匙，而且每门学科各要一把
//  - 12 级每门学科只能有一个人
//  - 9 级及以上每轮收入阶段有额外收入（income.ts）；收入阶段里才前进到 9 级的，当场补上这一笔
// 超过上限的等级作废。
import { DISCIPLINES, SCIENCE_INCOME, SCIENCE_INCOME_LEVEL, SCIENCE_KEY_THRESHOLD, SCIENCE_MAX, SCIENCE_POWER } from "./constants.js";
import { COMPETENCIES } from "./content/competencies.js";
import { palaceTileDef } from "./content/palaceTiles.js";
import { gainPower } from "./power.js";
import { gainResources } from "./resources.js";
import type { Applied } from "./turn.js";
import type { Discipline, GameEvent, GameState, PlayerState, RuleError, Seat } from "./types.js";

/** 这位玩家在这门学科上最多能升到几级 */
export function scienceCap(state: GameState, seat: Seat, discipline: Discipline): number {
    const p = state.players[seat];
    if (p.science[discipline] <= SCIENCE_KEY_THRESHOLD) {
        // 已经越过 7 级的其他学科，各用掉一把钥匙
        const keysUsed = DISCIPLINES.filter((d) => d !== discipline && p.science[d] > SCIENCE_KEY_THRESHOLD).length;
        if (keysUsed >= p.keys) return SCIENCE_KEY_THRESHOLD;
    }
    const owner = state.board.level12[discipline];
    if (owner !== null && owner !== seat) return SCIENCE_MAX - 1;
    return SCIENCE_MAX;
}

/**
 * 在一门学科上前进 levels 级，超过上限的部分作废。
 * 经过 3、5、7、12 级时拿能量；升到 12 级时占住这门学科的 12 级。
 * 收入阶段、这一轮的收入已经发过了（turn 已经填好）以后才前进到 9 级的：当场拿这门学科 9 级的收入。
 * 规则书附录 VIII（能力板块"1 工具 + 任选学科前进 1 级"）：前进到 9 级的话，紧接着拿对应的收入。
 */
export function advanceScience(state: GameState, seat: Seat, discipline: Discipline, levels: number): Applied {
    const p = state.players[seat];
    const from = p.science[discipline];
    const to = Math.min(from + levels, scienceCap(state, seat, discipline));
    if (to <= from) return { state, events: [] };

    let gained = 0; // 经过的能量格加起来
    for (let level = from + 1; level <= to; level++) gained += SCIENCE_POWER[level] ?? 0;
    // 宫殿板块 18（过去与未来扩展）：宫殿建好以后，每前进 1 级得分
    const palace = p.palaceTile !== null && p.buildingsLeft.palace === 0 ? palaceTileDef(p.palaceTile, state.options) : undefined;
    const vp = (palace?.levelVp ?? 0) * (to - from);
    let player: PlayerState = {
        ...p,
        science: { ...p.science, [discipline]: to },
        power: gainPower(p.power, gained).bowls,
        vp: p.vp + vp,
    };
    // 这一轮发收入时还不到 9 级，没拿到这门学科的收入；现在到了，补上
    const lateIncome = state.phase === "income" && state.turn !== null && from < SCIENCE_INCOME_LEVEL && to >= SCIENCE_INCOME_LEVEL;
    if (lateIncome) player = gainResources(player, SCIENCE_INCOME[discipline]).player;
    const level12 = to === SCIENCE_MAX ? { ...state.board.level12, [discipline]: seat } : state.board.level12;

    const events: GameEvent[] = [{ type: "science", seat, discipline, from, to }];
    if (gained > 0) events.push({ type: "resources", seat, delta: { power: gained }, reason: "science" });
    if (vp > 0) events.push({ type: "resources", seat, delta: { vp }, reason: "palaceLevels" });
    if (lateIncome) events.push({ type: "resources", seat, delta: SCIENCE_INCOME[discipline], reason: "scienceIncome" });
    return {
        state: {
            ...state,
            players: state.players.map((q) => (q.seat === seat ? player : q)),
            board: { ...state.board, level12 },
        },
        events,
    };
}

// ---------- 决策：选一门学科前进 ----------

export function validateScienceLevels(state: GameState, seat: Seat, discipline: Discipline): RuleError | null {
    const d = state.pending[0];
    if (d === undefined || d.kind !== "scienceLevels") return "wrong-phase";
    if (d.seat !== seat) return "not-your-decision";
    if (!DISCIPLINES.includes(discipline)) return "invalid-choice";
    return null;
}

/** 最低的那门学科是几级 */
function lowestScience(p: PlayerState): number {
    return Math.min(...DISCIPLINES.map((d) => p.science[d]));
}

/**
 * 在选的学科上前进，决策移出队列。调用前先用 validateScienceLevels 检查。
 * pass 时拿到的学科前进（决策编号 pass-…，回合奖励板块"学校"等）：pass 的几样奖励先拿哪样自己定，
 * 所以能力板块"最低的学科有几级得几分"要按这些前进做完以后的等级算。pass 那一刻先按当时的最低等级给了分，
 * 这里最低等级每抬高 1 级，再补 1 分
 */
export function applyScienceLevels(state: GameState, seat: Seat, discipline: Discipline): Applied {
    const d = state.pending[0];
    if (d.kind !== "scienceLevels") throw new Error("队列第一个不是选学科");
    const advanced = advanceScience({ ...state, pending: state.pending.slice(1) }, seat, discipline, d.levels);
    if (!d.id.startsWith("pass-")) return advanced;
    const before = state.players[seat];
    const after = advanced.state.players[seat];
    const tiles = after.competencies.filter((c) => COMPETENCIES[c].pass === "lowestScience").length;
    const vp = tiles * (lowestScience(after) - lowestScience(before));
    if (vp <= 0) return advanced;
    return {
        state: { ...advanced.state, players: advanced.state.players.map((q) => (q.seat === seat ? { ...after, vp: after.vp + vp } : q)) },
        events: [...advanced.events, { type: "resources", seat, delta: { vp }, reason: "competencyPass" }],
    };
}