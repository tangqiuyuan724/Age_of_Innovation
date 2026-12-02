// 大创造时代的房间：一局游戏一个房间。
// 服务器说了算：客户端只发"我想做什么"，服务器用引擎检查、执行，再把新局面发给所有人。
import { randomUUID } from "node:crypto";
import {
    applyMove, createGame, getLegalMoves, isSetupPlacement, pickRandomMove, toPublicState, validateMove, validateUndo,
    type GameEvent, type GameState, type Move, type RuleError, type Seat, type SetupMode,
} from "@aoi/engine/aoi";
import { Client, CloseCode, Room, validate, type Delayed } from "colyseus";
import z from "zod";
import { MoveSchema } from "./moveSchema.js";
import { replay } from "./replay.js";
import { PlayerMeta, RoomMeta } from "./schema/RoomMeta.js";
import { store, type SavedSeat } from "./store.js";

/** 现在只有一张地图 */
const MAP_ID = "aoi-base";
/** 一局最多几个人 */
const MAX_PLAYERS = 5;
/** 断线以后保留多少秒让 SDK 自动重连。超过了也没关系，还能凭座位令牌回来 */
const RECONNECT_SECONDS = 60;
/**
 * 同一个令牌的新连接接走了座位，旧连接被请出去时收到的关闭代码。
 * 前端看到它就知道"不是断线，是座位在别的窗口打开了"，不要自动重连（不然两个窗口会来回抢）
 */
export const SEAT_TAKEN = 4100;
/** 电脑玩家在 RoomMeta.players 里的键（人的键是 sessionId，不会和它重复） */
const BOT_ID = "bot";
/** 电脑玩家的名字 */
const BOT_NAME = "电脑";

/** 这个服务器上现在开着的房间的房间码。同一时间、同一个房间码只能有一个房间 */
const liveCodes = new Set<string>();

/**
 * 创建房间时的参数：
 * resume 是要重建的房间码（服务器重启、所有人都离开以后，凭存档把这一局建回来）；
 * bot 是人机对战：房间里只有创建的人和一个随机走的电脑，别人进不来
 */
const CreateOptions = z.object({
    resume: z.string().regex(/^[A-Z2-9]{5}$/).optional(),
    bot: z.boolean().optional(),
});

/**
 * 加入时带的参数。
 * seatToken：浏览器自己生成的一串随机字符，相当于"这个座位的密码"。
 * 刷新页面、换浏览器以后带着同一个令牌加入，就回到原来的座位
 */
const JoinOptions = z.object({
    nickname: z.string().trim().min(1).max(12),
    seatToken: z.string().min(16).max(64),
});

/** 房主开局时选：开局方式（固定组合 / 轮抽 / 全摆轮抽）；用不用派系强化包、DIY 平衡版（不写就是不用） */
const StartMessage = z.object({
    setupMode: z.enum(["sets", "draft", "draftAll"]),
    /** 逆序选择：轮抽时后手玩家先拿（固定组合本来就是后手先选，不看这一项） */
    reverse: z.boolean().optional(),
    enhanced: z.boolean().optional(),
    diyBalance: z.boolean().optional(),
});

/** 开局消息里的开局方式 → 引擎的 SetupMode */
const SETUP_MODES: Record<z.infer<typeof StartMessage>["setupMode"], SetupMode> = {
    sets: { kind: "sets" },
    draft: { kind: "draft", order: "snake" },
    draftAll: { kind: "draft", order: "snake", all: true },
};

/** "move" 的消息格式：指令 + 客户端看到的局面版本号 */
const MoveMessage = z.object({
    move: MoveSchema,
    version: z.number().int().min(0),
});

/** "undo" 的消息格式：客户端看到的局面版本号。撤销的是这个版本的最后一步 */
const UndoMessage = z.object({
    version: z.number().int().min(0),
});

/** 执行过的一步：谁、什么指令、引擎说发生了什么。前端拿来写日志 */
export interface LoggedStep {
    seat: Seat;
    move: Move;
    events: GameEvent[];
}

/** 每执行一步广播一次：新的局面和刚执行的那一步。开局那一次 step 是 null */
export interface Snapshot {
    state: GameState;
    step: LoggedStep | null;
}

/** 撤销以后广播一次：退回去以后的局面。前端把日志的最后一步去掉 */
export interface Undone {
    state: GameState;
}

/** "sync" 的回复：现在的局面（还没开局是 null）和从开局到现在的每一步 */
export interface SyncReply {
    state: GameState | null;
    steps: LoggedStep[];
}

