// 代码积木的公共部分（M7-3）：一块积木照填的参数生成派系模块的"一部分"（ModulePart），
// 一个派系选了好几块，这里把它们拼成一个模块要的那几样（assemble）。
import type {
    Applied, FactionChoice, FactionDecision, FactionModule, GameEvent, GameState, Json, Modifiers, Seat,
} from "@aoi/engine/aoi";
import type { Params } from "../catalog/index.js";

/** 一个专属决策（引擎的 faction 决策）：key 是决策的 key */
export interface PartDecision {
    /** 界面上这个决策的标题 */
    title: string;
    choices(state: GameState, seat: Seat, decision: FactionDecision): FactionChoice[];
    apply(state: GameState, seat: Seat, decision: FactionDecision, value: Json): Applied;
}

/** 一块积木生成的东西。都可以不写 */
export interface ModulePart {
    /** 能力说明，一行一条（照填的数生成） */
    lines?: string[];
    /** 改数 */
    modify?: Partial<Modifiers>;
    /** 开局摆放（只有开局变体会写；一个派系只能有一个开局变体） */
    setup?: FactionModule["setup"];
    afterMove?: FactionModule["afterMove"];
    roundStart?: FactionModule["roundStart"];
    /** 专属决策：决策的 key → 怎么列选项、怎么回应 */
    decisions?: Record<string, PartDecision>;
}

/** 一块代码积木：照参数生成一部分 */
export type Brick = (params: Params) => ModulePart;

/** 拼好的结果：模块里除了 def、text 以外的几样，加上能力说明和决策标题 */
export type Assembled = Pick<FactionModule, "setup" | "afterMove" | "roundStart" | "choices" | "applyChoice" | "modify"> & {
    lines: string[];
    decisions: Record<string, string>;
};

/** 几个返回 Applied 的函数按顺序接起来：后一个拿前一个的局面，事件都收起来 */
function chain<A extends unknown[]>(fns: ((state: GameState, seat: Seat, ...args: A) => Applied)[]) {
    return (state: GameState, seat: Seat, ...args: A): Applied => {
        let next = state;
        const events: GameEvent[] = [];
        for (const f of fns) {
            const result = f(next, seat, ...args);
            next = result.state;
            events.push(...result.events);
        }
        return { state: next, events };
    };
}

/**
 * 把几块积木生成的部分拼起来，按清单的顺序：
 *  - 能力说明一行一行接起来
 *  - 改同一个数的，后一块拿前一块改过的数接着改
 *  - afterMove、roundStart 一块一块按顺序做
 *  - 专属决策按 key 分给各自的积木（key 不能重复）
 */
export function assemble(parts: ModulePart[]): Assembled {
    const lines = parts.flatMap((p) => p.lines ?? []);

    const modify: Partial<Record<keyof Modifiers, unknown>> = {};
    const keys = new Set(parts.flatMap((p) => Object.keys(p.modify ?? {}) as (keyof Modifiers)[]));
    for (const key of keys) {
        const fns = parts.map((p) => p.modify?.[key]).filter((f) => f !== undefined) as ((base: unknown, ctx: unknown) => unknown)[];
        modify[key] = fns.length === 1 ? fns[0] : (base: unknown, ctx: unknown) => fns.reduce((value, f) => f(value, ctx), base);
    }

    const setups = parts.map((p) => p.setup).filter((s) => s !== undefined);
    if (setups.length > 1) throw new Error("一个派系只能有一个开局变体");

    const after = parts.map((p) => p.afterMove).filter((f) => f !== undefined);
    const round = parts.map((p) => p.roundStart).filter((f) => f !== undefined);

    const handlers: Record<string, PartDecision> = {};
    for (const p of parts) {
        for (const [key, d] of Object.entries(p.decisions ?? {})) {
            if (key in handlers) throw new Error(`两块积木的专属决策用了同一个 key：${key}`);
            handlers[key] = d;
        }
    }
    const hasDecisions = Object.keys(handlers).length > 0;

    return {
        lines,
        decisions: Object.fromEntries(Object.entries(handlers).map(([key, d]) => [key, d.title])),
        ...(keys.size > 0 ? { modify: modify as Partial<Modifiers> } : {}),
        ...(setups.length === 1 ? { setup: setups[0] } : {}),
        ...(after.length > 0 ? { afterMove: after.length === 1 ? after[0] : chain(after) } : {}),
        ...(round.length > 0 ? { roundStart: round.length === 1 ? round[0] : chain(round) } : {}),
        ...(hasDecisions ? {
            choices: (state: GameState, seat: Seat, d: FactionDecision) => handlers[d.key]?.choices(state, seat, d) ?? [],
            applyChoice: (state: GameState, seat: Seat, d: FactionDecision, value: Json) => {
                const handler = handlers[d.key];
                if (handler === undefined) throw new Error(`没有这个专属决策：${d.key}`);
                return handler.apply(state, seat, d, value);
            },
        } : {}),
    };
}
