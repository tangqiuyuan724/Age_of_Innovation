// 管理页的两个接口（src/admin.ts）：对局列表、单局存档。
// 测试时存档在内存里（store.ts），直接往里写几局，再像浏览器一样用 HTTP 去要
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { ColyseusTestServer, boot } from "@colyseus/testing";
import { applyMove, createGame, getLegalMoves, pickRandomMove, type GameState, type Move, type Seat, type SetupOptions } from "@aoi/engine/aoi";
import appConfig from "../src/app.config.js";
import type { AdminGame, AdminGameList } from "../src/admin.js";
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
    let colyseus: ColyseusTestServer;

    beforeAll(async () => {
        colyseus = await boot(appConfig);
        saveGame("ADMA1", 12);
        // 第 6 步是一条引擎不认的指令（相当于规则改过以后的旧存档）
        saveGame("ADMB2", 5, { seat: 0, move: { t: "endTurn" } });
    });
    afterAll(() => colyseus.shutdown());

    it("列表：每一局的座位、步数、重放结果，不带座位令牌", async () => {
        const { data } = await colyseus.http.get("/admin/games");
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
        const before = ((await colyseus.http.get("/admin/games")).data as AdminGameList).games.find((g) => g.code === "ADMA1")!;
        const saved = store.load("ADMA1")!;
        let state = createGame(saved.options, saved.seed);
        for (const { seat, move } of saved.moves) state = applyMove(state, seat, move).state;
        const seat = actingSeat(state);
        store.appendMove("ADMA1", 13, seat, pickRandomMove(state, getLegalMoves(state, seat)));

        const after = ((await colyseus.http.get("/admin/games")).data as AdminGameList).games.find((g) => g.code === "ADMA1")!;
        expect(after.steps).toBe(before.steps + 1);
        expect(after.lastMoveAt).not.toBeNull();
    });

    it("单局：开局设置、种子、每一步，不带座位令牌", async () => {
        const { data } = await colyseus.http.get("/admin/games/adma1");   // 小写也认
        const game = data as AdminGame;
        expect(game.code).toBe("ADMA1");
        expect(game.seed).toBe("admin-ADMA1");
        expect(game.moves.length).toBe(13);
        expect(JSON.stringify(game)).not.toContain("secret-");
    });

    it("没有这一局：404", async () => {
        await expect(colyseus.http.get("/admin/games/NOPE9")).rejects.toMatchObject({ statusCode: 404 });
    });
});
