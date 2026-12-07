// 管理页的两个接口（src/admin.ts）：对局列表、单局存档。
// 测试时存档在内存里（store.ts），直接往里写几局，再像浏览器一样用 HTTP 去要。
//
// 不用 @colyseus/testing 的 boot()：它不管传什么端口都开在 2568，和 GameRoom.test.ts 同时跑（vitest 默认几个测试文件并行）
// 会撞端口，后开的那个启动失败。这两个接口只是普通的 express 路由，所以单独开一个只挂它们的小服务，端口让系统随便给
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import { applyMove, createGame, getLegalMoves, pickRandomMove, type GameState, type Move, type Seat, type SetupOptions } from "@aoi/engine/aoi";
import { adminRoutes, type AdminGame, type AdminGameList } from "../src/admin.js";
import { store } from "../src/rooms/store.js";

const actingSeat = (state: GameState): Seat => state.pending[0]?.seat ?? state.turn!.seat;

/** 存一局：开局，再随便走 steps 步（每一步都是引擎说能走的） */
function saveGame(code: string, steps: number, extraMove?: { seat: Seat; move: Move }) {
    const options: SetupOptions = { playerCount: 2, mapId: "aoi-small", setupMode: { kind: "sets" } };
    const seed = `admin-${code}`;
    store.createGame(code, options, seed, [
        { seat: 0, nickname: "Alice", seatToken: `secret-${code}-0`, host: true },
        { seat: 1, nickname: "电脑 1", seatToken: "", bot: true },
    ]);
    let state = createGame(options, seed);
    for (let i = 1; i <= steps; i++) {
        const seat = actingSeat(state);
        const move = pickRandomMove(state, getLegalMoves(state, seat));
        state = applyMove(state, seat, move).state;
        store.appendMove(code, i, seat, move);
    }
    if (extraMove) store.appendMove(code, steps + 1, extraMove.seat, extraMove.move);
}

describe("管理页接口", () => {
    let server: Server;
    let base = "";
    /** GET 一个地址，返回状态码和 JSON */
    const get = async (path: string) => {
        const res = await fetch(base + path);
        return { status: res.status, data: await res.json() as unknown };
    };

    beforeAll(async () => {
        const app = express();
        adminRoutes(app);
        server = await new Promise<Server>((resolve) => { const s = app.listen(0, () => resolve(s)); });
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        saveGame("ADMA1", 12);
        // 第 6 步是一条引擎不认的指令（相当于规则改过以后的旧存档）
        saveGame("ADMB2", 5, { seat: 0, move: { t: "endTurn" } });
    });
    afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

    it("列表：每一局的座位、步数、重放结果，不带座位令牌", async () => {
        const { data } = await get("/admin/games");
        const list = data as AdminGameList;
        const a = list.games.find((g) => g.code === "ADMA1")!;
        expect(a.steps).toBe(12);
        expect(a.seats).toEqual([{ seat: 0, nickname: "Alice", host: true }, { seat: 1, nickname: "电脑 1", bot: true }]);
        expect(a.outcome.status).toBe("playing");
        expect(a.createdAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
        expect(JSON.stringify(list)).not.toContain("secret-");

        const b = list.games.find((g) => g.code === "ADMB2")!;
        expect(b.outcome.status).toBe("broken");
        expect(b.outcome.brokenAt).toBe(6);
    });

    it("同一局多走了一步，列表里的结果跟着更新", async () => {
        const before = ((await get("/admin/games")).data as AdminGameList).games.find((g) => g.code === "ADMA1")!;
        const saved = store.load("ADMA1")!;
        let state = createGame(saved.options, saved.seed);
        for (const { seat, move } of saved.moves) state = applyMove(state, seat, move).state;
        const seat = actingSeat(state);
        store.appendMove("ADMA1", 13, seat, pickRandomMove(state, getLegalMoves(state, seat)));

        const after = ((await get("/admin/games")).data as AdminGameList).games.find((g) => g.code === "ADMA1")!;
        expect(after.steps).toBe(before.steps + 1);
        expect(after.lastMoveAt).not.toBeNull();
    });

    it("单局：开局设置、种子、每一步，不带座位令牌", async () => {
        const { data } = await get("/admin/games/adma1");   // 小写也认
        const game = data as AdminGame;
        expect(game.code).toBe("ADMA1");
        expect(game.seed).toBe("admin-ADMA1");
        expect(game.moves.length).toBe(13);
        expect(JSON.stringify(game)).not.toContain("secret-");
    });

    it("没有这一局：404", async () => {
        expect((await get("/admin/games/NOPE9")).status).toBe(404);
    });
});