// 生成 5 位房间码（去掉了容易看错的 I、O、0、1）。不能和开着的房间、存档里的重复
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function makeRoomCode(): string {
    let code: string;
    do {
        code = "";
        for (let i = 0; i < 5; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    } while (liveCodes.has(code) || store.has(code));
    return code;
}

export class GameRoom extends Room<{ state: RoomMeta }> {
    /** 电脑每一步之前等多少毫秒（太快了人看不清它走了什么）。测试里改成 0 */
    static botDelayMs = 800;
    // 5 个座位，再给断线的人留 5 个名额：断线的人在等重连的时候也占一个名额，
    // 房间满了会被自动锁上，锁上以后谁都加不进来，带令牌的人也不行
    maxClients = MAX_PLAYERS * 2;
    state = new RoomMeta();

    private game: GameState | null = null;
    /** 从开局到现在执行过的每一步 */
    private steps: LoggedStep[] = [];
    /** 座位令牌 → 现在坐在这个座位上的 sessionId。只存在服务器上，不同步给客户端 */
    private tokens = new Map<string, string>();
    /** 等着让电脑走下一步的计时器；没有在等是 null */
    private botTimer: Delayed | null = null;

    messages = {
        // 房主开始游戏
        start: validate(StartMessage, (client, msg, ctx) => {
            if (client.sessionId !== this.state.hostSessionId) return ctx.reject("not-host");
            if (this.state.phase !== "waiting") return ctx.reject("already-started");
            if (this.state.players.size < 2) return ctx.reject("need-2-players");

            // 等人的时候有人走了，座位号会有空当（比如 0、2）。引擎要求座位号是 0、1、2……，重新排一遍
            [...this.state.players.values()]
                .sort((a, b) => a.seat - b.seat)
                .forEach((player, i) => (player.seat = i));

            const base = SETUP_MODES[msg.setupMode];
            const setupMode: SetupMode = base.kind === "draft" && msg.reverse === true ? { ...base, order: "reverseSnake" } : base;
            const options = { playerCount: this.state.players.size, mapId: MAP_ID, setupMode, enhanced: msg.enhanced === true, diyBalance: msg.diyBalance === true };
            const seed = randomUUID();   // 种子随机生成，存进存档，重放时用同一个
            const game = createGame(options, seed);
            // 先存档，存成功了才算开局
            try {
                store.createGame(this.roomId, options, seed, this.savedSeats());
            } catch (e) {
                console.error(e);
                return ctx.reject("save-failed");
            }
            this.game = game;
            this.state.phase = "playing";
            this.syncMeta();
            this.broadcastSnapshot(null);
            this.scheduleBot();
            return { ok: true };
        }),

        // 玩家的指令。validate() 先用 zod 检查格式，格式不对直接拒绝，不会进到这里
        move: validate(MoveMessage, (client, msg, ctx) => {
            if (!this.game) return ctx.reject("not-started");

            const player = this.state.players.get(client.sessionId);
            if (!player) return ctx.reject("not-seated");

            // 版本号对不上：客户端是照着旧局面点的（比如手快点了两下）
            if (msg.version !== this.game.version) return ctx.reject("stale-version");

            const error = this.play(this.seatFor(player.seat), msg.move);
            if (error) return ctx.reject(error);
            return { version: this.game.version };
        }),

        // 撤销自己这一回合里走的最后一步（规则见引擎的 undo.ts）
        undo: validate(UndoMessage, (client, msg, ctx) => {
            if (!this.game) return ctx.reject("not-started");

            const player = this.state.players.get(client.sessionId);
            if (!player) return ctx.reject("not-seated");
            if (msg.version !== this.game.version) return ctx.reject("stale-version");

            const error = validateUndo(this.game, player.seat, this.steps.at(-1));
            if (error) return ctx.reject(error);

            // 先从存档里删掉最后一步，删成功了再用存档重放出撤销以后的局面
            try {
                store.removeLastMove(this.roomId, this.game.version);
            } catch (e) {
                console.error(e);
                return ctx.reject("save-failed");
            }
            const { state, steps } = replay(store.load(this.roomId)!);
            this.game = state;
            this.steps = steps;
            this.syncMeta();
            const undone: Undone = { state: toPublicState(state) };
            this.broadcast("undone", undone);
            this.scheduleBot();
            return { version: state.version };
        }),

        // 客户端加入、重连以后用它拿到现在的局面和全部日志
        sync: (): SyncReply => ({
            state: this.game ? toPublicState(this.game) : null,
            steps: this.steps,
        }),
    };

    onCreate(options: unknown) {
        const { resume, bot } = CreateOptions.parse(options ?? {});
        if (resume !== undefined) {
            this.resume(resume);
        } else {
            this.roomId = makeRoomCode();
            // 人机对战：电脑先坐在 1 号座位，创建的人进来坐 0 号
            if (bot === true) this.addBot(1);
        }
        liveCodes.add(this.roomId);
    }

    onDispose() {
        liveCodes.delete(this.roomId);
    }

    /**
     * 用存档把这一局建回来：局面用种子和指令重放；座位都在，所有人先算离线，
     * 每个座位先用一个假的 sessionId 占着，等这个人带着令牌回来（onJoin → takeOverSeat）
     */
    private resume(code: string) {
        if (liveCodes.has(code)) throw new Error("room-exists");   // 别人已经建回来了，直接加入就行
        const saved = store.load(code);
        if (saved === null) throw new Error("not-found");
        const { state, steps } = replay(saved);
        this.roomId = code;
        this.game = state;
        this.steps = steps;
        for (const seat of saved.seats) {
            if (seat.bot === true) {
                this.addBot(seat.seat);
                continue;
            }
            const player = new PlayerMeta();
            player.nickname = seat.nickname;
            player.seat = seat.seat;
            player.connected = false;
            const placeholder = `saved-seat-${seat.seat}`;
            this.state.players.set(placeholder, player);
            this.tokens.set(seat.seatToken, placeholder);
        }
        this.state.phase = "playing";
        this.syncMeta();
        this.scheduleBot();   // 轮到电脑的时候存的档：建回来以后电脑接着走
        console.log(`房间 ${code} 从存档重建：${saved.moves.length} 步`);
    }

    onJoin(client: Client, options: unknown) {
        const { nickname, seatToken } = JoinOptions.parse(options);  // 不合法会抛错，加入失败

        // 带着认识的令牌：回到原来的座位
        const oldSessionId = this.tokens.get(seatToken);
        if (oldSessionId !== undefined) {
            this.takeOverSeat(client, seatToken, oldSessionId);
            return;
        }

        // 新来的人只能在开局前坐下。抛出的错误信息前端会收到
        if (this.state.phase !== "waiting") throw new Error("game-started");
        if (this.state.players.size >= MAX_PLAYERS) throw new Error("room-full");
        // 人机对战的房间只能进一个人
        if (this.hasBot() && this.state.players.size >= 2) throw new Error("bot-room");

        const player = new PlayerMeta();
        player.nickname = nickname;
        player.seat = this.nextFreeSeat();
        this.state.players.set(client.sessionId, player);
        this.tokens.set(seatToken, client.sessionId);
        if (!this.state.hostSessionId) this.state.hostSessionId = client.sessionId;
        console.log(`${nickname} 加入房间 ${this.roomId}，座位 ${player.seat}`);
    }

    // 非主动断线（网络抖动、合上笔记本、刷新页面……）
    onDrop(client: Client, code: CloseCode) {
        const player = this.state.players.get(client.sessionId);
        if (player) player.connected = false;
        this.allowReconnection(client, RECONNECT_SECONDS).catch(() => { });
    }

    onReconnect(client: Client) {
        const player = this.state.players.get(client.sessionId);
        // 断线的这段时间里，座位已经被同一个令牌的新连接接走了：这个旧连接不要了
        if (!player) {
            client.leave(SEAT_TAKEN);
            return;
        }
        player.connected = true;
    }

    // 真正离开（主动离开，或者重连超时）
    onLeave(client: Client, code: CloseCode) {
        const player = this.state.players.get(client.sessionId);
        if (!player) return;   // 座位已经被同一个令牌的新连接接走了

        if (this.state.phase === "waiting") {
            // 开局前走了：让出座位，令牌作废
            this.state.players.delete(client.sessionId);
            for (const [token, sessionId] of this.tokens) {
                if (sessionId === client.sessionId) this.tokens.delete(token);
            }
            if (this.state.hostSessionId === client.sessionId) {
                // 房主走了，把房主交给剩下的第一个人（电脑不能当房主）
                const first = [...this.state.players.keys()].find((id) => id !== BOT_ID);
                this.state.hostSessionId = first ?? "";
            }
        } else {
            // 开局后：保留座位，等这个人凭令牌回来
            player.connected = false;
        }
    }

    /** 凭令牌回到座位：座位从旧的 sessionId 挪到新的 sessionId 名下 */
    private takeOverSeat(client: Client, seatToken: string, oldSessionId: string) {
        const old = this.state.players.get(oldSessionId)!;
        const player = new PlayerMeta();
        player.nickname = old.nickname;
        player.seat = old.seat;
        player.connected = true;
        this.state.players.delete(oldSessionId);
        this.state.players.set(client.sessionId, player);
        this.tokens.set(seatToken, client.sessionId);
        if (this.state.hostSessionId === oldSessionId) this.state.hostSessionId = client.sessionId;
        // 旧的连接还开着（比如另一个标签页开着同一个座位）：请它离开
        this.clients.getById(oldSessionId)?.leave(SEAT_TAKEN);
        console.log(`${player.nickname} 凭令牌回到房间 ${this.roomId}，座位 ${player.seat}`);
    }

    /** 存档用：每个座位上是谁、令牌是什么。电脑没有令牌，记一个 bot */
    private savedSeats(): SavedSeat[] {
        const seats: SavedSeat[] = [...this.tokens].map(([seatToken, sessionId]) => {
            const player = this.state.players.get(sessionId)!;
            return { seat: player.seat, nickname: player.nickname, seatToken };
        });
        const bot = this.state.players.get(BOT_ID);
        if (bot) seats.push({ seat: bot.seat, nickname: bot.nickname, seatToken: "", bot: true });
        return seats;
    }

    private nextFreeSeat(): number {
        const taken = new Set([...this.state.players.values()].map((p) => p.seat));
        let seat = 0;
        while (taken.has(seat)) seat++;
        return seat;
    }

    /** 把局面里大家都要看的几样同步到 RoomMeta */
    private syncMeta() {
        if (!this.game) return;
        this.state.version = this.game.version;
        // 现在该谁操作：有人在做决定就是他，否则是正在行动的人；都没有是 -1
        this.state.activeSeat = this.game.pending[0]?.seat ?? this.game.turn?.seat ?? -1;
        if (this.game.phase === "ended") this.state.phase = "ended";
    }

    // ---------- 走一步（人和电脑都从这里走） ----------

    /**
     * seat 走一步 move：引擎检查、执行，存档，广播。走不了返回拒绝原因，什么都不变。
     * 走完如果轮到电脑了，排上电脑的下一步
     */
    private play(seat: Seat, move: Move): RuleError | "save-failed" | null {
        const game = this.game!;
        const error = validateMove(game, seat, move);
        if (error) return error;

        const { state, events } = applyMove(game, seat, move);
        // 先存档，存成功了这一步才算数；存不了就当没发生过
        try {
            store.appendMove(this.roomId, state.version, seat, move);
        } catch (e) {
            console.error(e);
            return "save-failed";
        }
        const step: LoggedStep = { seat, move, events };
        this.game = state;
        this.steps.push(step);
        this.syncMeta();
        this.broadcastSnapshot(step);
        this.scheduleBot();
        return null;
    }

    // ---------- 电脑玩家（人机对战） ----------

    /** 电脑坐到 seat 号座位上。电脑一直算在线，没有令牌 */
    private addBot(seat: Seat) {
        const bot = new PlayerMeta();
        bot.nickname = BOT_NAME;
        bot.seat = seat;
        bot.bot = true;
        this.state.players.set(BOT_ID, bot);
    }

    private hasBot(): boolean {
        return this.state.players.has(BOT_ID);
    }

    /**
     * 人发来的指令替哪个座位走：
     * 开局摆放（初始工坊、奥马尔的塔、僧侣的大学）轮到电脑时，由人替电脑放；别的时候就是人自己的座位
     */
    private seatFor(seat: Seat): Seat {
        const bot = this.state.players.get(BOT_ID);
        if (bot && this.game && isSetupPlacement(this.game) && this.game.pending[0].seat === bot.seat) return bot.seat;
        return seat;
    }

    /**
     * 局面变了以后调用：现在轮到电脑（而且不是要人替它摆放的决定），就过一会儿让电脑走一步。
     * 先取消还没走的那一步：撤销以后局面变了，要重新看轮到谁
     */
    private scheduleBot() {
        this.botTimer?.clear();
        this.botTimer = null;
        const bot = this.state.players.get(BOT_ID);
        if (!bot || !this.game || this.game.phase === "ended") return;
        if (this.state.activeSeat !== bot.seat || isSetupPlacement(this.game)) return;
        this.botTimer = this.clock.setTimeout(() => this.botMove(bot.seat), GameRoom.botDelayMs);
    }

    /** 电脑走一步：从能走的指令里随机挑一条（引擎的 pickRandomMove） */
    private botMove(seat: Seat) {
        this.botTimer = null;
        const moves = getLegalMoves(this.game!, seat);
        if (moves.length === 0) {
            console.error(`房间 ${this.roomId}：轮到电脑，可是没有能走的指令`);
            return;
        }
        const error = this.play(seat, pickRandomMove(this.game!, moves));
        // 存档失败：过一会儿再试一次；引擎不认（不应该发生）：打出来，不再试
        if (error === "save-failed") this.scheduleBot();
        else if (error) console.error(`房间 ${this.roomId}：电脑走的一步被拒绝了：${error}`);
    }

    private broadcastSnapshot(step: LoggedStep | null) {
        if (!this.game) return;
        // toPublicState：去掉不该让客户端知道的（随机数状态）
        const snapshot: Snapshot = { state: toPublicState(this.game), step };
        this.broadcast("snapshot", snapshot);
    }
}