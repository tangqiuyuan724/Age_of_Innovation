// 准入测试：让一个登记过的派系打若干局随机对局，看它会不会把游戏弄坏。检查这几件事：
//  1. 每一步引擎都不报错，轮到的人总有能做的事（不会卡住）
//  2. 每一步之后不变量都成立（资源不是负数、建筑和学者的数对得上……）
//  3. 能打到终局，不会没完没了
//  4. 局面随时能存成 JSON 再读回来接着打（存档、发给前端都靠这个）
//  5. 同一局照着指令再打一遍，结果一模一样（存档重放靠这个）
// 不依赖测试框架：返回一份报告。包里的测试用它，以后网页上的自检也用它。
import {
    applyMove, createGame, factionActions, factionModule, getLegalMoves, invariantErrors, pickRandomMove,
    type FactionId, type GameState, type Move, type Seat, type SetupMode, type SetupOptions,
} from "@aoi/engine/aoi";

export interface AcceptOptions {
    /** 人数。默认 2、3、4、5 */
    playerCounts?: number[];
    /** 开局方式。默认三种：固定组合、轮抽、全摆轮抽 */
    modes?: SetupMode[];
    /** 每种"人数 × 开局方式"打几局。默认 1 */
    rounds?: number;
    /** 一起开的开关：扩展、DIY 平衡、强化包…… */
    options?: Partial<Omit<SetupOptions, "playerCount" | "setupMode" | "communityFactions">>;
    /** 种子的开头。默认 "accept"；换一个就是换一批局 */
    seed?: string;
    /** 一局最多走几步，超过算没完没了。默认 6000 */
    maxSteps?: number;
}

export interface AcceptGame {
    playerCount: number;
    mode: string;
    seed: string;
    steps: number;
}

export interface AcceptReport {
    faction: FactionId;
    /** errors 是空的就是通过 */
    ok: boolean;
    /** 不通过的原因，一条一句话，写着是哪一局、第几步 */
    errors: string[];
    /** 打完的局 */
    games: AcceptGame[];
    /**
     * 这个派系的专属行动、专属决策在这些局里各用了几次："行动 xxx"、"决策 xxx"。
     * 列出来过但一次都没做的也在里面，是 0：说明这几局没测到它，可以多打几局或者补单独的测试
     */
    used: Record<string, number>;
}

const DEFAULT_MODES: SetupMode[] = [
    { kind: "sets" },
    { kind: "draft", order: "snake" },
    { kind: "draft", order: "snake", all: true },
];

/** 每隔这么多步，把局面存成 JSON 再读回来接着打 */
const SAVE_EVERY = 53;
/** 找"这个派系被摆出来"的种子，最多试这么多个 */
const SEED_TRIES = 400;

const modeName = (mode: SetupMode): string => (mode.kind === "sets" ? "固定组合" : mode.all === true ? "全摆轮抽" : "轮抽");

