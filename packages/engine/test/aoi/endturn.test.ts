import { describe, it, expect } from "vitest";
import {
    applyEndTurn, applyLeech, applyMove, applyUpgrade, checkFreeAction, gainPower, leechAmounts, nextSeat,
    validateEndTurn, validateLeech, validateMove, type GameState, type PowerBowls,
} from "../../src/aoi/index.ts";
import { readyGame, seatOf, turnOf, withPlayer, withStructure } from "./fixtures.ts";

const base = readyGame();
const plains = seatOf(base, "plains");
const swamp = seatOf(base, "swamp");
const forest = seatOf(base, "forest");
const game = withPlayer(turnOf(base, plains), plains, { tools: 10, coins: 20 });

/** 平原玩家把 C6 工坊升级成行会，然后结束回合 */
function upgradeAndEnd(state: GameState) {
    return applyEndTurn(applyUpgrade(state, plains, "C6", "guild").state, plains);
}

describe("nextSeat：下一个是谁", () => {
    const [first, second, third] = game.turnOrder;
    it("行动顺序里的下一个人，最后一个人之后回到第一个人", () => {
        expect(nextSeat(game, first)).toBe(second);
        expect(nextSeat(game, third)).toBe(first);
    });
    it("跳过已经 pass 的人", () => {
        expect(nextSeat(withPlayer(game, second, { passed: true }), first)).toBe(third);
    });
    it("其他人都 pass 了：还是自己，接着行动", () => {
        const others = withPlayer(withPlayer(game, second, { passed: true }), third, { passed: true });
        expect(nextSeat(others, first)).toBe(first);
    });
    it("所有人都 pass 了：返回 null", () => {
        let allPassed = game;
        for (const s of game.turnOrder) allPassed = withPlayer(allPassed, s, { passed: true });
        expect(nextSeat(allPassed, first)).toBeNull();
    });
});

describe("结束回合", () => {
    it("还没做主行动：main-action-missing", () => {
        expect(validateEndTurn(game, plains)).toBe("main-action-missing");
    });
    it("做过主行动：可以结束；轮到行动顺序里的下一个人", () => {
        const done = applyUpgrade(game, plains, "E1", "guild").state; // E1 旁边没人，没有吸能
        expect(validateEndTurn(done, plains)).toBeNull();
        const { state, events } = applyEndTurn(done, plains);
        const next = nextSeat(game, plains)!;
        expect(state.turn).toEqual({ seat: next, mainActionDone: false, builtHexes: [] });
        expect(events).toEqual([{ type: "turn", seat: next }]);
    });
});

describe("吸能：算能量", () => {
    it("C6 旁边：沼泽玩家的 C7 工坊（1）、森林玩家的 B6 工坊（1）", () => {
        const amounts = leechAmounts(game, plains, "C6");
        expect(amounts.map((a) => a.power)).toEqual([1, 1]);
        expect(amounts.map((a) => a.seat).sort()).toEqual([swamp, forest].sort());
    });
    it("按行动顺序排：从建造者的下一位开始", () => {
        const t = game.turnOrder;
        const order = [1, 2].map((i) => t[(t.indexOf(plains) + i) % 3]);
        expect(leechAmounts(game, plains, "C6").map((a) => a.seat)).toEqual(order);
    });
    it("别人的建筑越大，能量越多；建造者自己的建筑不算", () => {
        const g = withStructure(withStructure(game, "C7", swamp, "guild"), "D5", plains, "workshop");
        const amounts = leechAmounts(g, plains, "C6");
        expect(amounts.find((a) => a.seat === swamp)!.power).toBe(2);
        expect(amounts.some((a) => a.seat === plains)).toBe(false);
    });
});

describe("吸能：回合结束时发起", () => {
    it("只能拿 1 点的（不用付分）：自动接受，不排队", () => {
        const before = game.players[swamp].power;
        const { state, events } = upgradeAndEnd(game);
        expect(state.pending).toEqual([]);
        expect(state.players[swamp].power).toEqual(gainPower(before, 1).bowls);
        expect(events.filter((e) => e.type === "leech")).toHaveLength(2);
    });
    it("能拿 2 点的：排进待决策队列，拿 2 点付 1 分", () => {
        const g = withStructure(game, "C7", swamp, "guild");
        const { state } = upgradeAndEnd(g);
        expect(state.pending).toEqual([
            { id: `leech-${g.version}-C6-${swamp}`, seat: swamp, kind: "leech", from: plains, power: 2, vpCost: 1 },
        ]);
    });
    it("有人还没回应吸能，下一个人不能行动", () => {
        const { state } = upgradeAndEnd(withStructure(game, "C7", swamp, "guild"));
        expect(checkFreeAction(state, state.turn!.seat)).toBe("decision-pending");
    });
    it("碗里装不下全部能量：能拿多少拿多少，按实际拿到的付分", () => {
        const g = withPlayer(withStructure(game, "C7", swamp, "guild"), swamp, { power: [0, 1, 11] });
        const { state } = upgradeAndEnd(g);
        expect(state.pending).toEqual([]); // 只能拿 1 点，自动接受
        expect(state.players[swamp].power).toEqual([0, 0, 12]);
    });
    it("一点都装不下：不发起", () => {
        const g = withPlayer(withStructure(game, "C7", swamp, "guild"), swamp, { power: [0, 0, 12] });
        const { events } = upgradeAndEnd(g);
        expect(events.some((e) => e.type === "leech" && e.seat === swamp)).toBe(false);
    });
});

