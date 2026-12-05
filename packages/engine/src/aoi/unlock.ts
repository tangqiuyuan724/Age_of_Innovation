// 解锁（Lock Breaker，过去与未来扩展 M6-1）。
//  - 每回合开始、做主行动之前，可以花 1 个解锁，拿掉一个行动格上的叉，这回合就能（再）用这一格
//  - 能拿掉的叉：公共的能量行动格、这局翻开的书本行动格；自己的特殊行动八边形（派系、能力、回合奖励、宫殿、创新板块上的）
//  - 每回合最多用 1 个
//  - 解锁的公共储备只有 9 个：用掉的回到储备；储备空了就拿不到（limitUnlocks）
import { UNLOCKS_TOTAL } from "./constants.js";
import { checkMainAction, type Applied } from "./turn.js";
import type { ActionSpace, GameEvent, GameState, PlayerState, RuleError, Seat } from "./types.js";

/** 公共储备里还剩几个解锁：9 个减去大家手上的 */
export function unlocksLeft(state: GameState): number {
    return UNLOCKS_TOTAL - state.players.reduce((sum, p) => sum + p.unlocks, 0);
}

/** space 上现在有没有叉（对 seat 来说：特殊行动格只看自己的） */
export function spaceUsed(state: GameState, seat: Seat, space: ActionSpace): boolean {
    switch (space.kind) {
        case "power": return state.board.powerActionsUsed.includes(space.id);
        case "book": return state.board.bookActions.includes(space.id) && state.board.bookActionsUsed.includes(space.id);
        case "special": return state.players[seat].specialsUsed.includes(space.source);
        default: return false;
    }
}

export function validateUnlock(state: GameState, seat: Seat, space: ActionSpace): RuleError | null {
    const error = checkMainAction(state, seat);
    if (error !== null) return error;
    if (space === null || typeof space !== "object") return "bad-move";
    if (state.players[seat].unlocks < 1) return "insufficient-resources";
    if (state.turn!.unlockUsed === true) return "limit-reached";
    if (!spaceUsed(state, seat, space)) return "invalid-choice";
    return null;
}

/** 用 1 个解锁拿掉 space 上的叉。调用前先用 validateUnlock 检查 */
export function applyUnlock(state: GameState, seat: Seat, space: ActionSpace): Applied {
    const p = state.players[seat];
    let board = state.board;
    let player: PlayerState = { ...p, unlocks: p.unlocks - 1 };
    if (space.kind === "power") board = { ...board, powerActionsUsed: board.powerActionsUsed.filter((id) => id !== space.id) };
    if (space.kind === "book") board = { ...board, bookActionsUsed: board.bookActionsUsed.filter((id) => id !== space.id) };
    if (space.kind === "special") player = { ...player, specialsUsed: player.specialsUsed.filter((s) => s !== space.source) };
    const events: GameEvent[] = [
        { type: "unlockUsed", seat, space },
        { type: "resources", seat, delta: { unlocks: -1 }, reason: "unlock" },
    ];
    return {
        state: {
            ...state,
            board,
            players: state.players.map((q) => (q.seat === seat ? player : q)),
            turn: { ...state.turn!, unlockUsed: true },
        },
        events,
    };
}

/**
 * 一步做完以后，大家手上的解锁加起来超过 9 个（公共储备不够拿）：这一步多拿的人把多出来的还回去。
 * 拿的东西都是"照加"（resources.ts 的 gainResources），在这里统一收尾。返回扣掉了谁几个，给日志用
 */
export function limitUnlocks(before: GameState, after: GameState): Applied {
    let extra = -unlocksLeft(after);
    if (extra <= 0 || after.players.length === 0) return { state: after, events: [] };
    const events: GameEvent[] = [];
    const players = after.players.map((p) => {
        const gained = p.unlocks - (before.players[p.seat]?.unlocks ?? 0);
        const back = Math.min(extra, Math.max(0, gained));
        if (back === 0) return p;
        extra -= back;
        events.push({ type: "resources", seat: p.seat, delta: { unlocks: -back }, reason: "unlockSupply" });
        return { ...p, unlocks: p.unlocks - back };
    });
    return { state: { ...after, players }, events };
}
