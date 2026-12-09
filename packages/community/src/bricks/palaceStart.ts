// 开局变体"不放工坊，所有人放完以后放一座宫殿"（M7-3；原来是熔岩族 c-lava 自己的代码，搬到这里两边共用）。
//  - 不放初始工坊；所有人的初始建筑（和奥马尔的塔、僧侣的大学）都放完以后，在一块空的家园地形上放一座宫殿（不算建造：不吸能、不计分）
//  - 宫殿放下以后照"建好宫殿"办：固定组合开局马上选一块宫殿板块；轮抽开局抽到的那块马上生效。
//    板块上"建宫殿时"的一次性奖励照给，板块的收入第 1 轮就有
//  - 奖励里的铲子是开局的铲子：只能改造，不能顺带建工坊、不能另外买铲子。
//    这一条不用在这里写：不在自己回合里拿到的铲子，引擎统一只让改造（move.ts 的 terraformOnly）
import { palaceBonus, type Applied, type GameState, type Seat } from "@aoi/engine/aoi";
import type { ModulePart } from "./part.js";

/**
 * 记在玩家的 ext 里：开局的宫殿已经按"建好宫殿"处理过了。
 * 名字沿用熔岩族原来的写法：带 c-lava 的老对局存下来的局面里就是这个名字
 */
const DONE = "lavaPalace";

/** 开局摆放一结束（宫殿是最后放的几件之一），接上宫殿板块的流程。只做一次 */
export function startPalace(state: GameState, seat: Seat): Applied {
    const player = state.players[seat];
    if (state.phase === "setup" || player.ext?.[DONE] === true) return { state, events: [] };
    const marked: GameState = {
        ...state,
        players: state.players.map((p) => (p.seat === seat ? { ...p, ext: { ...p.ext, [DONE]: true } } : p)),
    };
    // 固定组合开局：还没有宫殿板块，排一个"选宫殿板块"的决策在最前面（和升级出宫殿时一样；选了以后引擎给建宫殿的奖励）
    if (player.palaceTile === null) {
        const options = marked.board.palaceTilesAvailable;
        if (options.length === 0) return { state: marked, events: [] };
        return {
            state: { ...marked, pending: [{ id: `palaceTile-${state.version}`, seat, kind: "palaceTile", options }, ...marked.pending] },
            events: [],
        };
    }
    // 轮抽开局：板块早就在手上，现在宫殿有了，马上给建宫殿的奖励
    return palaceBonus(marked, seat);
}

/** 能力说明 */
export const PALACE_START_LINES: readonly string[] = [
    "开局不放工坊。所有人的初始建筑放完以后，在一块空的家园地形上放你的宫殿",
    "宫殿一放下就按建好宫殿算：拿宫殿板块和它建宫殿时的奖励（奖励里的铲子只能改造，不能顺带建工坊）",
];

/** 这个开局变体生成的部分 */
export const palaceStart = (): ModulePart => ({
    lines: [...PALACE_START_LINES],
    setup: { main: [], late: ["palace"] },
    afterMove: (state, seat) => startPalace(state, seat),
});
