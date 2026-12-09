// 建造 / 升级时（M7-3 清单 v1 第 9 项；异教徒）：自己每建一座、每升一次级（不花钱的也算，开局摆放不算），
// 建筑种类对得上（升级看升成的那种），要的话再看直接相邻的格子上有没有别的玩家的建筑。
// 给第一样；第二样也填了就二选一（专属决策 buildChoice）。每次建造或升级只给一次，不管挨着几座别人的建筑
import { type GameEvent, type GameState, type Json, type Move, type Seat } from "@aoi/engine/aoi";
import { BUILD_TYPE, BUILD_WHEN, type Params, type RecordBundle } from "../../catalog/index.js";
import { describeEffect, giveEffect, othersAdjacent, type Effect } from "../effects.js";
import type { Brick } from "../part.js";

/** 专属决策的 key */
const CHOOSE = "buildChoice";

/** 这一步是不是开局摆放（放初始工坊、开局变体放的大学 / 塔 / 宫殿） */
const isSetupPlacement = (move: Move): boolean =>
    move.t === "decide" && (move.id.startsWith("initialWorkshop-") || move.id.startsWith("setup-"));

export const buildExtra: Brick = (p: Params) => {
    const when = p.when as string;
    const type = p.type as string;
    const near = p.nearOthers === true;
    const first: Effect = { gain: p.first as RecordBundle, annexes: 0, levels: p.firstLevels as number };
    const second: Effect = { gain: p.second as RecordBundle, annexes: 0, levels: p.secondLevels as number };
    const choice = Object.keys(second.gain).length > 0 || second.levels > 0;
    const whenText = when === "both" ? "建造或升级" : BUILD_WHEN.find((o) => o.value === when)!.label;
    const typeText = type === "any" ? "建筑" : BUILD_TYPE.find((o) => o.value === type)!.label;
    const what = choice ? `${describeEffect(first)}，或者 ${describeEffect(second)}（二选一）` : describeEffect(first);

    const give = (state: GameState, seat: Seat, effect: Effect, id: string) => giveEffect(state, seat, effect, id);

    return {
        lines: [`${whenText}${typeText}时${near ? "，直接相邻的格子上有别的玩家的建筑" : ""}：${what}（每次只给一次）`],
        afterMove: (state, seat, { move, events }) => {
            if (isSetupPlacement(move)) return { state, events: [] };
            let next = state;
            const out: GameEvent[] = [];
            for (const [i, e] of events.entries()) {
                if ((e.type !== "built" && e.type !== "upgraded") || e.seat !== seat) continue;
                if (when !== "both" && when !== (e.type === "built" ? "build" : "upgrade")) continue;
                const result = e.type === "built" ? e.structure : e.to;
                if (type !== "any" && result !== type) continue;
                const hex = e.hex;
                if (near && !othersAdjacent(next, seat, hex)) continue;
                const id = `brick-${state.version}-buildExtra-${i}`;
                if (!choice) {
                    const r = give(next, seat, first, id);
                    next = r.state;
                    out.push(...r.events);
                } else {
                    next = { ...next, pending: [{ id, seat, kind: "faction", key: CHOOSE, data: { hex } }, ...next.pending] };
                }
            }
            return { state: next, events: out };
        },
        ...(choice ? { decisions: {
            [CHOOSE]: {
                title: `${whenText}${typeText}：两样里挑一样`,
                // 选项带上是哪一格触发的：界面在地图上描亮框，按钮前面写上格子的名字
                choices: (_state: GameState, _seat: Seat, d: { data?: Json }) => {
                    const hex = (d.data as { hex?: string } | undefined)?.hex;
                    return [{ value: 0, label: describeEffect(first) }, { value: 1, label: describeEffect(second) }].map((c) => (hex === undefined ? c : { ...c, hex }));
                },
                apply: (state: GameState, seat: Seat, d: { id: string }, value: Json) => give(state, seat, value === 1 ? second : first, d.id),
            },
        } } : {}),
    };
};
