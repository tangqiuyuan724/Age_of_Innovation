// 整局回放：test/games 里每个文件是一局真正打完的对局（scripts/exportGame.ts 从服务器存档导出来的）。
// 用现在的引擎从头重放：每一步都必须合法，最后算出来的终局分必须和打的时候一模一样。
// 以后改了规则，这个测试失败的话，先想清楚是改对了还是改坏了：
//  - 改坏了：修代码
//  - 改对了（按新规则这局本来就该不一样）：这局不能再用了，删掉这个文件，按新规则再打一局导出来
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { replay, type RecordedGame } from "../src/rooms/replay.js";

const DIR = fileURLToPath(new URL("./games/", import.meta.url));
const files = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith(".json")).sort() : [];

describe("整局回放：test/games 里录下来的对局", () => {
    if (files.length === 0) it.todo("还没有录下来的对局：打完一局以后用 npm run export-game 导出来");
    for (const file of files) {
        it(`${file}：每一步都合法，终局分和打的时候一样`, () => {
            const game = JSON.parse(readFileSync(`${DIR}${file}`, "utf8")) as RecordedGame;
            const { state } = replay({ ...game, seats: [] }); // 哪一步不合法，会抛错说是第几步
            expect(state.phase).toBe("ended");
            expect(state.finalScores).toEqual(game.finalScores);
        });
    }
});