describe("吸能：回应", () => {
    const { state } = upgradeAndEnd(withStructure(game, "C7", swamp, "guild"));

    it("只有被问的人能回应", () => {
        expect(validateLeech(state, swamp)).toBeNull();
        expect(validateLeech(state, forest)).toBe("not-your-decision");
    });
    it("接受：拿 2 点能量，付 1 分", () => {
        const before = state.players[swamp];
        const { state: after, events } = applyLeech(state, swamp, true);
        expect(after.players[swamp].vp).toBe(before.vp - 1);
        expect(after.players[swamp].power).toEqual(gainPower(before.power, 2).bowls);
        expect(after.pending).toEqual([]);
        expect(events).toEqual([{ type: "leech", seat: swamp, from: plains, power: 2, vpCost: 1, accepted: true }]);
    });
    it("不要：什么都不变，决策移出队列", () => {
        const { state: after } = applyLeech(state, swamp, false);
        expect(after.players[swamp]).toEqual(state.players[swamp]);
        expect(after.pending).toEqual([]);
    });
});

describe("吸能：每次建造、每次升级各算一次（规则书）", () => {
    // 沼泽的 C7 是行会（能量 2），挨着 C6 和 D6。平原这一回合在 D6 先建了工坊，又把它升成了行会（城市规划师组城时的免费升级）
    const twice = (power: PowerBowls, vp = 20): GameState => {
        const g = withStructure(withStructure(game, "C7", swamp, "guild"), "D6", plains, "guild");
        return { ...withPlayer(g, swamp, { power, vp }), turn: { seat: plains, mainActionDone: true, builtHexes: ["D6", "D6"] } };
    };
    const first = (g: GameState) => `leech-${g.version}-D6-${swamp}`;
    const accept = (state: GameState, id: string) => {
        expect(validateMove(state, swamp, { t: "decide", id, choice: { kind: "leech", accept: true } })).toBeNull();
        return applyMove(state, swamp, { t: "decide", id, choice: { kind: "leech", accept: true } });
    };
    const leeches = (state: GameState) => state.pending.filter((d) => d.kind === "leech").map((d) => [d.id, d.power, d.vpCost]);

    it("同一格先建后升：邻居被问两次，点数看邻居自己的建筑（都是 2 点），决策编号不重复", () => {
        const g = twice([3, 9, 0]);
        const { state } = applyEndTurn(g, plains);
        expect(leeches(state)).toEqual([[first(g), 2, 1], [`${first(g)}-2`, 2, 1]]);
        expect(new Set(state.pending.map((d) => d.id)).size).toBe(state.pending.length);
    });
    it("两次都接受、碗够装：一共拿 4 点、付 2 分；先回应哪个都行", () => {
        const g = twice([3, 9, 0]);
        const asked = applyEndTurn(g, plains).state;
        const one = accept(asked, `${first(g)}-2`).state; // 先回应第 2 个
        expect(leeches(one)).toEqual([[first(g), 2, 1]]);
        const two = accept(one, first(g)).state;
        expect(two.pending).toEqual([]);
        expect(two.players[swamp].power).toEqual(gainPower([3, 9, 0], 4).bowls);
        expect(two.players[swamp].vp).toBe(18);
    });
    it("第 2 次按第 1 次拿完以后的碗算：碗里只能再走 3 点，第 1 次拿 2 点付 1 分，第 2 次只剩 1 点、不用付分，直接给", () => {
        const g = twice([1, 1, 10]);
        const { state, events } = accept(applyEndTurn(g, plains).state, first(g));
        expect(state.pending).toEqual([]);
        expect(state.players[swamp].power).toEqual([0, 0, 12]);
        expect(state.players[swamp].vp).toBe(19); // 以前是 18：第 2 次只拿到 1 点也扣了 1 分
        expect(events.filter((e) => e.type === "leech")).toEqual([
            { type: "leech", seat: swamp, from: plains, power: 2, vpCost: 1, accepted: true },
            { type: "leech", seat: swamp, from: plains, power: 1, vpCost: 0, accepted: true },
        ]);
    });
    it("第 1 次拿完碗就满了：第 2 次不再问", () => {
        const g = twice([1, 0, 11]);
        const { state } = accept(applyEndTurn(g, plains).state, first(g));
        expect(state.pending).toEqual([]);
        expect(state.players[swamp].power).toEqual([0, 0, 12]);
        expect(state.players[swamp].vp).toBe(19);
    });
    it("第 1 次不要：第 2 次不变", () => {
        const g = twice([1, 1, 10]);
        const asked = applyEndTurn(g, plains).state;
        const { state } = applyMove(asked, swamp, { t: "decide", id: first(g), choice: { kind: "leech", accept: false } });
        expect(leeches(state)).toEqual([[`${first(g)}-2`, 2, 1]]);
        expect(state.players[swamp]).toEqual(asked.players[swamp]);
    });
    it("分数只够付一次：第 1 次付掉 1 分，第 2 次只能拿 1 点（不用付分），直接给", () => {
        const g = twice([3, 9, 0], 1);
        const { state } = accept(applyEndTurn(g, plains).state, first(g));
        expect(state.pending).toEqual([]);
        expect(state.players[swamp].vp).toBe(0);
        expect(state.players[swamp].power).toEqual(gainPower([3, 9, 0], 3).bowls);
    });
    it("不同的两格也一样：后回应的那个按拿完以后的碗重新算", () => {
        // C6 和 D6 都挨着沼泽的行会 C7；碗里只能再走 3 点
        const g: GameState = { ...twice([1, 1, 10]), turn: { seat: plains, mainActionDone: true, builtHexes: ["C6", "D6"] } };
        const asked = applyEndTurn(g, plains).state;
        const c6 = `leech-${g.version}-C6-${swamp}`;
        expect(leeches(asked)).toEqual([[c6, 2, 1], [first(g), 2, 1]]);
        const { state } = accept(asked, c6); // 拿 2 点付 1 分；D6 那个只剩 1 点，直接给
        expect(state.pending).toEqual([]);
        expect(state.players[swamp].power).toEqual([0, 0, 12]);
        expect(state.players[swamp].vp).toBe(19);
    });
    it("后面的格子只给 1 点（直接给）：前面还没回应的那个跟着重新算", () => {
        // C6 挨着沼泽的行会 C7（2 点，要问）；E1 挨着沼泽在 E2 的工坊（1 点，直接给）
        const base2 = withStructure(twice([1, 0, 11]), "E2", swamp, "workshop");
        const g: GameState = { ...base2, turn: { seat: plains, mainActionDone: true, builtHexes: ["C6", "E1"] } };
        const { state, events } = applyEndTurn(g, plains);
        // 碗里只能再走 2 点：E1 直接给了 1 点以后，C6 那个只剩 1 点、不用付分，也直接给
        expect(state.pending).toEqual([]);
        expect(state.players[swamp].power).toEqual([0, 0, 12]);
        expect(state.players[swamp].vp).toBe(20);
        expect(events.filter((e) => e.type === "leech" && e.seat === swamp)).toHaveLength(2);
    });
});

