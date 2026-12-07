// 扫 src/factions/ 里的派系文件，生成登记表 src/factions/index.ts。
// 加了、删了派系文件以后跑一遍：npm run gen -w packages/community（跑测试、类型检查之前会自动跑）。
// 规矩：一个派系一个文件；文件名是编号去掉开头的 "c-"（c-lava → lava.ts）；文件里 export default 一个 FactionModule。
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../src/factions");
const names = readdirSync(dir)
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.slice(0, -3))
    .sort();
for (const name of names) {
    if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) throw new Error(`派系文件名只能用小写字母、数字、连字符：${name}.ts`);
}
/** 文件名 → 引用时用的名字：twin-elves → twinElves */
const ident = (name) => name.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

const text = [
    "// 这个文件是 scripts/gen-index.mjs 生成的，不要手改。加了、删了派系文件以后跑 npm run gen。",
    'import type { FactionModule } from "@aoi/engine/aoi";',
    ...names.map((name) => `import ${ident(name)} from "./${name}.js";`),
    "",
    "/** 这个包里的全部派系，按文件名排序 */",
    `export const COMMUNITY_FACTIONS: readonly FactionModule[] = [${names.map(ident).join(", ")}];`,
    "",
].join("\n");

const target = join(dir, "index.ts");
if (!existsSync(target) || readFileSync(target, "utf8") !== text) {
    writeFileSync(target, text);
    console.log(`登记表已更新：${names.length} 个派系`);
}
