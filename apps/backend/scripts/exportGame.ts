// 把服务器存档里打完的一局导出来，给整局回放测试用：
//   npm run export-game -w apps/backend -- 房间码
// 写到 apps/backend/test/games/房间码.json。以后跑测试，就会用现在的引擎把这局从头重放一遍，
// 每一步都要合法，终局分要和打的时候一样（test/fullGame.test.ts）。
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { recordGame, recordedGameJson } from "../src/rooms/replay.js";
import { store } from "../src/rooms/store.js";

const code = process.argv[2]?.toUpperCase();
if (code === undefined) {
    console.error("用法：npm run export-game -w apps/backend -- 房间码");
    process.exit(1);
}
const saved = store.load(code);
if (saved === null) {
    console.error(`存档里没有 ${code} 这一局`);
    process.exit(1);
}
const game = recordGame(saved); // 没打完会抛错
const dir = fileURLToPath(new URL("../test/games/", import.meta.url));
mkdirSync(dir, { recursive: true });
const file = `${dir}${code}.json`;
writeFileSync(file, recordedGameJson(game));
console.log(`导出了 ${code}：${game.moves.length} 步，终局分 ${game.finalScores.map((s) => s.total).join(" / ")}`);
console.log(`写到了 ${file}`);