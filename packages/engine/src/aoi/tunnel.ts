// 鼹鼠挖隧道：改造并建造时，付 1 工具，越过一格（陆地、河流都行），改造（并建造）隔一格的那一格。
//  - 落点不能和自己的建筑相邻（相邻的格子用不着挖）
//  - 落点和自己的某座建筑隔一格（tunnelFrom）；航行够得着也可以挖，为了得分
//  - 每挖一次得分：官方 4 分，派系强化包 2 + 人数 分；DIY 4 分，再任选学科前进 1 级
//  - 主行动"改造并建造"、行动阶段拿到的免费铲子都能挖；开局、轮末科学奖励的铲子不能
//  - 终局区域计分时，隔一格的鼹鼠建筑也算连在一起（final.ts）
// 写法和宫殿板块 9 的飞行（flight.ts）一样
import { factionOf } from "./faction.js";
import { isAdjacent, tunnelFrom } from "./map.js";
import { geometryOf, reachOrigins } from "./reach.js";
import { payResources } from "./resources.js";
import type { Decision, GameEvent, GameState, HexId, PlayerState, RuleError, Seat } from "./types.js";

/** 能不能挖隧道到 hex：鼹鼠、不和自己的建筑相邻、和自己的某座建筑隔一格。工具够不够由调用的地方连同别的费用一起算 */
export function validateTunnel(state: GameState, seat: Seat, hex: HexId): RuleError | null {
    if (factionOf(state, seat).tunnel === undefined) return "bad-move";
    const geo = geometryOf(state);
    if (state.hexes[hex]?.chrono === seat) return "invalid-choice"; // 自己的时间旅行板块上，不用挖
    const own = reachOrigins(state, seat); // 自己的建筑和时间旅行板块
    const bridges = state.bridges.filter((b) => b.owner === seat);
    if (own.some((s) => isAdjacent(geo, bridges, s, hex))) return "invalid-choice"; // 相邻的不用挖
    if (!own.some((s) => tunnelFrom(geo, s).includes(hex))) return "not-in-reach";
    return null;
}

/** 挖一次要付几工具 */
export function tunnelTools(state: GameState, seat: Seat): number {
    return factionOf(state, seat).tunnel?.tools ?? 0;
}

/** 挖一次：付工具、得分；DIY 版再排"任选学科前进 1 级"的决策。调用前先用 validateTunnel 检查 */
export function payTunnel(state: GameState, p: PlayerState, id: string): { player: PlayerState; event: GameEvent; decisions: Decision[] } {
    const tunnel = factionOf(state, p.seat).tunnel!;
    const vp = tunnel.vp[state.options.playerCount] ?? 0;
    const paid = payResources(p, { tools: tunnel.tools })!;
    const decisions: Decision[] = [];
    for (let i = 0; i < tunnel.levels; i++) decisions.push({ id: `${id}-tunnel-${i}`, seat: p.seat, kind: "scienceLevels", levels: 1 });
    return {
        player: { ...paid, vp: paid.vp + vp },
        event: { type: "resources", seat: p.seat, delta: { tools: -tunnel.tools, vp }, reason: "tunnel" },
        decisions,
    };
}
