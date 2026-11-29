// 发给客户端的状态：去掉玩家不该知道的信息。
//  - 随机数生成器的内部状态：知道它就能算出以后洗牌、抽板块的结果
//  - 双人局背面朝上的区域计分板块：第 6 轮开始时才翻开（twoPlayer.ts）
import { LAST_ROUND } from "./constants.js";
import type { GameState } from "./types.js";

export function toPublicState(state: GameState): GameState {
    const neutral = state.board.neutral;
    const hidden = neutral !== null && state.round < LAST_ROUND;
    return {
        ...state,
        rng: 0,
        board: hidden ? { ...state.board, neutral: { ...neutral, area: null } } : state.board,
    };
}