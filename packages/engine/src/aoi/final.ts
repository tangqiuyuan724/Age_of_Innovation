// 终局计分：第 6 轮所有人 pass 以后算，算完游戏结束。
//  - 区域：自己的建筑里，互相"够得着"的（相邻、过桥、航行范围内隔河；宫殿板块 9 飞得到的也算）连成一片，最大那片有几座。
//    按座数排名，第 1、2、3 名 18、12、6 分，并列的平分（向下取整）
//  - 学科：每门学科按等级排名，8、4、2 分，并列的平分；0 级不参加
//  - 资源：金币、工具、书、学者、碗 III 里的能量各算 1 金币，每 5 金币 1 分
// 双人局：中立派系也一起排名（区域按区域计分板块上的数字，学科按它的学科标记），但它自己不得分（twoPlayer.ts）
import { AREA_SCORE_POINTS, COINS_PER_VP, DISCIPLINES, SCIENCE_SCORE_POINTS } from "./constants.js";
import { flightVp } from "./flight.js";
import { factionOf } from "./faction.js";
import { flightFrom, groupHexes, reachFrom, tunnelFrom } from "./map.js";
import { geometryOf, structuresOf } from "./reach.js";
import { rankPoints } from "./scoring.js";
import type { Applied } from "./turn.js";
import type { FinalScore, GameEvent, GameState, HexId, PlayerState, Seat } from "./types.js";

/**
 * 最大一片建筑有几座。两座建筑"够得着"：一座在另一座的可达范围里（航行等级按玩家现在的航行轨算），
 * 或者有飞行能力（宫殿板块 9）、飞得到（不用付学者），或者是鼹鼠、挖隧道挖得到（隔一格）。一座建筑都没有时是 0
 */
export function largestArea(state: GameState, seat: Seat): number {
    const geo = geometryOf(state);
    const own = structuresOf(state, seat);
    const bridges = state.bridges.filter((b) => b.owner === seat);
    const sailing = state.players[seat].sailing;
    const fly = flightVp(state.players[seat]) !== null;
    const tunnel = factionOf(state, seat).tunnel !== undefined;
    // 每座建筑够得着的格子：可达范围；有飞行能力的，再加上飞得到的；鼹鼠再加上隔一格的
    const reach = new Map(own.map((h) => {
        const near = reachFrom(geo, h, sailing, bridges);
        return [h, new Set([...near, ...(fly ? flightFrom(geo, h) : []), ...(tunnel ? tunnelFrom(geo, h) : [])])];
    }));
    const linked = (a: HexId, b: HexId) => reach.get(a)!.has(b);
    return Math.max(0, ...groupHexes(own, linked).map((group) => group.length));
}

/** 剩下的资源值多少金币 */
export function resourceValue(p: PlayerState): number {
    const books = DISCIPLINES.reduce((sum, d) => sum + p.books[d], 0);
    return p.coins + p.tools + books + p.scholars + p.power[2];
}

/** 算出每个人的终局分：breakdown 里 game 是游戏中拿到的分，另外三项是终局加的分 */
export function finalScores(state: GameState): FinalScore[] {
    // 双人局把中立派系排在最后面一起比；排完它那一份不要（下面只按玩家的下标取）
    const neutral = state.board.neutral;
    const withNeutral = (values: number[], value: number) => (neutral === null ? values : [...values, value]);
    const area = rankPoints(
        withNeutral(state.players.map((p) => largestArea(state, p.seat)), neutral?.area ?? 0),
        AREA_SCORE_POINTS,
    );
    const science = state.players.map(() => 0);
    for (const d of DISCIPLINES) {
        const points = rankPoints(withNeutral(state.players.map((p) => p.science[d]), neutral?.science[d] ?? 0), SCIENCE_SCORE_POINTS);
        state.players.forEach((_, i) => (science[i] += points[i]));
    }
    return state.players.map((p, i) => {
        const breakdown = {
            game: p.vp,
            area: area[i],
            science: science[i],
            resources: Math.floor(resourceValue(p) / COINS_PER_VP),
        };
        return { seat: p.seat, total: breakdown.game + breakdown.area + breakdown.science + breakdown.resources, breakdown };
    });
}

/** 终局计分的三项，以及它们在 resources 事件里的 reason */
const FINAL_PARTS = [
    { key: "area", reason: "finalArea" },
    { key: "science", reason: "finalScience" },
    { key: "resources", reason: "finalResources" },
] as const;

/** 游戏结束：加上终局分，阶段变成 ended，记下每个人的终局分 */
export function endGame(state: GameState): Applied {
    const scores = finalScores(state);
    const events: GameEvent[] = [];
    for (const s of scores) {
        for (const part of FINAL_PARTS) {
            const vp = s.breakdown[part.key];
            if (vp > 0) events.push({ type: "resources", seat: s.seat, delta: { vp }, reason: part.reason });
        }
    }
    events.push({ type: "phase", round: state.round, phase: "ended" }, { type: "gameEnded", scores });
    return {
        state: {
            ...state,
            phase: "ended",
            players: state.players.map((p) => ({ ...p, vp: scores[p.seat].total })),
            finalScores: scores,
        },
        events,
    };
}