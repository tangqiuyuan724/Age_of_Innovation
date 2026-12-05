// 中立建筑：能力板块"塔楼"（以后还有创新板块、奥马尔）给的建筑，不从规划板上拿，算作自己的建筑。
//  - 拿到时马上放：放在可达范围内一个空的陆地格上，也可以选择不放（之后也不能再放）
//  - 不是家园地形就先改造，铲子只能用工具买（价格看改造轨），不能用免费铲子
//  - 放下算"建造"：邻居可以吸能，可以组成城市；不能升级
//  - 能量值：塔楼 2、纪念碑 4，和玩家建筑同名的就用那种建筑的能量值（STRUCTURE_POWER）
import { spadeCost } from "./build.js";
import { occupiedError } from "./chrono.js";
import { isInReach } from "./reach.js";
import { negateBundle, payResources } from "./resources.js";
import { terrainDistance } from "./terrain.js";
import type { Applied } from "./turn.js";
import type { GameEvent, GameState, HexId, ResourceBundle, RuleError, Seat } from "./types.js";

/** 在 hex 放中立建筑要付多少：改成家园地形要几把铲子，用工具买 */
export function neutralBuildingCost(state: GameState, seat: Seat, hex: HexId): ResourceBundle {
    const p = state.players[seat];
    return spadeCost(p, terrainDistance(state.hexes[hex].terrain, p.homeTerrain));
}

export function validateNeutralBuilding(state: GameState, seat: Seat, hex: HexId): RuleError | null {
    const d = state.pending[0];
    if (d === undefined || d.kind !== "neutralBuilding") return "wrong-phase";
    if (d.seat !== seat) return "not-your-decision";
    const h = state.hexes[hex];
    if (h === undefined) return "bad-move"; // 不存在的格子，或者是河流
    const occupied = occupiedError(state, seat, hex); // 有建筑，或者有别人的时间旅行板块
    if (occupied !== null) return occupied;
    if (!isInReach(state, seat, hex)) return "not-in-reach";
    if (payResources(state.players[seat], neutralBuildingCost(state, seat, hex)) === null) return "insufficient-resources";
    return null;
}

/** 在 hex 放下队列第一个决策要的中立建筑。调用前先用 validateNeutralBuilding 检查 */
export function applyNeutralBuilding(state: GameState, seat: Seat, hex: HexId): Applied {
    const d = state.pending[0];
    if (d.kind !== "neutralBuilding") throw new Error("队列第一个不是中立建筑");
    const p = state.players[seat];
    const h = state.hexes[hex];
    const cost = neutralBuildingCost(state, seat, hex);
    const events: GameEvent[] = [];
    if (h.terrain !== p.homeTerrain) {
        events.push({ type: "terraformed", seat, hex, from: h.terrain, to: p.homeTerrain });
    }
    events.push({ type: "built", seat, hex, structure: d.structure });
    if (Object.keys(cost).length > 0) events.push({ type: "resources", seat, delta: negateBundle(cost), reason: "build" });

    // 算作在这一回合建造：结束回合时邻居吸能
    const turn = state.turn !== null && state.turn.seat === seat
        ? { ...state.turn, builtHexes: [...state.turn.builtHexes, hex] }
        : state.turn;
    return {
        state: {
            ...state,
            hexes: {
                ...state.hexes,
                [hex]: {
                    terrain: p.homeTerrain,
                    structure: { owner: seat, type: d.structure, neutral: true, annex: false, city: null },
                },
            },
            players: state.players.map((q) => (q.seat === seat ? payResources(q, cost)! : q)),
            turn,
            pending: state.pending.slice(1),
        },
        events,
    };
}