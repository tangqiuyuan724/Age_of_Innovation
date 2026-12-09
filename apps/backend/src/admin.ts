// 管理页（前端 #/games）用的两个接口：历史对局列表、一局的完整存档。
//
//   GET /admin/games         所有对局的概要：开局设置、座位上是谁、走了几步、打完了没有、派系和分数
//   GET /admin/games/:code   一局的存档：开局设置、种子、座位、每一步。前端拿去用引擎从头重放，做回放
//
// 谁能看：部署以后网页从 https://网址/colyseus/admin/... 来，服务器上的 Caddy 先核对请求头 X-Admin-Key
// 是不是 server.env 里的 ADMIN_KEY（set-admin-key.sh 生成），不是一律 403（tools/deploy/Caddyfile.template）。
// 这里本身不查，因为 2567 端口不对外开放，能连到这里的只有本机的 Caddy；开发时（本机）随便看。
//
// 座位令牌不往外发：它相当于座位的密码，拿到了就能冒充那个人回到房间。
import type { Application } from "express";
import {
    applyMove, createGame, validateMove,
    type FactionId, type GameState, type Move, type Phase, type Seat, type SetupOptions,
} from "@aoi/engine/aoi";
import { registerCustomFactions } from "./community.js"; // 带民间派系的存档，要先登记了才能重放
import { store, type GameRow } from "./rooms/store.js";

/** 一个座位（不带令牌） */
export interface AdminSeat {
    seat: Seat;
    nickname: string;
    bot?: boolean;
    host?: boolean;
}

/**
 * 用现在的引擎把一局重放到最后得出来的结果。
 *  - ended：打完了；playing：还没打完（可能还在打，也可能没人管了）
 *  - broken：重放到第 brokenAt 步时现在的引擎不认了（规则改过），后面的步数回放不出来
 */
export interface GameOutcome {
    status: "ended" | "playing" | "broken";
    /** 重放到的那一刻是第几轮（0 是开局设置）、什么阶段 */
    round: number;
    phase: Phase;
    /** broken 时：从 1 数，第几步不认了（0 是连局都开不出来）；error 是引擎给的原因 */
    brokenAt?: number;
    error?: string;
    /** 按座位：派系（还在选派系的时候是 null） */
    factions: (FactionId | null)[];
    /** 按座位：打完了是终局总分，没打完是现在的分数；还没开始算分（选派系阶段）是 null */
    scores: (number | null)[];
}

/** 列表里的一局 */
export interface AdminGameSummary {
    code: string;
    /** 开局时间、最后一步的时间，ISO 格式（UTC，带 Z），前端按本地时区显示 */
    createdAt: string;
    lastMoveAt: string | null;
    steps: number;
    contractVersion: number;
    options: Pick<SetupOptions, "playerCount" | "mapId" | "setupMode" | "enhanced" | "diyBalance" | "diyFactions" | "expansion" | "communityFactions">;
    seats: AdminSeat[];
    outcome: GameOutcome;
}

export interface AdminGameList {
    games: AdminGameSummary[];
}

/** 一局的存档（回放用） */
export interface AdminGame {
    code: string;
    createdAt: string;
    contractVersion: number;
    options: SetupOptions;
    seed: string;
    seats: AdminSeat[];
    moves: { seat: Seat; move: Move }[];
}

/** SQLite 的 "2026-12-08 03:23:25"（UTC）写成 "2026-12-08T03:23:25Z" */
function iso(sqliteTime: string): string {
    return sqliteTime.replace(" ", "T") + "Z";
}

function stripSeats(seats: GameRow["seats"]): AdminSeat[] {
    return seats
        .map(({ seat, nickname, bot, host }) => ({ seat, nickname, ...(bot ? { bot } : {}), ...(host ? { host } : {}) }))
        .sort((a, b) => a.seat - b.seat);
}