describe("吸能：谁相邻按建造、升级那一刻的桥算", () => {
    // 平原在 D8 有一座工坊；沼泽的 C7 在河对面（C7—D8 之间能架桥），不架桥就不相邻
    const start = withStructure(game, "D8", plains, "workshop");
    const upgrade = (state: GameState) => applyMove(state, plains, { t: "upgrade", hex: "D8", to: "guild" }).state;
    /** 平原得到一次免费建桥（就像宫殿板块 15 的奖励），建在 C7—D8 */
    const bridge = (state: GameState) => {
        const asked: GameState = { ...state, pending: [{ id: "b", seat: plains, kind: "bridge" }] };
        expect(validateMove(asked, plains, { t: "decide", id: "b", choice: { kind: "bridge", a: "D8", b: "C7" } })).toBeNull();
        return applyMove(asked, plains, { t: "decide", id: "b", choice: { kind: "bridge", a: "D8", b: "C7" } }).state;
    };
    const swampLeech = (state: GameState) => applyMove(state, plains, { t: "endTurn" }).events.filter((e) => e.type === "leech" && e.seat === swamp);

    it("不架桥：D8 升级，河对面的沼泽吸不到", () => {
        expect(leechAmounts(start, plains, "D8").some((a) => a.seat === swamp)).toBe(false);
        expect(swampLeech(upgrade(start))).toEqual([]);
    });
    it("先升级、同一回合再架桥：升级那一刻还不相邻，沼泽吸不到（以前回合结束时按有桥算，会被问）", () => {
        const done = bridge(upgrade(start));
        expect(done.turn).toMatchObject({ builtHexes: ["D8"], builtBridges: [0] });
        expect(done.bridges).toHaveLength(1);
        expect(leechAmounts(done, plains, "D8").some((a) => a.seat === swamp)).toBe(true); // 现在是相邻的
        expect(swampLeech(done)).toEqual([]);
    });
    it("先架桥、再升级：升级时已经相邻，沼泽照常吸 1 点", () => {
        const done = upgrade(bridge(start));
        expect(done.turn).toMatchObject({ builtHexes: ["D8"], builtBridges: [1] });
        expect(swampLeech(done)).toEqual([{ type: "leech", seat: swamp, from: plains, power: 1, vpCost: 0, accepted: true }]);
    });
    it("手摆的局面没有 builtBridges：按回合结束时所有的桥算", () => {
        const done = bridge(upgrade(start));
        const bare: GameState = { ...done, turn: { seat: plains, mainActionDone: true, builtHexes: ["D8"] } };
        expect(swampLeech(bare)).toHaveLength(1);
    });
});
