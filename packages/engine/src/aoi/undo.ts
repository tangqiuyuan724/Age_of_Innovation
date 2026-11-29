// 撤销（联机对局）：只能撤销自己这一回合里走的步，一步一步往回退。能撤销的条件：
//  - 行动阶段，现在轮到自己
//  - 最后一步是自己走的（所以在那之后别人还没动过）
//  - 最后一步是在这一回合里走的：
//    不是结束回合、pass（回合已经交出去了）；
//    不是吸能（吸能是在别人回合结束时决定的，就算决定完正好轮到自己）；
//    也没有跨过回合或者阶段（事件里有 turn、phase 的，比如开局放最后一个工坊、收入阶段选书，走完才轮到自己）
// 撤销本身不在引擎里做：服务器把存档里的最后一步删掉，再从头重放一遍（一局 = 开局设置 + 种子 + 指令）。
// 开局以后引擎不再用随机数，所以退回去再走，结果和第一次走一样，没法靠撤销"重新抽"。
import type { GameEvent, GameState, Move, RuleError, Seat } from "./types.js";

/** 日志里的一步：谁走的、什么指令、引擎说发生了什么 */
export interface StepRecord {
    seat: Seat;
    move: Move;
    events: GameEvent[];
}

/** seat 现在能不能撤销最后一步 last（没有走过任何一步时 last 是 undefined） */
export function validateUndo(state: GameState, seat: Seat, last: StepRecord | undefined): RuleError | null {
    if (state.phase !== "actions") return "wrong-phase";
    if (state.turn?.seat !== seat) return "not-your-turn";
    if (last === undefined || last.seat !== seat) return "nothing-to-undo";
    if (last.move.t === "endTurn" || last.move.t === "pass") return "nothing-to-undo";
    if (last.move.t === "decide" && last.move.choice.kind === "leech") return "nothing-to-undo";
    if (last.events.some((e) => e.type === "turn" || e.type === "phase")) return "nothing-to-undo";
    return null;
}