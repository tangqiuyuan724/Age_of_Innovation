import { describe, it, expect } from "vitest";
import {
    ALL_INNOVATION_IDS, INNOVATIONS, INNOVATION_IDS, PLANNING_DISPLAYS, PLANNING_IDS, createGame, innovationCosts, layInnovations,
    type BookColor, type SetupOptions,
} from "../../src/aoi/index.ts";

/** 一格要付几本书（指定颜色的加上任选的） */
function total(books: Partial<Record<BookColor, number>>): number {
    return Object.values(books).reduce((sum, n) => sum + n, 0);
}

describe("数据", () => {
    it("18 种，不重复；效果表里每种都有（加上扩展的 3 种），编号和键一样", () => {
        expect(new Set(INNOVATION_IDS).size).toBe(18);
        expect(Object.keys(INNOVATIONS).sort()).toEqual([...ALL_INNOVATION_IDS].sort());
        for (const id of INNOVATION_IDS) expect(INNOVATIONS[id].id).toBe(id);
    });
    it("6 种给中立建筑，形状各不一样", () => {
        const neutral = INNOVATION_IDS.map((id) => INNOVATIONS[id].neutral).filter((s) => s !== undefined);
        expect(neutral.sort()).toEqual(["guild", "monument", "palace", "school", "university", "workshop"]);
    });
    it("规划板放创新板块的 3 格：一般第 2、3 块另付 1、2 本书；荒地第 2 块不用付", () => {
        for (const id of PLANNING_IDS) {
            expect(PLANNING_DISPLAYS[id].innovationBooks).toEqual(id === "wasteland" ? [0, 0, 2] : [0, 1, 2]);
        }
    });
});

describe("展示区的格子", () => {
    it("2 / 3 / 4 / 5 人：6 / 8 / 10 / 12 格", () => {
        expect([2, 3, 4, 5].map((n) => innovationCosts(n).length)).toEqual([6, 8, 10, 12]);
    });
    it("每一格都是 5 本书", () => {
        for (const n of [2, 3, 4, 5]) for (const books of innovationCosts(n)) expect(total(books)).toBe(5);
    });
    it("3 人：每门学科一列 2 格，这门学科 2 本 + 任选 3 本", () => {
        const costs = innovationCosts(3);
        expect(costs.slice(0, 2)).toEqual(Array(2).fill({ banking: 2, gray: 3 }));
        expect(costs.slice(6)).toEqual(Array(2).fill({ medicine: 2, gray: 3 }));
    });
    it("2 / 4 / 5 人：每列 1 / 2 / 3 格", () => {
        const column = (n: number) => innovationCosts(n).filter((books) => books.gray === 3 && books.law === 2);
        expect([2, 4, 5].map((n) => column(n).length)).toEqual([1, 2, 3]);
        expect(innovationCosts(5).slice(0, 3)).toEqual(Array(3).fill({ banking: 2, gray: 3 }));
    });
    it("2、4 人：最上面两格跨两列", () => {
        for (const n of [2, 4]) {
            expect(innovationCosts(n).slice(0, 2)).toEqual([
                { banking: 2, law: 2, gray: 1 },
                { engineering: 2, medicine: 2, gray: 1 },
            ]);
            expect(innovationCosts(n).slice(2).every((books) => books.gray === 3)).toBe(true);
        }
    });
    it("3、5 人：没有跨列的格子", () => {
        for (const n of [3, 5]) {
            expect(innovationCosts(n).every((books) => books.gray === 3)).toBe(true);
        }
    });
    it("layInnovations：洗好的板块按顺序放进每一格，都还没人拿", () => {
        const order = [...INNOVATION_IDS].reverse();
        const spaces = layInnovations(order, 2);
        expect(spaces.map((s) => s.tile)).toEqual(order.slice(0, 6));
        expect(spaces.map((s) => s.books)).toEqual(innovationCosts(2));
        expect(spaces.every((s) => s.takenBy === null)).toBe(true);
    });
});

describe("开局摆放", () => {
    const options = (n: number): SetupOptions => ({ playerCount: n, mapId: "aoi-base", setupMode: { kind: "sets" } });

    it("按人数摆，板块不重复", () => {
        for (const n of [2, 3, 4, 5]) {
            const display = createGame(options(n), "innov").board.innovationDisplay;
            expect(display).toHaveLength(innovationCosts(n).length);
            expect(new Set(display.map((s) => s.tile)).size).toBe(display.length);
        }
    });
    it("同一个 seed 摆法一样，换一个 seed 摆法不一样", () => {
        const display = createGame(options(3), "m14").board.innovationDisplay;
        expect(createGame(options(3), "m14").board.innovationDisplay).toEqual(display);
        expect(createGame(options(3), "another").board.innovationDisplay).not.toEqual(display);
    });
});