/** 带种子的随机数：同一个种子每次出来的都一样 */
function randomFrom(seed: string): () => number {
    let a = 0x9e3779b9;
    for (let i = 0; i < seed.length; i++) a = Math.imul(a ^ seed.charCodeAt(i), 0x85ebca6b) >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 这一局开出来，摆出来的派系里有没有它 */
function offered(state: GameState, id: FactionId): boolean {
    return state.board.setupSets.some((s) => s.faction === id) || (state.board.draft?.faction.includes(id) ?? false);
}

/** 这一步是不是"把这个派系拿到手" */
function takes(state: GameState, move: Move, id: FactionId): boolean {
    if (move.t !== "decide") return false;
    const c = move.choice;
    if (c.kind === "pickSet") return state.board.setupSets.find((s) => s.id === c.set)?.faction === id;
    return c.kind === "draftPick" && c.item.category === "faction" && c.item.id === id;
}

interface Played {
    state: GameState;
    log: { seat: Seat; move: Move }[];
    error: string | null;
}

/**
 * 打一局。random 不传：照 log 重放；传了：能拿到这个派系就拿，别的交给电脑随机走，走过的指令记在 log 里。
 * save 为真时每隔几十步把局面存成 JSON 再读回来
 */
function play(
    start: GameState, id: FactionId, maxSteps: number, save: boolean, used: Record<string, number>,
    random: (() => number) | null, replay: { seat: Seat; move: Move }[] = [],
): Played {
    let state = start;
    const log: { seat: Seat; move: Move }[] = [];
    const fail = (text: string): Played => ({ state, log, error: `第 ${log.length} 步：${text}` });
    while (state.phase !== "ended") {
        if (log.length >= maxSteps) return fail(`走了 ${maxSteps} 步还没结束（有没有不花东西、能一直做的自由行动？）`);
        let seat: Seat;
        let move: Move;
        if (random === null) {
            if (log.length >= replay.length) return fail("重放：指令用完了，游戏还没结束");
            ({ seat, move } = replay[log.length]);
        } else {
            const next = state.pending[0]?.seat ?? state.turn?.seat;
            if (next === undefined) return fail("游戏没结束，却没有人该行动");
            seat = next;
            let moves: Move[];
            try {
                moves = getLegalMoves(state, seat);
            } catch (e) {
                return fail(`列能做的走法时报错：${String(e)}`);
            }
            if (moves.length === 0) return fail(`座位 ${seat} 没有能做的事，卡住了（等着的决策：${state.pending[0]?.kind ?? "无"}）`);
            const mine = state.players[seat]?.faction === id;
            if (mine && state.pending.length === 0) {
                for (const a of factionActions(state, seat)) used[`行动 ${a.action}`] ??= 0;
            }
            const take = state.players.every((p) => p.faction !== id) ? moves.find((m) => takes(state, m, id)) : undefined;
            move = take ?? pickRandomMove(state, moves, random);
            if (mine && move.t === "factionAction") used[`行动 ${move.action}`] = (used[`行动 ${move.action}`] ?? 0) + 1;
            if (mine && move.t === "decide" && move.choice.kind === "faction") {
                const decideId = move.id;
                const d = state.pending.find((x) => x.id === decideId);
                if (d?.kind === "faction") used[`决策 ${d.key}`] = (used[`决策 ${d.key}`] ?? 0) + 1;
            }
        }
        try {
            state = applyMove(state, seat, move).state;
        } catch (e) {
            return fail(`座位 ${seat} 做 ${JSON.stringify(move)} 时报错：${String(e)}`);
        }
        log.push({ seat, move });
        const broken = invariantErrors(state);
        if (broken.length > 0) return { state, log, error: `第 ${log.length} 步（${JSON.stringify(move)}）之后：${broken.join("；")}` };
        if (save && log.length % SAVE_EVERY === 0) state = JSON.parse(JSON.stringify(state)) as GameState;
    }
    return { state, log, error: null };
}

/** 让 id 这个派系打若干局随机对局。派系要先登记（registerCommunity，或者 registerFaction） */
export function acceptFaction(id: FactionId, options: AcceptOptions = {}): AcceptReport {
    const report: AcceptReport = { faction: id, ok: false, errors: [], games: [], used: {} };
    const module = factionModule(id);
    if (module === undefined) {
        report.errors.push(`派系 ${id} 没有登记`);
        return report;
    }
    for (const key of Object.keys(module.text.decisions ?? {})) report.used[`决策 ${key}`] = 0;
    const maxSteps = options.maxSteps ?? 6000;
    for (const playerCount of options.playerCounts ?? [2, 3, 4, 5]) {
        for (const mode of options.modes ?? DEFAULT_MODES) {
            for (let round = 0; round < (options.rounds ?? 1); round++) {
                const setup: SetupOptions = { mapId: "aoi-base", ...options.options, playerCount, setupMode: mode, communityFactions: [id] };
                const name = `${playerCount} 人、${modeName(mode)}`;
                // 换种子，直到这个派系被摆出来
                let seed = "";
                let start: GameState | null = null;
                for (let i = 0; i < SEED_TRIES && start === null; i++) {
                    seed = `${options.seed ?? "accept"}-${playerCount}-${modeName(mode)}-${round}-${i}`;
                    let made: GameState;
                    try {
                        made = createGame(setup, seed);
                    } catch (e) {
                        report.errors.push(`${name}：开局报错：${String(e)}`);
                        break;
                    }
                    if (offered(made, id)) start = made;
                }
                if (start === null) {
                    if (!report.errors.some((e) => e.startsWith(`${name}：开局报错`))) report.errors.push(`${name}：换了 ${SEED_TRIES} 个种子都没摆出这个派系`);
                    continue;
                }
                const where = `${name}（种子 ${seed}）`;
                const first = play(start, id, maxSteps, true, report.used, randomFrom(seed));
                if (first.error !== null) {
                    report.errors.push(`${where}${first.error}`);
                    continue;
                }
                if (!first.state.players.some((p) => p.faction === id)) {
                    report.errors.push(`${where}：这个派系没上场`);
                    continue;
                }
                // 照着指令再打一遍（中途不存不读），结果要一模一样
                const again = play(createGame(setup, seed), id, maxSteps, false, {}, null, first.log);
                if (again.error !== null) report.errors.push(`${where}重放：${again.error}`);
                else if (JSON.stringify(again.state) !== JSON.stringify(first.state)) report.errors.push(`${where}：同一局重放，结果不一样`);
                else report.games.push({ playerCount, mode: modeName(mode), seed, steps: first.log.length });
            }
        }
    }
    report.ok = report.errors.length === 0;
    return report;
}
