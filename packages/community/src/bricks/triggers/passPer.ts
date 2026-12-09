// pass 时，按数量（M7-3 清单 v1 第 5 项；树精族）：每轮 pass 时（第 6 轮也算），版图上自己的每个附楼 / 行会 / 学校 / 城市
// 从两样里挑一样，可以一部分拿这样、一部分拿那样（引擎现成的 split 决策，和奥马尔 pyc 一样）。第二样空着就直接给第一样
import { COUNT_WHAT, toEngineBundle, type Params, type RecordBundle } from "../../catalog/index.js";
import { atEnd, countOf, describeGain, giveEffect, scaleEffect } from "../effects.js";
import type { Brick } from "../part.js";

export const passPer: Brick = (p: Params) => {
    const what = p.what as string;
    const first = p.first as RecordBundle;
    const second = p.second as RecordBundle;
    const name = COUNT_WHAT.find((o) => o.value === what)!.label;
    const choice = Object.keys(second).length === 0;
    return {
        lines: [choice
            ? `pass 时：版图上自己的每个${name}得到 ${describeGain(first)}`
            : `pass 时：版图上自己的每个${name}得到 ${describeGain(first)} 或 ${describeGain(second)}（可以一部分拿这样、一部分拿那样）`],
        afterMove: (state, seat, { events }) => {
            if (!events.some((e) => e.type === "passed" && e.seat === seat)) return { state, events: [] };
            const n = countOf(state, seat, what);
            if (n === 0) return { state, events: [] };
            const id = `brick-${state.version}-passPer`;
            if (choice) return giveEffect(state, seat, scaleEffect({ gain: first, annexes: 0, levels: 0 }, n), id, atEnd);
            // 排在最后，和引擎 pass 时排的决策（回合奖励板块的学科、奥马尔 pyc 的二选一）一样
            return {
                state: { ...state, pending: [...state.pending, { id, seat, kind: "split", count: n, options: [toEngineBundle(first), toEngineBundle(second)] }] },
                events: [],
            };
        },
    };
};
