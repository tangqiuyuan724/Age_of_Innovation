// 拿能力板块时，另外得到（M7-3 清单 v1 第 7 项；树精族）：不管从哪来的能力板块（学科轨、宫殿板块、组城、开局变体、别的能力）都算。
// 蜻蜓人的专属能力板块不算（那是另一种板块）
import type { GameEvent } from "@aoi/engine/aoi";
import type { Params } from "../../catalog/index.js";
import { describeEffect, effectOf, giveEffect } from "../effects.js";
import type { Brick } from "../part.js";

export const competencyExtra: Brick = (p: Params) => {
    const effect = effectOf(p);
    return {
        lines: [`拿能力板块时（不管从哪来），另外得到：${describeEffect(effect)}`],
        afterMove: (state, seat, { events }) => {
            let next = state;
            const out: GameEvent[] = [];
            for (const [i, e] of events.entries()) {
                if (e.type !== "tileTaken" || e.kind !== "competency" || e.seat !== seat) continue;
                const r = giveEffect(next, seat, effect, `brick-${state.version}-competencyExtra-${i}`);
                next = r.state;
                out.push(...r.events);
            }
            return { state: next, events: out };
        },
    };
};
