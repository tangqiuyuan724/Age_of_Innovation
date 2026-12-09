// 收入时，按数量（M7-3 清单 v1 第 4 项；狸猫族）：每轮发收入之前，版图上自己的每个附楼 / 行会 / 学校 / 城市得到一份资源。
// 接在 roundStart 上：第 1 轮也给。界面上"下一轮收入"的预览是引擎算的，不含这一项（说明里写清楚）
import { COUNT_WHAT, type Params, type RecordBundle } from "../../catalog/index.js";
import { countOf, describeGain, giveEffect, scaleEffect } from "../effects.js";
import type { Brick } from "../part.js";

export const incomePer: Brick = (p: Params) => {
    const what = p.what as string;
    const gain = p.gain as RecordBundle;
    const name = COUNT_WHAT.find((o) => o.value === what)!.label;
    return {
        lines: [`每轮收入：版图上自己的每个${name}另外得到 ${describeGain(gain)}（"下一轮收入"的预览里没算这一项）`],
        roundStart: (state, seat) => {
            const n = countOf(state, seat, what);
            if (n === 0) return { state, events: [] };
            return giveEffect(state, seat, scaleEffect({ gain, annexes: 0, levels: 0 }, n), `brick-${state.version}-r${state.round}-incomePer-${seat}`);
        },
    };
};
