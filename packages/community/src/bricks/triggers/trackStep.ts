// 航行轨 / 改造轨每前进 1 格（M7-3 清单 v1 第 8 项；科学家）：一次前进 2 格算 2 次；不花钱的前进（板块给的）也算。
// 蓝色规划板开局的 1 级航行是直接写上的，不是"前进"，不会触发
import type { GameEvent } from "@aoi/engine/aoi";
import { TRACK_WHICH, type Params } from "../../catalog/index.js";
import { describeEffect, effectOf, giveEffect, scaleEffect } from "../effects.js";
import type { Brick } from "../part.js";

export const trackStep: Brick = (p: Params) => {
    const track = p.track as string;
    const effect = effectOf(p);
    const which = track === "both" ? "航行轨或改造轨" : TRACK_WHICH.find((o) => o.value === track)!.label;
    return {
        lines: [`${which}每前进 1 格（不花钱的也算）：${describeEffect(effect)}`],
        afterMove: (state, seat, { events }) => {
            let next = state;
            const out: GameEvent[] = [];
            for (const [i, e] of events.entries()) {
                if (e.type !== "track" || e.seat !== seat || (track !== "both" && e.track !== track) || e.to <= e.from) continue;
                const r = giveEffect(next, seat, scaleEffect(effect, e.to - e.from), `brick-${state.version}-trackStep-${i}`);
                next = r.state;
                out.push(...r.events);
            }
            return { state: next, events: out };
        },
    };
};
