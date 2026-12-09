// "从官方派系复制"（M7-2）：把官方派系的数值表翻成记录，再登记成自制派系，要和原版一模一样。
//  1. 翻过去再翻回来，数值表一字不差
//  2. 对照测试（differential testing）：原版打一局随机对局，复制品照同样的指令走，每一步两边的局面都一样
// 这同时确认了清单里每一项官方能力，放在登记进来的派系上也照常生效。
import { afterAll, describe, expect, it } from "vitest";
import {
    ALL_FACTION_IDS, applyMove, clearFactions, createGame, diyFactionsOf, factionDef, getLegalMoves, pickRandomMove, validateMove,
    type Applied, type FactionId, type GameState, type OfficialFactionId, type SetupOptions,
} from "@aoi/engine/aoi";
import { CATALOG, canonicalJson, defToRecord, recordId, recordToModule, registerRecord, validateRecord } from "../src/index.ts";
import { FULL, answerAll, placeAll, randomFrom, seatOf, setsGame, turnOf, withPlayer, withStructure, withoutStructure } from "./helpers.ts";

/** 清单写不了的两个（专属板块和自己的板块图绑在一起） */
const NOT_COPYABLE: OfficialFactionId[] = ["libellas", "futurists"];
const COPYABLE = ALL_FACTION_IDS.filter((id) => !NOT_COPYABLE.includes(id));

const VERSIONS: { name: string; rules: Pick<SetupOptions, "enhanced" | "diyBalance" | "diyTiles" | "diyFactions"> }[] = [
    { name: "官方", rules: {} },
    { name: "强化包", rules: { enhanced: true } },
    { name: "DIY 平衡", rules: { diyBalance: true, diyTiles: true } },
    // DIY@pyc：只开这一套时的写法（pyc 没改的派系是官方版，和"官方"那一份一样，下面的对照测试平常只打一局）
    { name: "DIY@pyc", rules: { diyBalance: true, diyTiles: true, diyFactions: diyFactionsOf({ luorui: false, pyc: true }) } },
];

afterAll(() => clearFactions());

describe("数值表 ↔ 记录", () => {
    it("16 个官方派系 × 4 个版本都能翻成记录，翻回来的数值表和原来的一样", () => {
        expect(COPYABLE).toHaveLength(16);
        for (const id of COPYABLE) {
            for (const { name, rules } of VERSIONS) {
                const def = factionDef(id, rules);
                const record = defToRecord(def, "复制品");
                expect(record, `${id} ${name}`).not.toBeNull();
                expect(validateRecord(record), `${id} ${name}`).toEqual([]);
                const copy = recordToModule(record!);
                expect(copy.def, `${id} ${name}`).toEqual({ ...def, id: recordId(record!) });
            }
        }
    });
    it("蜻蜓人、未来人不能复制", () => {
        for (const id of NOT_COPYABLE) expect(defToRecord(factionDef(id), "x"), id).toBeNull();
    });
    it("数值表里有清单写不了的东西时不复制：指定颜色的书、开局给分", () => {
        const base = factionDef("goblins");
        expect(defToRecord({ ...base, income: { books: { banking: 1 } } }, "x")).toBeNull();
        expect(defToRecord({ ...base, start: { vp: 3 } }, "x")).toBeNull();
        expect(defToRecord({ ...base, start: { spades: 1 } }, "x")).toBeNull();
        expect(defToRecord({ ...base, perSpade: { coins: 99 } }, "x")).toBeNull(); // 超出清单的范围
    });
    it("官方派系用到的能力，清单里每一项都有；清单里引擎会处理的（def）每一项也都有官方派系在用", () => {
        const used = new Set<string>();
        for (const id of COPYABLE) for (const { rules } of VERSIONS) for (const a of defToRecord(factionDef(id, rules), "x")!.abilities) used.add(a.item);
        // M7-3 起清单里还有代码积木（code），那些是民间派系的能力，官方派系用不到
        expect([...used].sort()).toEqual(CATALOG.filter((i) => i.kind === "def").map((i) => i.key).sort());
    });
});

