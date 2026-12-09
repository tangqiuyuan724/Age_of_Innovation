// 两份记录比一比改了哪些地方（12-10）：修改记录里"改了"那一条下面的几句话。
import { describe, expect, it } from "vitest";
import { CHANGES_MAX, emptyRecord, recordChanges, type FactionRecord } from "../src/index.ts";

const base = (): FactionRecord => ({
    ...emptyRecord("沙漠商队"),
    art: { board: `${"3f".repeat(32)}.webp`, avatar: { x: 0.5, y: 0.5 } },
    start: { coins: 2 },
    startScience: { banking: 1 },
    abilities: [{ item: "perSpade", params: { gain: { coins: 2 } } }],
});

describe("修改记录：改了哪些地方", () => {
    it("什么都没变：空", () => {
        expect(recordChanges(base(), base())).toEqual([]);
    });

    it("名字、图、开局几项、开局变体", () => {
        const after: FactionRecord = {
            ...base(), name: "绿洲商队", art: { board: `${"3f".repeat(32)}.webp`, avatar: { x: 0.2, y: 0.5 } },
            start: { coins: 3, tools: 1 }, startScience: {}, scienceChoices: 1, startAnnexes: 2, setup: "tower",
        };
        expect(recordChanges(base(), after)).toEqual([
            "名字：沙漠商队 → 绿洲商队",
            "挪了头像的位置",
            "开局多拿金币：2 → 3",
            "开局多拿工具：0 → 1",
            "开局银行：1 级 → 0 级",
            "开局任选学科：0 次 → 1 次",
            "开局附楼：0 个 → 2 个",
            "开局变体：没有 → 多放一座中立塔楼（奥马尔）",
        ]);
        expect(recordChanges(base(), { ...base(), art: null })).toEqual(["去掉了派系板图"]);
        expect(recordChanges({ ...base(), art: null }, base())).toEqual(["加了派系板图"]);
        expect(recordChanges(base(), { ...base(), art: { board: `${"4f".repeat(32)}.png`, avatar: { x: 0.5, y: 0.5 } } })).toEqual(["换了派系板图"]);
    });

    it("能力：加了、去掉了、数值改了", () => {
        const after: FactionRecord = {
            ...base(),
            abilities: [
                { item: "perSpade", params: { gain: { coins: 3, power: 1 } } },
                { item: "income", params: { gain: { tools: 1 } } },
            ],
        };
        const lines = recordChanges(base(), after);
        expect(lines).toHaveLength(2);
        expect(lines[0]).toMatch(/^改了「.+」：.*2 金币 → 3 金币 1 能量$/);
        expect(lines[1]).toBe("加了能力「每轮收入另外得到」");
        expect(recordChanges(after, base())[1]).toBe("去掉了能力「每轮收入另外得到」");
    });

    it("太多了：只列前几条，最后一句说还有几处", () => {
        const after: FactionRecord = { ...base(), name: "x", art: null, start: { coins: 9, tools: 2, scholars: 1, power: 3, books: 1 }, scienceChoices: 2, startAnnexes: 1 };
        const lines = recordChanges(base(), after);
        expect(lines).toHaveLength(CHANGES_MAX);
        expect(lines.at(-1)).toMatch(/^还有 \d+ 处$/);
    });
});
