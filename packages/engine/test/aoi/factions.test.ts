// 派系数据表、"派系强化包"和"DIY 平衡"两个开关、开局资源
import { describe, it, expect } from "vitest";
import {
    DIY_FACTIONS, ENHANCED_FACTIONS, FACTIONS, FACTION_IDS, applyPickSet, createGame, createPlayer, factionDef, factionOf, gainPower, startSciencePower,
    type FactionId, type GameState,
} from "../../src/aoi/index.ts";
import { readyGame } from "./fixtures.ts";

/** 用 faction 这个派系、平原规划板建一个玩家 */
const player = (faction: FactionId, diy = false) => createPlayer(0, { planning: "plains", faction, bonusTile: "coins6" }, { diyBalance: diy });
/** 对照：发明家开局不加资源 */
const plain = player("inventors");

describe("数据表", () => {
    it("12 个派系都有，编号和键一样", () => {
        expect(FACTION_IDS).toHaveLength(12);
        for (const id of FACTION_IDS) expect(FACTIONS[id].id).toBe(id);
    });
    it("DIY 平衡版改了 10 个派系，发明家、哲学家没改", () => {
        expect(Object.keys(DIY_FACTIONS).sort()).toEqual(
            FACTION_IDS.filter((id) => id !== "inventors" && id !== "philosophers").sort(),
        );
    });
    it("派系强化包改了魔术师、航海家、鼹鼠", () => {
        expect(Object.keys(ENHANCED_FACTIONS).sort()).toEqual(["illusionists", "moles", "navigators"]);
    });
    it("factionDef：两个开关都不开就是官方版；开了 DIY，没改的项照旧", () => {
        expect(factionDef("goblins")).toBe(FACTIONS.goblins);
        expect(factionDef("goblins", { enhanced: false, diyBalance: false })).toBe(FACTIONS.goblins);
        const diy = factionDef("goblins", { diyBalance: true });
        expect(diy.perSpade).toEqual({ coins: 2, power: 1 });
        expect(diy.start).toEqual({ tools: 1 });
        expect(factionDef("philosophers", { diyBalance: true })).toEqual(FACTIONS.philosophers);
    });
    const vp = (def: ReturnType<typeof factionDef>) => [2, 3, 4, 5].map((n) => def.powerAction!.vp[n]);
    const tunnelVp = (def: ReturnType<typeof factionDef>) => [2, 3, 4, 5].map((n) => def.tunnel!.vp[n]);
    it("官方版：魔术师 2~4 人 3 分、5 人 4 分；鼹鼠挖隧道 4 分；航海家河边工坊 2 分", () => {
        expect(vp(FACTIONS.illusionists)).toEqual([3, 3, 3, 4]);
        expect(tunnelVp(FACTIONS.moles)).toEqual([4, 4, 4, 4]);
        expect(FACTIONS.navigators.riverWorkshop).toEqual({ vp: 2 });
    });
    it("派系强化包：魔术师 2、3 人 1 分，4、5 人 2 分；鼹鼠 2 + 人数分；航海家多 1 金币", () => {
        const on = { enhanced: true };
        expect(vp(factionDef("illusionists", on))).toEqual([1, 1, 2, 2]);
        expect(tunnelVp(factionDef("moles", on))).toEqual([4, 5, 6, 7]);
        expect(factionDef("navigators", on).riverWorkshop).toEqual({ vp: 2, coins: 1 });
        expect(factionDef("goblins", on)).toEqual(FACTIONS.goblins);
    });
    it("DIY：魔术师都是 2 分，鼹鼠都是 4 分再前进 1 级；和强化包一起开时 DIY 说了算", () => {
        for (const enhanced of [false, true]) {
            const rules = { enhanced, diyBalance: true };
            expect(vp(factionDef("illusionists", rules))).toEqual([2, 2, 2, 2]);
            expect(factionDef("moles", rules).tunnel).toEqual({ tools: 1, vp: { 2: 4, 3: 4, 4: 4, 5: 4 }, levels: 1 });
        }
        // DIY 航海家的派系板上，河边工坊也是 2 分 1 金币（不开强化包也是）
        expect(factionDef("navigators", { diyBalance: true }).riverWorkshop).toEqual({ vp: 2, coins: 1 });
    });
    it("factionOf 看这局开没开两个开关", () => {
        const game = readyGame();
        const diy: GameState = { ...game, options: { ...game.options, diyBalance: true } };
        const seat = game.players.findIndex((p) => p.faction === "blessed");
        expect(factionOf(game, seat).scienceBonusLevels).toBe(3);
        expect(factionOf(diy, seat).scienceBonusLevels).toBe(4);
        const illusionists = { ...game, players: game.players.map((p, i) => (i === seat ? { ...p, faction: "illusionists" as const } : p)) };
        const enhanced: GameState = { ...illusionists, options: { ...illusionists.options, enhanced: true } };
        expect(factionOf(illusionists, seat).powerAction!.vp[game.players.length]).toBe(3);
        expect(factionOf(enhanced, seat).powerAction!.vp[game.players.length]).toBe(1);
    });
});

