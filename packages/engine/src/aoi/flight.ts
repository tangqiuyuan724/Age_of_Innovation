// 宫殿板块 9 的"飞行"（M3-3）：改造并建造时，可以飞过 1~2 格（陆地、河流都行，上面有别人的建筑也行），
// 付 1 学者（放回供应区），得 5 分。
//  - 落点不能和自己的建筑相邻（相邻的格子不用飞）
//  - 落点离自己的某座建筑不超过 3 步（飞过 2 格）
//  - 飞不飞自己选：航行够得着的格子也可以飞过去，为了那 5 分
//  - 每次改造并建造最多飞一次；带免费铲子的改造并建造也能飞
//  - 终局区域计分时，飞得到的建筑也算连在一起（final.ts）
import { PALACE_TILES } from "./content/palaceTiles.js";
import { flightFrom, isAdjacent } from "./map.js";
import { activePalace } from "./palace.js";
import { geometryOf, reachOrigins } from "./reach.js";
import { payResources } from "./resources.js";
import type { GameEvent, GameState, HexId, PlayerState, RuleError, Seat } from "./types.js";

/** 飞一次得几分；没有飞行能力（宫殿还没建好，或者不是 9 号宫殿板块）返回 null */
export function flightVp(p: PlayerState): number | null {
    const palace = activePalace(p);
    if (palace === null) return null;
    return PALACE_TILES[palace].flight?.vp ?? null;
}

/** 能不能飞到 hex：有飞行能力、手上有学者、不和自己的建筑相邻、离自己的某座建筑不超过 3 步 */
export function validateFlight(state: GameState, seat: Seat, hex: HexId): RuleError | null {
    const p = state.players[seat];
    if (flightVp(p) === null) return "bad-move";
    if (p.scholars < 1) return "insufficient-resources";
    const geo = geometryOf(state);
    if (state.hexes[hex]?.chrono === seat) return "invalid-choice"; // 自己的时间旅行板块上，不用飞
    const own = reachOrigins(state, seat); // 自己的建筑和时间旅行板块
    const bridges = state.bridges.filter((b) => b.owner === seat);
    if (own.some((s) => isAdjacent(geo, bridges, s, hex))) return "invalid-choice"; // 相邻的不用飞
    if (!own.some((s) => flightFrom(geo, s).includes(hex))) return "not-in-reach";
    return null;
}

/** 飞一次：付 1 学者（放回供应区），得分。调用前先用 validateFlight 检查 */
export function payFlight(p: PlayerState): { player: PlayerState; event: GameEvent } {
    const vp = flightVp(p)!;
    const paid = payResources(p, { scholars: 1 })!;
    return {
        player: { ...paid, vp: paid.vp + vp },
        event: { type: "resources", seat: p.seat, delta: { scholars: -1, vp }, reason: "flight" },
    };
}