/** 第一处不一样的地方（给报错看） */
function firstDiff(a: unknown, b: unknown, path = ""): string | null {
    if (JSON.stringify(a) === JSON.stringify(b)) return null;
    if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return `${path}：${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const d = firstDiff((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], `${path}.${key}`);
        if (d !== null) return d;
    }
    return `${path}：不一样`;
}

/** 固定组合开局，把第 1 组的派系换成 faction（别的组里有它就对调），让第一个选的人拿第 1 组 */
function startWith(options: SetupOptions, seed: string, official: FactionId, faction: FactionId): GameState {
    const made = createGame(options, seed);
    const first = made.board.setupSets[0].faction;
    const sets = made.board.setupSets.map((s, i) => (i === 0 ? { ...s, faction } : s.faction === official ? { ...s, faction: first } : s));
    const state: GameState = { ...made, board: { ...made.board, setupSets: sets } };
    const d = state.pending[0];
    return applyMove(state, d.seat, { t: "decide", id: d.id, choice: { kind: "pickSet", set: 0 } }).state;
}

// 很多派系在三个版本里的数值表是一样的（16 个派系 × 3 个版本，不同的数值表只有 31 份）。
// 平常（npm test）一样的数值表只打一局；彻底版（npm run test:full）48 局都打
describe("对照测试：复制品和原版照同样的指令打一局，每一步都一样", () => {
    let n = 0;
    for (const id of COPYABLE) {
        const seen = new Set<string>();
        for (const { name, rules } of VERSIONS) {
            const playerCount = 2 + (n++ % 4);
            const def = canonicalJson(factionDef(id, rules));
            const repeated = seen.has(def);
            seen.add(def);
            it.skipIf(repeated && !FULL)(`${id}（${name}）${playerCount} 人`, () => {
                const copyId = registerRecord(defToRecord(factionDef(id, rules), "复制品")!);
                // 扩展一直开着：解锁、书本行动的新格子、中立建筑这些都在，扩展派系的能力才用得上
                const options: SetupOptions = { playerCount, mapId: "aoi-base", setupMode: { kind: "sets" }, expansion: true, ...rules };
                const seed = `copy-${id}-${name}`;
                let a = startWith(options, seed, id, id);
                let b = startWith(options, seed, id, copyId);
                const same = (x: unknown): string => JSON.stringify(x).replaceAll(copyId, id);
                // 事件里"得到一份资源"的几样东西，记录里是按固定顺序写的，和官方数值表里的先后可能不一样（内容一样）；比的时候不看字段的先后
                const sameEvents = (x: unknown): string => canonicalJson(JSON.parse(same(x)));
                const random = randomFrom(n * 7919);
                let steps = 0;
                for (; a.phase !== "ended"; steps++) {
                    expect(steps, "走了太多步").toBeLessThan(6000);
                    const seat = a.pending[0]?.seat ?? a.turn!.seat;
                    const move = pickRandomMove(a, getLegalMoves(a, seat), random);
                    expect(validateMove(b, seat, move), `第 ${steps + 1} 步 ${JSON.stringify(move)}`).toBeNull();
                    const ra = applyMove(a, seat, move);
                    const rb = applyMove(b, seat, move);
                    if (same(rb.state) !== JSON.stringify(ra.state) || sameEvents(rb.events) !== canonicalJson(ra.events)) {
                        const where = firstDiff(JSON.parse(JSON.stringify(ra)), JSON.parse(same(rb)));
                        throw new Error(`第 ${steps + 1} 步 ${JSON.stringify(move)} 以后两边不一样：${where}`);
                    }
                    a = ra.state;
                    b = rb.state;
                }
                expect(b.phase).toBe("ended");
                expect(a.players.some((p) => p.faction === id)).toBe(true);
                expect(b.players.some((p) => p.faction === copyId)).toBe(true);
            }, 120_000);
        }
    }
});

// 随机对局里很少有人组成城市，上面那一组不一定走得到"组成城市时"这一项。这里直接摆一个差一座工坊就组城的局面，两边各建那一座
describe("对照测试：组成城市时的能力", () => {
    /** aoi-base 上连着的四格 */
    const ROW = ["F8", "F9", "F10", "F11"];
    /** faction 在 F8~F10 有行会、学校、宫殿（能量值 7），轮到它，在 F11 建一座工坊：4 座、8 点，组成城市 */
    function formCity(faction: FactionId, options: Partial<SetupOptions>): Applied {
        let state = answerAll(placeAll(setsGame([faction, "goblins"], options)).state).state;
        const seat = seatOf(state, faction);
        const home = state.players[seat].homeTerrain;
        for (const [id, h] of Object.entries(state.hexes)) if (h.structure !== null && (h.structure.owner === seat || ROW.includes(id))) state = withoutStructure(state, id);
        state = { ...state, hexes: { ...state.hexes, ...Object.fromEntries(ROW.map((id) => [id, { ...state.hexes[id], terrain: home }])) } };
        (["guild", "school", "palace"] as const).forEach((type, i) => { state = withStructure(state, ROW[i], seat, type); });
        state = turnOf(withPlayer(state, seat, { coins: 30, tools: 20 }), seat);
        const move = { t: "terraformAndBuild" as const, hex: ROW[3], spades: 0, build: true };
        expect(validateMove(state, seat, move)).toBeNull();
        return applyMove(state, seat, move);
    }
    for (const id of COPYABLE) {
        for (const { name, rules } of VERSIONS) {
            const def = factionDef(id, rules);
            if (def.city === undefined) continue;
            it(`${id}（${name}）：${JSON.stringify(def.city)}`, () => {
                const copyId = registerRecord(defToRecord(def, "复制品")!);
                const options = { expansion: true, ...rules };
                const a = formCity(id, options);
                const b = formCity(copyId, options);
                const seat = seatOf(a.state, id);
                // 真的组成了城市，而且派系的能力有动静（排了决策，或者直接给了东西）
                expect(a.state.cities.filter((c) => c.owner === seat)).toHaveLength(1);
                const fromFaction = a.state.pending.some((d) => d.id.startsWith("faction-")) || a.events.some((e) => "reason" in e && e.reason === "faction");
                expect(fromFaction).toBe(true);
                expect(JSON.stringify(b.state).replaceAll(copyId, id)).toBe(JSON.stringify(a.state));
                expect(canonicalJson(JSON.parse(JSON.stringify(b.events).replaceAll(copyId, id)))).toBe(canonicalJson(a.events));
            });
        }
    }
});

// 随机对局里不一定有人刚好到 7 点，上面那一组不一定走得到"建筑能量值每到 N 的倍数"（DIY@pyc 的猫人族、蜥蜴、城市规划师）。
// 这里直接摆一个差 1 点就到 7 的局面，两边各建那一座工坊
describe("对照测试：建筑能量值到 N 的倍数时的能力", () => {
    const ROW = ["F8", "F9", "F10", "F11"];
    /** faction 在 F8~F10 有行会、学校、行会（能量值 6），轮到它，在 F11 建一座工坊：合计 7 */
    function reachSeven(faction: FactionId, options: Partial<SetupOptions>): Applied {
        let state = answerAll(placeAll(setsGame([faction, "goblins"], options)).state).state;
        const seat = seatOf(state, faction);
        const home = state.players[seat].homeTerrain;
        for (const [id, h] of Object.entries(state.hexes)) if (h.structure !== null && (h.structure.owner === seat || ROW.includes(id))) state = withoutStructure(state, id);
        state = { ...state, hexes: { ...state.hexes, ...Object.fromEntries(ROW.map((id) => [id, { ...state.hexes[id], terrain: home }])) } };
        (["guild", "school", "guild"] as const).forEach((type, i) => { state = withStructure(state, ROW[i], seat, type); });
        state = turnOf(withPlayer(state, seat, { coins: 30, tools: 20 }), seat);
        const move = { t: "terraformAndBuild" as const, hex: ROW[3], spades: 0, build: true };
        expect(validateMove(state, seat, move)).toBeNull();
        return applyMove(state, seat, move);
    }
    for (const id of COPYABLE) {
        for (const { name, rules } of VERSIONS) {
            const def = factionDef(id, rules);
            if (def.milestone === undefined) continue;
            it(`${id}（${name}）：${JSON.stringify(def.milestone)}`, () => {
                const copyId = registerRecord(defToRecord(def, "复制品")!);
                const options = { expansion: true, ...rules };
                const a = reachSeven(id, options);
                const b = reachSeven(copyId, options);
                const seat = seatOf(a.state, id);
                expect(a.events).toContainEqual({ type: "milestone", seat, value: 7 });
                expect(a.state.pending.some((d) => d.id.includes("-milestone-"))).toBe(true);
                expect(JSON.stringify(b.state).replaceAll(copyId, id)).toBe(JSON.stringify(a.state));
                expect(canonicalJson(JSON.parse(JSON.stringify(b.events).replaceAll(copyId, id)))).toBe(canonicalJson(a.events));
            });
        }
    }
});
