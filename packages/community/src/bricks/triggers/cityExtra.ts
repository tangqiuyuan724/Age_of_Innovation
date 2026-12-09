// 组成城市时，另外得到（M7-3 清单 v1 第 6 项；狸猫族、深海领主、河精灵）。和清单 v0 的"组成城市时"（引擎自己的那项）是两项，可以一起选。
//  - 效果：一份资源、手上多几个附楼、任选学科前进几次
//  - 能力板块：白拿，或者花几分换。花分的问一次"要不要换"（专属决策 cityCompetency）；分不够就不问（分数不会变成负数）
//  - 城里每座自己的桥（一头连着这座城市，另一头是空地也算；和组城时的算法一样）：一份资源、任选学科前进几次
// 要选的都排在这座城市"选城市板块"的决策后面
import { competencyOptions, type Decision, type GameEvent, type GameState, type Seat } from "@aoi/engine/aoi";
import type { Params } from "../../catalog/index.js";
import { afterCityTile, describeEffect, effectOf, giveEffect, isEmptyEffect, scaleEffect } from "../effects.js";
import type { Brick } from "../part.js";

/** 专属决策的 key */
const BUY = "cityCompetency";

export const cityExtra: Brick = (p: Params) => {
    const effect = effectOf(p);
    const bridge = effectOf(p, "bridge");
    const competency = p.competency === true;
    const cost = p.competencyVp as number;
    const lines: string[] = [];
    if (!isEmptyEffect(effect)) lines.push(`组成城市时，另外得到：${describeEffect(effect)}`);
    if (competency) lines.push(cost === 0 ? "组成城市时，拿一块能力板块" : `组成城市时，可以花 ${cost} 分拿一块能力板块（分不够不能换，也可以不换）`);
    if (!isEmptyEffect(bridge)) lines.push(`组成城市时，城里每座自己的桥（一头连着这座城市就算）：${describeEffect(bridge)}`);

    /** 拿一块能力板块的决策（没有能拿的就没有） */
    const tile = (state: GameState, seat: Seat, id: string): Decision[] => {
        const options = competencyOptions(state, seat);
        return options.length === 0 ? [] : [{ id, seat, kind: "competency", options }];
    };

    return {
        lines,
        afterMove: (state, seat, { events }) => {
            let next = state;
            const out: GameEvent[] = [];
            for (const [i, e] of events.entries()) {
                if (e.type !== "cityFounded" || e.seat !== seat) continue;
                const id = `brick-${state.version}-cityExtra-${i}`;
                const place = afterCityTile(e.cityId);
                const decisions: Decision[] = [];
                const r = giveEffect(next, seat, effect, id, place);
                next = r.state;
                out.push(...r.events);
                if (competency && cost === 0) decisions.push(...tile(next, seat, `${id}-competency`));
                if (competency && cost > 0 && next.players[seat].vp >= cost && competencyOptions(next, seat).length > 0) {
                    decisions.push({ id: `${id}-buy`, seat, kind: "faction", key: BUY, data: { cost } });
                }
                if (decisions.length > 0) next = { ...next, pending: place(next.pending, decisions) };
                const city = next.cities.find((c) => c.id === e.cityId);
                const n = city === undefined ? 0 : next.bridges.filter((b) => b.owner === seat && (city.hexes.includes(b.a) || city.hexes.includes(b.b))).length;
                if (n > 0) {
                    const b = giveEffect(next, seat, scaleEffect(bridge, n), `${id}-bridge`, place);
                    next = b.state;
                    out.push(...b.events);
                }
            }
            return { state: next, events: out };
        },
        decisions: {
            [BUY]: {
                title: "组成城市：要不要花分拿一块能力板块",
                choices: (state, seat, d) => {
                    const c = (d.data as { cost: number }).cost;
                    const can = state.players[seat].vp >= c && competencyOptions(state, seat).length > 0;
                    return [...(can ? [{ value: true, label: `花 ${c} 分，拿一块能力板块` }] : []), { value: false, label: "不换" }];
                },
                apply: (state, seat, d, value) => {
                    if (value !== true) return { state, events: [] };
                    const c = (d.data as { cost: number }).cost;
                    const paid: GameState = { ...state, players: state.players.map((q) => (q.seat === seat ? { ...q, vp: q.vp - c } : q)) };
                    return {
                        state: { ...paid, pending: [...tile(paid, seat, `${d.id}-tile`), ...paid.pending] },
                        events: [{ type: "resources", seat, delta: { vp: -c }, reason: "faction" }],
                    };
                },
            },
        },
    };
};
