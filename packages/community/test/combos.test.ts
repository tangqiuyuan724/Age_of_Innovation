// 随机拼派系（M7-2）：清单里的能力官方从没这样拼过，拼在一起会不会把游戏弄坏？
// 用清单随机拼出一批派系（每个参数在最小、最大、中间里挑），每个都要过校验，再过准入测试（随机对局、不变量、存读、重放、开局配对）。
// "每一项都拉满"的派系、白板派系、专门摆出来的局面在 combos-max.test.ts（分成两个文件，两边可以同时跑）。
//
// 平常（npm test）拼 10 个；彻底版（npm run test:full）拼 50 个。拼的顺序是固定的，平常的 10 个就是彻底版的前 10 个。
//
// 这两份测试查出来三件事（见《改动说明-M7-2-1》和后面两份改动说明）：
//  1. "只放一座大学"的开局 + "建成宫殿或大学时给免费铲子"：开局放大学时没有人的回合，引擎建工坊会出错。
//     12-08 引擎统一改成"不在自己回合里拿到的铲子只能改造"（move.ts 的 terraformOnly），清单里原来的禁令去掉了。
//  2. 一局里没有人要放初始工坊时（比如 2 人局，两边都是"只放大学"或者熔岩族），引擎排出一个空的决策，局就卡住了。
//     引擎 setup.ts 的问题，12-08 修了。准入测试也加了"开局配对"（和每个别的派系各打一个 2 人局的开局），以后这类问题能自己查出来。
//  3. 同一回合在同一格先建工坊、再用"组城时免费升成行会"把它升级，回合结束时邻居的吸能决策编号重复。
//     官方的城市规划师也会碰到，是引擎吸能的问题。12-08 在 main 上照规则书改了（《改动说明-同一格先建后升的吸能》），合过来以后
//     拼派系时"免费升成行会""学校降成行会"也照常随机拼了；combos-max.test.ts 最后那条测试守着它。
import { afterAll, describe, expect, it } from "vitest";
import { clearFactions } from "@aoi/engine/aoi";
import { SETUP_VARIANTS, acceptFaction, recordId, registerRecord, validateRecord, type FactionRecord } from "../src/index.ts";
import { MODES, OPPONENTS, SWITCHES, build } from "./build.ts";
import { FULL, randomFrom } from "./helpers.ts";

afterAll(() => clearFactions());

/** 拼几个：平常 10 个，彻底版 50 个 */
const COUNT = FULL ? 50 : 10;

describe("随机拼出来的派系", () => {
    const random = randomFrom(20261208);
    const setups: FactionRecord["setup"][] = [null, null, ...SETUP_VARIANTS];
    for (let i = 0; i < COUNT; i++) {
        const density = 0.25 + 0.5 * random();
        const record = build(`随机${i + 1}`, setups[i % setups.length], random, "random", () => random() < density);
        const playerCount = 2 + (i % 4);
        const mode = MODES[i % MODES.length];
        const items = record.abilities.map((a) => a.item).join("、") || "没有能力";
        it(`第 ${i + 1} 个（${record.setup ?? "普通开局"}；${items}）：${playerCount} 人打一局`, () => {
            expect(validateRecord(record)).toEqual([]);
            const id = registerRecord(record);
            expect(id).toBe(recordId(record));
            const report = acceptFaction(id, { playerCounts: [playerCount], modes: [mode], options: SWITCHES[i % SWITCHES.length], seed: `combo-${i}` });
            expect(report.errors).toEqual([]);
            expect(report.games).toHaveLength(1);
            expect(report.openings).toBe(OPPONENTS); // 开局配对：和每个别的派系各打一个 2 人局的开局
        }, 120_000);
    }
});
