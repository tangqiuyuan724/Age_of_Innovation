// 规划板上的工坊位（M7-4 清单 v2 第 5 项；魔骑士）：规划板上 9 座工坊从左往右拿。
//  - 建一座工坊，拿走的是第"建完以后版图上有几座"个位置；工坊升成行会，放回的是第"升级以前有几座"个位置
//  - "版图上有几座"用规划板上少了几座来算（9 减去规划板上剩下的），所以中立工坊不算：它不是从规划板上拿的
//  - 开局摆放的工坊也算（你定的）；一步里建了又升（同一格先建后升）两边都算
// 拿走 / 放回的位置在选的那几个里，就给对应的效果 v2。
// 开局摆放时拿走的位置先记在玩家数据里，开局摆放结束时（setupDone）再给：开局摆放的时候不排铲子之类的决定，
// 不然免费铲子会在别人还没放完初始建筑的时候改掉地形（随机拼派系的彻底版查出来的）
import { BUILDINGS_TOTAL, type GameEvent, type GameState, type Json, type PlayerState, type Seat } from "@aoi/engine/aoi";
import type { Params } from "../../catalog/index.js";
import { describeEffect2, effect2Of, giveEffect2, isEmptyEffect2 } from "../effects.js";
import type { Brick } from "../part.js";

/** 记在玩家的 ext 里：开局摆放时拿走的、还没给的位置 */
const LATER = "slotsLater";
const laterOf = (p: PlayerState): number[] => (Array.isArray(p.ext?.[LATER]) ? (p.ext![LATER] as number[]) : []);
const withLater = (state: GameState, seat: Seat, later: number[]): GameState => ({
    ...state,
    players: state.players.map((q) => (q.seat === seat ? { ...q, ext: { ...q.ext, [LATER]: later as Json } } : q)),
});

export const workshopSlots: Brick = (p: Params) => {
    const slots = p.slots as number[];
    const out = effect2Of(p, "out");
    const back = effect2Of(p, "back");
    const where = `规划板上第 ${slots.join("、")} 个工坊位`;
    return {
        lines: [
            ...(isEmptyEffect2(out) ? [] : [`工坊从${where}建出去时（开局摆放也算）：${describeEffect2(out)}`]),
            ...(isEmptyEffect2(back) ? [] : [`工坊放回${where}时（升级成行会）：${describeEffect2(back)}`]),
        ],
        afterMove: (state, seat, { events }) => {
            // 这一步自己的工坊从规划板上拿走、放回的（中立的不算）
            const moves = events.flatMap((e, i): { i: number; d: 1 | -1 }[] => {
                if (e.type === "built" && e.seat === seat && e.structure === "workshop" && state.hexes[e.hex]?.structure?.neutral !== true) return [{ i, d: 1 }];
                if (e.type === "upgraded" && e.seat === seat && e.from === "workshop") return [{ i, d: -1 }];
                return [];
            });
            if (moves.length === 0) return { state, events: [] };
            // 这一步以前版图上有几座：现在的数减去这一步的变化
            let count = BUILDINGS_TOTAL.workshop - state.players[seat].buildingsLeft.workshop - moves.reduce((a, m) => a + m.d, 0);
            let next: GameState = state;
            const given: GameEvent[] = [];
            for (const { i, d } of moves) {
                const slot = d === 1 ? count + 1 : count;
                count += d;
                const effect = d === 1 ? out : back;
                if (!slots.includes(slot) || isEmptyEffect2(effect)) continue;
                // 开局摆放的时候先记下来（开局只会建、不会升）
                if (state.phase === "setup") {
                    next = withLater(next, seat, [...laterOf(next.players[seat]), slot]);
                    continue;
                }
                const r = giveEffect2(next, seat, effect, `brick-${state.version}-slot-${i}`);
                next = r.state;
                given.push({ type: "faction", seat, text: `规划板第 ${slot} 个工坊位：${d === 1 ? "建出去" : "放回来"}` }, ...r.events);
            }
            return { state: next, events: given };
        },
        setupDone: (state, seat) => {
            let next = withLater(state, seat, []);
            for (const slot of laterOf(state.players[seat])) next = giveEffect2(next, seat, out, `brick-setup-slot-${slot}`).state;
            return laterOf(state.players[seat]).length === 0 ? state : next;
        },
    };
};
