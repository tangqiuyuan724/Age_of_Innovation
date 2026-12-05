// 未来人（过去与未来扩展）。数据在 content/factions.ts。
//  - 开局：选完派系以后，3 块收入板块分给第 2、4、6 轮，两块利润板块各选一面（决策 futuristSetup，在 setup.ts）
//  - 开局：所有人放完初始工坊以后、别的开局能力之前，拿 1 个时间旅行板块并放下（setup.ts 的 finishSetup）
//  - 第 2、4、6 轮收入：多拿旁边那块收入板块（futuristIncome，income.ts 里用）
//  - 第一次到达或越过 30、40 分：拿利润板块上的东西（futuristProfits，applyMove 收尾时检查）
import { chronoDecision } from "./chrono.js";
import {
    FUTURIST_INCOME, FUTURIST_INCOME_IDS, FUTURIST_INCOME_ROUNDS, FUTURIST_PROFIT30, FUTURIST_PROFIT40, FUTURIST_PROFIT_GAIN, FUTURIST_PROFIT_LEVELS,
} from "./content/factions.js";
import { gainResources } from "./resources.js";
import type { Applied } from "./turn.js";
import type {
    Decision, FuturistIncomeId, FuturistProfit30, FuturistProfit40, FuturistState, GameEvent, GameState, PlayerState, ResourceBundle,
} from "./types.js";

/** 摆法对不对：3 种收入板块各一块，利润板块选的面是有的 */
export function isFuturistSetup(income: readonly FuturistIncomeId[], profit30: FuturistProfit30, profit40: FuturistProfit40): boolean {
    if (!Array.isArray(income) || income.length !== FUTURIST_INCOME_IDS.length) return false;
    if (!FUTURIST_INCOME_IDS.every((id) => income.includes(id))) return false;
    return FUTURIST_PROFIT30.includes(profit30) && FUTURIST_PROFIT40.includes(profit40);
}

/** 所有的摆法：3 块收入板块 6 种排法 × 30 分 2 面 × 40 分 2 面 = 24 种 */
export function futuristSetups(): { income: FuturistIncomeId[]; profit30: FuturistProfit30; profit40: FuturistProfit40 }[] {
    const [a, b, c] = FUTURIST_INCOME_IDS;
    const orders = [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]];
    return orders.flatMap((income) => FUTURIST_PROFIT30.flatMap((profit30) => FUTURIST_PROFIT40.map((profit40) => ({ income, profit30, profit40 }))));
}

/** 第 round 轮旁边还放着的收入板块；没有（不是未来人、这一轮没有、已经拿过了）返回 null */
export function futuristIncomeTile(p: PlayerState, round: number): FuturistIncomeId | null {
    const i = FUTURIST_INCOME_ROUNDS.indexOf(round);
    return i < 0 ? null : p.futurist?.income[i] ?? null;
}

/** 第 round 轮收入时未来人多拿的东西；没有时是空的 */
export function futuristIncome(p: PlayerState, round: number): ResourceBundle {
    const tile = futuristIncomeTile(p, round);
    return tile === null ? {} : FUTURIST_INCOME[tile];
}

/** 第 round 轮的收入板块拿过了：弃掉 */
export function discardFuturistIncome(p: PlayerState, round: number): PlayerState {
    const i = FUTURIST_INCOME_ROUNDS.indexOf(round);
    if (i < 0 || p.futurist === undefined || p.futurist.income[i] === null) return p;
    return { ...p, futurist: { ...p.futurist, income: p.futurist.income.map((t, k) => (k === i ? null : t)) } };
}

/**
 * 利润板块：未来人的分数第一次到达或越过 30 / 40 分时，拿那块板块朝上那一面的东西，板块弃掉。
 * 资源马上加；时间旅行板块、学科前进排成决策，插在队列最前面。
 * 每一步做完以后在 applyMove 里检查（分数在很多地方会变，不跟着某种事件走）。游戏结束以后不再检查
 */
export function futuristProfits(state: GameState): Applied {
    if (state.phase === "ended") return { state, events: [] };
    let next = state;
    const events: GameEvent[] = [];
    for (const p of state.players) {
        const f = p.futurist;
        if (f === undefined) continue;
        let player = p;
        const decisions: Decision[] = [];
        const id = `futurist-${state.version}`;
        const gain = (bundle: ResourceBundle) => {
            player = gainResources(player, bundle).player;
            events.push({ type: "resources", seat: p.seat, delta: bundle, reason: "futuristProfit" });
        };
        if (f.profit30 !== null && p.vp >= 30) {
            events.push({ type: "futuristProfit", seat: p.seat, vp: 30, side: f.profit30 });
            if (f.profit30 === "coins") gain(FUTURIST_PROFIT_GAIN.coins);
            else decisions.push(chronoDecision(`${id}-30-chrono`, p.seat));
        }
        if (f.profit40 !== null && p.vp >= 40) {
            events.push({ type: "futuristProfit", seat: p.seat, vp: 40, side: f.profit40 });
            if (f.profit40 === "tools") gain(FUTURIST_PROFIT_GAIN.tools);
            else for (let i = 0; i < FUTURIST_PROFIT_LEVELS; i++) decisions.push({ id: `${id}-40-level-${i}`, seat: p.seat, kind: "scienceLevels", levels: 1 });
        }
        const futurist: FuturistState = {
            ...f,
            profit30: p.vp >= 30 ? null : f.profit30,
            profit40: p.vp >= 40 ? null : f.profit40,
        };
        if (futurist.profit30 === f.profit30 && futurist.profit40 === f.profit40) continue;
        player = { ...player, futurist };
        next = {
            ...next,
            players: next.players.map((q) => (q.seat === p.seat ? player : q)),
            pending: [...decisions, ...next.pending],
        };
    }
    return { state: next, events };
}
