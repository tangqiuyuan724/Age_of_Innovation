// 双人局：中立派系的学者、学科标记和区域计分板块
import { describe, it, expect } from "vitest";
import {
    AREA_SCORE_TILES, DISCIPLINES, LAST_ROUND, createGame, finalScores, neutralFaction, startRound, toPublicState, validateSendScholar,
    type GameState, type RoundScoreId, type SetupOptions,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, withPlayer } from "./fixtures.ts";

const TWO: SetupOptions = { playerCount: 2, mapId: "aoi-base", setupMode: { kind: "sets" } };

describe("中立派系的学科等级", () => {
    it("从 2 级开始，按第 1~5 轮的科学奖励走：板块上印着几个学科图标就走几级；第 6 轮的不算", () => {
        const rounds: RoundScoreId[] = [
            "workshopLaw",      // 每 3 级法律：法律 +3
            "guildMedicine",    // 每 4 级医学：医学 +4
            "schoolBanking",    // 每 1 级银行：银行 +1
            "bigMedicine",      // 每 2 级医学：医学 +2
            "spadeEngineering", // 每 1 级工程：工程 +1
            "cityEngineering",  // 第 6 轮，不算
        ];
        expect(neutralFaction(13, rounds)).toEqual({
            area: 13,
            science: { banking: 3, law: 5, engineering: 3, medicine: 8 },
        });
    });
});

describe("双人局开局", () => {
    const game = createGame(TWO, "two-1");

    it("抽了一块区域计分板块，中立派系的学科等级按这局的回合计分板块算好", () => {
        const neutral = game.board.neutral!;
        expect(AREA_SCORE_TILES).toContain(neutral.area);
        expect(neutral).toEqual(neutralFaction(neutral.area!, game.board.roundScores));
    });
    it("每门学科第 2 个学者格放着中立派系的学者", () => {
        for (const d of DISCIPLINES) expect(game.board.scholarSpaces[d]).toEqual([null, "neutral", null, null]);
    });
    it("区域计分板块是随机抽的，4 块都抽得到", () => {
        const areas = new Set(Array.from({ length: 40 }, (_, i) => createGame(TWO, `two-${i}`).board.neutral!.area));
        expect([...areas].sort()).toEqual([12, 13, 14, 15]);
    });
    it("3 人局没有中立派系，学者格都空着", () => {
        const three = createGame({ ...TWO, playerCount: 3 }, "two-1");
        expect(three.board.neutral).toBeNull();
        for (const d of DISCIPLINES) expect(three.board.scholarSpaces[d]).toEqual([null, null, null, null]);
    });
    it("玩家不能把学者派到中立派系的学者格", () => {
        const state = readyGame([0, 1]);
        const seat = state.turn!.seat;
        expect(validateSendScholar(state, seat, "law", 1)).toBe("space-occupied");
        expect(validateSendScholar(state, seat, "law", 2)).toBeNull();
    });
});

describe("区域计分板块第 6 轮才翻开", () => {
    const game = createGame(TWO, "two-1");
    const area = game.board.neutral!.area;
    /** 把游戏拨到第 round 轮刚开始（收入还没拿） */
    const atRound = (state: GameState, round: number): GameState => ({ ...state, round, phase: "income", turn: null });

    it("第 1~5 轮发给客户端的状态里看不到数字，学科等级照常看得到", () => {
        for (const state of [game, atRound(readyGame([0, 1]), 5)]) {
            const pub = toPublicState(state);
            expect(pub.board.neutral!.area).toBeNull();
            expect(pub.board.neutral!.science).toEqual(state.board.neutral!.science);
        }
        expect(game.board.neutral!.area).toBe(area); // 原来的状态没被改掉
    });
    it("第 6 轮看得到", () => {
        const state = atRound(readyGame([0, 1]), LAST_ROUND);
        expect(toPublicState(state).board.neutral).toEqual(state.board.neutral);
    });
    it("第 6 轮开始时有一条翻开板块的事件；第 5 轮没有", () => {
        const state = readyGame([0, 1]);
        const revealed = (round: number) => startRound(atRound(state, round)).events.filter((e) => e.type === "areaTileRevealed");
        expect(revealed(LAST_ROUND)).toEqual([{ type: "areaTileRevealed", area: state.board.neutral!.area }]);
        expect(revealed(5)).toEqual([]);
    });
    it("3 人局没有这条事件，发给客户端的 neutral 还是 null", () => {
        const state = atRound(readyGame(), LAST_ROUND);
        expect(startRound(state).events.some((e) => e.type === "areaTileRevealed")).toBe(false);
        expect(toPublicState(state).board.neutral).toBeNull();
    });
});

describe("终局计分：中立派系一起排名，但自己不得分", () => {
    const LEVELS0 = { banking: 0, law: 0, engineering: 0, medicine: 0 };
    const base = readyGame([0, 1]); // 平原、沼泽，各有 2 个离得很远的工坊：最大一片都是 1 座
    const plains = seatOf(base, "plains");
    const swamp = seatOf(base, "swamp");

    /** 中立派系区域 area、学科 neutral；两个人的学科等级是 plainsLevels、swampLevels */
    function scores(area: number, neutral: Partial<typeof LEVELS0>, plainsLevels: Partial<typeof LEVELS0>, swampLevels: Partial<typeof LEVELS0>) {
        let s: GameState = { ...base, board: { ...base.board, neutral: { area, science: { ...LEVELS0, ...neutral } } } };
        s = withPlayer(s, plains, { science: { ...LEVELS0, ...plainsLevels } });
        s = withPlayer(s, swamp, { science: { ...LEVELS0, ...swampLevels } });
        const all = finalScores(s);
        return { plains: all[plains].breakdown, swamp: all[swamp].breakdown, count: all.length };
    }

    it("只算两个玩家的分，不多出一份", () => {
        expect(scores(12, {}, {}, {}).count).toBe(2);
    });
    it("区域：中立派系 12 座拿走第 1 名，两个人各 1 座并列第 2、3 名，平分 12 + 6", () => {
        const s = scores(12, {}, {}, {});
        expect(s.plains.area).toBe(9);
        expect(s.swamp.area).toBe(9);
    });
    it("学科：平原 7 级第 1 名 8 分；沼泽和中立派系都是 5 级，并列第 2、3 名平分 4 + 2", () => {
        const s = scores(12, { law: 5 }, { law: 7 }, { law: 5 });
        expect(s.plains.science).toBe(8);
        expect(s.swamp.science).toBe(3);
    });
    it("学科：中立派系 9 级第 1 名，两个人只能拿第 2、3 名", () => {
        const s = scores(12, { medicine: 9 }, { medicine: 8 }, { medicine: 3 });
        expect(s.plains.science).toBe(4);
        expect(s.swamp.science).toBe(2);
    });
    it("学科：三方都是 8 级，平分 8 + 4 + 2，每人 4 分", () => {
        const s = scores(12, { engineering: 8 }, { engineering: 8 }, { engineering: 8 });
        expect(s.plains.science).toBe(4);
        expect(s.swamp.science).toBe(4);
    });
    it("学科：两个人都是 0 级，不参加排名，中立派系的等级不影响", () => {
        const s = scores(12, { banking: 3, law: 2, engineering: 2, medicine: 2 }, {}, {});
        expect(s.plains.science).toBe(0);
        expect(s.swamp.science).toBe(0);
    });
});