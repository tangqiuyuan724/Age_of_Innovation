// 主行动"特殊行动"：橙色八边形，每轮一次，不用付任何东西。source 说明是哪一个：
//  - "bonus:板块编号"：回合奖励板块上的，有 3 个：免费 1 铲改造并建造、免费建桥、任选学科前进 1 级
//  - "competency:板块编号"：能力板块上的（M3-1），现在只有"获得 4 能量"
// 以后宫殿、创新板块上也会有特殊行动，在这里加新的来源。
// 特殊行动随时能做（每轮一次），排出来的铲子、建桥、学科前进的决策都可以选放弃。
import { BONUS_TILES } from "./content/bonusTiles.js";
import { COMPETENCIES } from "./content/competencies.js";
import { gainResources } from "./resources.js";
import { checkMainAction, type Applied } from "./turn.js";
import type { BonusTileId, CompetencyId, Decision, GameEvent, GameState, PlayerState, RuleError, Seat } from "./types.js";

/** source 是 "bonus:板块编号"，而且正是这位玩家手上那块：返回板块编号，否则返回 null */
function bonusTileOf(state: GameState, seat: Seat, source: string): BonusTileId | null {
    const tile = state.players[seat].bonusTile;
    return tile !== null && source === `bonus:${tile}` ? tile : null;
}

/** source 是 "competency:板块编号"，而且这位玩家有这块：返回板块编号，否则返回 null */
function competencyOf(state: GameState, seat: Seat, source: string): CompetencyId | null {
    return state.players[seat].competencies.find((c) => source === `competency:${c}`) ?? null;
}

/** 这个来源有没有特殊行动 */
function hasSpecial(state: GameState, seat: Seat, source: string): boolean {
    const tile = bonusTileOf(state, seat, source);
    if (tile !== null) return BONUS_TILES[tile].special !== undefined;
    const competency = competencyOf(state, seat, source);
    if (competency !== null) return COMPETENCIES[competency].special !== undefined;
    return false;
}

export function validateSpecialAction(state: GameState, seat: Seat, source: string): RuleError | null {
    const error = checkMainAction(state, seat);
    if (error !== null) return error;
    // 不是自己手上的板块、这个板块没有特殊行动、写错格式
    if (!hasSpecial(state, seat, source)) return "bad-move";
    if (state.players[seat].specialsUsed.includes(source)) return "action-taken";
    return null;
}

/** 做特殊行动：记下本轮用过了，按种类排一个决策或者直接拿东西。调用前先用 validateSpecialAction 检查 */
export function applySpecialAction(state: GameState, seat: Seat, source: string): Applied {
    const pending: Decision[] = [...state.pending];
    const events: GameEvent[] = [];
    let player: PlayerState = { ...state.players[seat], specialsUsed: [...state.players[seat].specialsUsed, source] };
    const id = `special-${state.version}`;
    const tile = bonusTileOf(state, seat, source);
    if (tile !== null) {
        const special = BONUS_TILES[tile].special;
        if (special === "spade") pending.push({ id, seat, kind: "spades", spades: 1, canBuild: true });
        if (special === "bridge") pending.push({ id, seat, kind: "bridge" });
        if (special === "level") pending.push({ id, seat, kind: "scienceLevels", levels: 1 });
    } else {
        const gain = COMPETENCIES[competencyOf(state, seat, source)!].special!;
        player = gainResources(player, gain).player;
        events.push({ type: "resources", seat, delta: gain, reason: "specialAction" });
    }
    return {
        state: {
            ...state,
            players: state.players.map((p) => (p.seat === seat ? player : p)),
            pending,
            turn: { ...state.turn!, mainActionDone: true },
        },
        events,
    };
}