describe("开局资源", () => {
    it("圣者：官方四门学科各 1 级，DIY 各 2 级", () => {
        expect(player("blessed").science).toEqual({ banking: 1, law: 1, engineering: 1, medicine: 1 });
        expect(player("blessed", true).science).toEqual({ banking: 2, law: 2, engineering: 2, medicine: 2 });
    });
    it("航海家：官方法律 3 级，经过 3 级的能量格拿 1 能量（强化包一样）；DIY 法律 2 级、1 学者，没有能量", () => {
        expect(player("navigators").science.law).toBe(3);
        expect(player("navigators").power).toEqual(gainPower(plain.power, 1).bowls);
        const enhanced = createPlayer(0, { planning: "plains", faction: "navigators", bonusTile: "coins6" }, { enhanced: true });
        expect(enhanced.power).toEqual(gainPower(plain.power, 1).bowls);
        expect(player("navigators", true).power).toEqual(plain.power);
        expect(player("navigators").scholars).toBe(plain.scholars);
        const diy = player("navigators", true);
        expect(diy.science.law).toBe(2);
        expect(diy.scholars).toBe(plain.scholars + 1);
        expect(diy.scholarsInSupply).toBe(plain.scholarsInSupply - 1);
    });
    it("开局学科等级按规划板 + 派系一起算：森林规划板四门各 +1，DIY 圣者四门都到 3 级，拿 4 能量", () => {
        const blessed = createPlayer(0, { planning: "forest", faction: "blessed", bonusTile: "coins6" }, { diyBalance: true });
        const inventors = createPlayer(0, { planning: "forest", faction: "inventors", bonusTile: "coins6" }, { diyBalance: true });
        expect(blessed.science).toEqual({ banking: 3, law: 3, engineering: 3, medicine: 3 });
        expect(blessed.power).toEqual(gainPower(inventors.power, 4).bowls);
        expect(startSciencePower({ banking: 5, law: 7, engineering: 0, medicine: 2 })).toBe(3 + 5);
    });
    it("蜥蜴：DIY 多 1 工具", () => {
        expect(player("lizards").tools).toBe(plain.tools);
        expect(player("lizards", true).tools).toBe(plain.tools + 1);
    });
    it("猫人族：DIY 开局手上有 1 个附楼", () => {
        expect(player("felines").annexes).toBe(0);
        expect(player("felines", true).annexes).toBe(1);
    });
    it("僧侣：官方法律 1 级；DIY 不加等级，改成开局自己选 1 级", () => {
        expect(player("monks").science.law).toBe(1);
        expect(player("monks", true).science.law).toBe(0);
        expect(factionDef("monks", { diyBalance: true }).scienceChoices).toBe(1);
    });
    it("createGame 带上 diyBalance：选完组合以后，用 DIY 版建立玩家", () => {
        const base = createGame({ playerCount: 2, mapId: "aoi-base", setupMode: { kind: "sets" }, diyBalance: true }, "m14");
        const sets = base.board.setupSets.map((s, i) => (i === 0 ? { ...s, faction: "blessed" as const } : s));
        let state: GameState = { ...base, board: { ...base.board, setupSets: sets } };
        state = applyPickSet(state, state.pending[0].seat, 0);
        state = applyPickSet(state, state.pending[0].seat, 1);
        const blessed = state.players.find((p) => p.faction === "blessed")!;
        expect(blessed.science).toEqual(createPlayer(blessed.seat, sets[0], { diyBalance: true }).science);
        expect(blessed.science).not.toEqual(createPlayer(blessed.seat, sets[0]).science);
    });
});