/** 重放一局，得出结果。不认的那一步停下，不抛错 */
function outcomeOf(code: string): GameOutcome {
    const saved = store.load(code);
    if (saved === null) throw new Error(`没有 ${code} 这局`);
    let state: GameState;
    try {
        // 这一局用到的自制派系：记录抄在开局设置里，先登记上
        registerCustomFactions(saved.options.customFactions);
        state = createGame(saved.options, saved.seed);
    } catch (e) {
        // 连局都开不出来（比如抄在存档里的派系记录现在的清单不认了）：算作第 1 步之前就坏了，不让整个列表跟着出错
        const seats = Math.max(saved.options.playerCount, ...saved.seats.map((s) => s.seat + 1));
        return {
            status: "broken", round: 0, phase: "setup", brokenAt: 0, error: e instanceof Error ? e.message : String(e),
            factions: Array.from({ length: seats }, () => null), scores: Array.from({ length: seats }, () => null),
        };
    }
    let brokenAt: number | undefined;
    let error: string | undefined;
    for (const [i, { seat, move }] of saved.moves.entries()) {
        try {
            const problem = validateMove(state, seat, move);
            if (problem !== null) throw new Error(problem);
            state = applyMove(state, seat, move).state;
        } catch (e) {
            brokenAt = i + 1;
            error = e instanceof Error ? e.message : String(e);
            break;
        }
    }
    const seats = saved.seats.map((s) => s.seat);
    const count = Math.max(saved.options.playerCount, ...seats.map((s) => s + 1));
    const bySeat = <T>(f: (seat: Seat) => T): T[] => Array.from({ length: count }, (_, seat) => f(seat));
    const final = state.finalScores;
    return {
        status: brokenAt !== undefined ? "broken" : final !== null ? "ended" : "playing",
        round: state.round,
        phase: state.phase,
        ...(brokenAt !== undefined ? { brokenAt, error } : {}),
        factions: bySeat((seat) => state.players[seat]?.faction ?? null),
        scores: bySeat((seat) => final?.find((f) => f.seat === seat)?.total ?? state.players[seat]?.vp ?? null),
    };
}

/**
 * 重放的结果记在内存里：同一局步数没变就不用再算。服务器重启以后第一次打开列表要把所有局重放一遍
 * （500 多局、8 万多步，大约几秒）。每算完一局让出一下，不耽误正在打的人
 */
const outcomes = new Map<string, { steps: number; outcome: GameOutcome }>();
let running: Promise<AdminGameList> | null = null;

const yieldToOthers = () => new Promise<void>((resolve) => setImmediate(resolve));

async function buildList(): Promise<AdminGameList> {
    const rows = store.listGames();
    const games: AdminGameSummary[] = [];
    for (const row of rows) {
        let cached = outcomes.get(row.code);
        if (cached === undefined || cached.steps !== row.steps) {
            cached = { steps: row.steps, outcome: outcomeOf(row.code) };
            outcomes.set(row.code, cached);
            await yieldToOthers();
        }
        const { playerCount, mapId, setupMode, enhanced, diyBalance, diyFactions, expansion, communityFactions } = row.options;
        games.push({
            code: row.code,
            createdAt: iso(row.createdAt),
            lastMoveAt: row.lastMoveAt === null ? null : iso(row.lastMoveAt),
            steps: row.steps,
            contractVersion: row.contractVersion,
            options: { playerCount, mapId, setupMode, enhanced, diyBalance, diyFactions, expansion, communityFactions },
            seats: stripSeats(row.seats),
            outcome: cached.outcome,
        });
    }
    games.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { games };
}

/** 同时来了好几个请求（比如连点刷新）：共用一次 */
function listGames(): Promise<AdminGameList> {
    running ??= buildList().finally(() => { running = null; });
    return running;
}

export function adminRoutes(app: Application) {
    app.get("/admin/games", async (_req, res) => {
        try {
            res.json(await listGames());
        } catch (e) {
            console.error("对局列表出错", e);
            res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
        }
    });

    app.get("/admin/games/:code", (req, res) => {
        const code = String(req.params.code).toUpperCase();
        const saved = store.load(code);
        const createdAt = store.createdAt(code);
        if (saved === null || createdAt === null) {
            res.status(404).json({ error: `没有 ${code} 这局` });
            return;
        }
        const game: AdminGame = {
            code,
            createdAt: iso(createdAt),
            contractVersion: saved.contractVersion,
            options: saved.options,
            seed: saved.seed,
            seats: stripSeats(saved.seats),
            moves: saved.moves,
        };
        res.json(game);
    });
}
