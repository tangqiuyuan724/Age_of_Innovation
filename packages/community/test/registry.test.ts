// 登记表：src/factions 里的每个文件都登记了；这个包只从一个入口引用引擎。
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COMMUNITY_FACTION_ID, clearFactions, factionDef, factionModule, registeredFactions } from "@aoi/engine/aoi";
import { COMMUNITY_FACTIONS, registerCommunity } from "../src/index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** dir 下所有的 .ts 文件（含子目录），路径相对包的根目录 */
function sources(dir: string): string[] {
    return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) return sources(path);
        return entry.name.endsWith(".ts") ? [path] : [];
    });
}
/** 一个文件里所有 import / export … from 的来源 */
function imports(path: string): string[] {
    const text = readFileSync(join(root, path), "utf8");
    return [...text.matchAll(/\bfrom\s+"([^"]+)"/g), ...text.matchAll(/\bimport\s*\(\s*"([^"]+)"\s*\)/g)].map((m) => m[1]);
}

describe("登记表", () => {
    it("src/factions 里每个派系文件都在登记表里，编号是 c- 加文件名", () => {
        const files = readdirSync(join(root, "src/factions")).filter((f) => f.endsWith(".ts") && f !== "index.ts").map((f) => f.slice(0, -3)).sort();
        expect(files.length).toBeGreaterThan(0);
        expect(COMMUNITY_FACTIONS.map((m) => m.def.id)).toEqual(files.map((f) => `c-${f}`));
    });
    it("编号的写法对；编号、名字都不重复；名字和能力说明不是空的", () => {
        const ids = COMMUNITY_FACTIONS.map((m) => m.def.id);
        const names = COMMUNITY_FACTIONS.map((m) => m.text.name);
        for (const id of ids) expect(COMMUNITY_FACTION_ID.test(id), id).toBe(true);
        expect(new Set(ids).size).toBe(ids.length);
        expect(new Set(names).size).toBe(names.length);
        for (const m of COMMUNITY_FACTIONS) {
            expect(m.text.name.trim().length, m.def.id).toBeGreaterThan(0);
            expect(m.text.lines.length, m.def.id).toBeGreaterThan(0);
            expect(m.text.lines.every((line) => line.trim().length > 0), m.def.id).toBe(true);
        }
    });
    it("registerCommunity：全部登记进引擎，重复调没关系", () => {
        clearFactions();
        expect(registeredFactions()).toEqual([]);
        registerCommunity();
        registerCommunity();
        expect(registeredFactions()).toEqual(COMMUNITY_FACTIONS.map((m) => m.def.id));
        for (const m of COMMUNITY_FACTIONS) {
            expect(factionModule(m.def.id)).toBe(m);
            expect(factionDef(m.def.id)).toBe(m.def);
        }
    });
});

describe("这个包随时能拆出去", () => {
    it("src 里只引用 @aoi/engine/aoi 和包里自己的文件", () => {
        for (const path of sources("src")) {
            for (const from of imports(path)) {
                expect(from === "@aoi/engine/aoi" || from.startsWith("./") || from.startsWith("../"), `${path} 引用了 ${from}`).toBe(true);
                expect(from.includes("engine/src") || from.includes("engine/test"), `${path} 引用了 ${from}`).toBe(false);
            }
        }
    });
    it("测试里也不引用引擎的内部文件", () => {
        for (const path of sources("test")) {
            for (const from of imports(path)) {
                const ok = from === "@aoi/engine/aoi" || from === "vitest" || from.startsWith("node:") || from.startsWith("./") || from.startsWith("../src/");
                expect(ok, `${path} 引用了 ${from}`).toBe(true);
            }
        }
    });
});
