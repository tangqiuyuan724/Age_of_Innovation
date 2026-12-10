// 建出某种建筑时，另外拿一块能力板块（M7-4 清单 v2 第 4 项；混沌法师）。学校、宫殿、大学各选：不拿 / 拿一块 / 拿一块但不拿那一格的学科和书。
// "建出"（你 12-10 定的）：行动阶段里在自己的家园地形上放下这种建筑——建造、升级、研发创新板块放下的中立建筑都算；开局摆放也算。
// 行动阶段以外（收入、轮末）放下的不算。另拿的那一块和平常拿的一样：能力板块拿完了就不给，会触发"拿能力板块时，另外得到"。
// 开局摆放时建出来的先记在玩家数据里，开局摆放结束时（setupDone）再给，和引擎开局放大学给能力板块的时候一样
import type { GameEvent, GameState, Json, PlayerState, Seat } from "@aoi/engine/aoi";
import { BUILD_COMPETENCY_TYPES, type CompetencyTake, type Params } from "../../catalog/index.js";
import { describeCompetency, giveCompetency, isSetupPlacement } from "../effects.js";
import type { Brick } from "../part.js";

/** 记在玩家的 ext 里：开局摆放时建出来、还没给的那几块 */
const LATER = "competencyLater";
const laterOf = (p: PlayerState): CompetencyTake[] => (Array.isArray(p.ext?.[LATER]) ? (p.ext![LATER] as CompetencyTake[]) : []);
const withLater = (state: GameState, seat: Seat, later: CompetencyTake[]): GameState => ({
    ...state,
    players: state.players.map((q) => (q.seat === seat ? { ...q, ext: { ...q.ext, [LATER]: later as Json } } : q)),
});

export const buildCompetency: Brick = (p: Params) => {
    const take = Object.fromEntries(BUILD_COMPETENCY_TYPES.map(([type]) => [type, p[type] as CompetencyTake])) as Record<string, CompetencyTake>;
    const lines = BUILD_COMPETENCY_TYPES.filter(([type]) => take[type] !== "none")
        .map(([type, name]) => `建出${name}时（行动阶段在自己的家园地形上放下的都算，包括研发创新板块放的中立${name}；开局摆放也算），另外${describeCompetency(take[type] as Exclude<CompetencyTake, "none">)}`);
    return {
        lines,
        afterMove: (state, seat, { move, events }) => {
            if (!isSetupPlacement(move) && state.phase !== "actions") return { state, events: [] };
            const home = state.players[seat].homeTerrain;
            let next: GameState = state;
            const out: GameEvent[] = [];
            for (const [i, e] of events.entries()) {
                if ((e.type !== "built" && e.type !== "upgraded") || e.seat !== seat) continue;
                const type = e.type === "built" ? e.structure : e.to;
                const t = take[type];
                if (t === undefined || t === "none" || next.hexes[e.hex]?.terrain !== home) continue;
                if (state.phase === "setup") {
                    next = withLater(next, seat, [...laterOf(next.players[seat]), t]);
                    continue;
                }
                const r = giveCompetency(next, seat, t, `brick-${state.version}-buildCompetency-${i}`);
                next = r.state;
                out.push(...r.events);
            }
            return { state: next, events: out };
        },
        setupDone: (state, seat) => {
            const later = laterOf(state.players[seat]);
            if (later.length === 0) return state;
            return later.reduce((s, t, i) => giveCompetency(s, seat, t, `brick-setup-buildCompetency-${i}`).state, withLater(state, seat, []));
        },
    };
};
