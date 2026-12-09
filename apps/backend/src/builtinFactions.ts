// 野牛族、熔岩族搬到派系工坊（M7-3）。
// M7-1 时还没有派系工坊，这两个写成了代码（packages/community 的 c-bison、c-lava）。M7-3 起它们能用能力清单拼出来，
// 服务器第一次启动时把这两份记录（packages/community 的 BUILTIN_RECORDS）存进存档：标成收录，作者"内置"，
// 修改记录里记一条"新建"；派系板图从网页的贴图文件夹里读，一起存进存档。以后和别的自制派系一样在工坊里改、存、删。
// 存档里记一个"已经搬过"的标记（meta 表），以后不再搬：删了也不会因为重启又冒出来，要找回来用修改记录。
// 写成代码的 c-bison、c-lava 还登记着（community.ts），带它们的老对局照常读、照常重放
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BUILTIN_RECORDS, artKind, normalizeRecord, recordId, validateRecord, type FactionRecord } from "@aoi/community";
import { FACTION_LIMITS } from "./factionApi.js";
import type { GameStore } from "./rooms/store.js";

/** 存档里"已经搬过"的标记 */
export const BUILTIN_MOVED = "builtin-factions-moved";
/** 搬过来的派系的作者名 */
export const BUILTIN_AUTHOR = "内置";

/**
 * 网页贴图文件夹里民间派系的板图放在哪（文件名就是编号：c-bison.webp）。按顺序找，第一个有的就用：
 *  - 部署以后：/srv/aoi/current/web/game-assets/factionCommunity（游戏服务器在 /srv/aoi/current/apps/backend 里跑）
 *  - 本地开发：apps/frontend/public/game-assets/factionCommunity（贴图要先生成，前端说明 08）
 */
export const ART_DIRS: readonly string[] = [
    fileURLToPath(new URL("../../../web/game-assets/factionCommunity/", import.meta.url)),
    fileURLToPath(new URL("../../frontend/public/game-assets/factionCommunity/", import.meta.url)),
];

/** 搬了什么（给日志、测试看） */
export interface MoveReport {
    /** 这次搬了没有（以前搬过就是 false） */
    moved: boolean;
    factions: { from: string; id: string; name: string; art: string | null }[];
    /** 找不到图、图不对的说明 */
    notes: string[];
}

/** 读一个派系的板图：几个文件夹、几种格式挨个找。找不到、格式不对、太大，返回 null 和一句说明 */
function readArt(from: string, dirs: readonly string[]): { file: string; data: Uint8Array } | string {
    for (const dir of dirs) {
        for (const ext of ["webp", "png", "jpg"]) {
            const path = `${dir.replace(/\/?$/, "/")}${from}.${ext}`;
            if (!existsSync(path)) continue;
            const data = new Uint8Array(readFileSync(path));
            const kind = artKind(data);
            if (kind === null) return `${path} 不是 webp、png、jpg`;
            if (data.length > FACTION_LIMITS.artBytes) return `${path} 太大了（${data.length} 字节）`;
            return { file: `${createHash("sha256").update(data).digest("hex")}.${kind}`, data };
        }
    }
    return `在 ${dirs.join("、")} 里都没找到 ${from} 的板图`;
}

/**
 * 服务器启动时调一次：存档里还没搬过，就把野牛族、熔岩族存进去；搬过了什么都不做。
 * 找不到图照样搬，先不带图（网页上显示写名字的占位图），以后在工坊里传图就行。
 * 一次搬完才记"搬过了"：中途出错整个撤回，下次启动再搬
 */
export function moveBuiltinFactions(store: GameStore, dirs: readonly string[] = ART_DIRS): MoveReport {
    if (store.getMeta(BUILTIN_MOVED) !== null) return { moved: false, factions: [], notes: [] };
    const report: MoveReport = { moved: true, factions: [], notes: [] };
    store.transaction(() => {
        for (const { from, record, avatar } of BUILTIN_RECORDS) {
            const art = readArt(from, dirs);
            if (typeof art === "string") report.notes.push(art);
            else store.saveArt(art.file, art.data);
            const full: FactionRecord = normalizeRecord({ ...record, art: typeof art === "string" ? null : { board: art.file, avatar } });
            const errors = validateRecord(full);
            if (errors.length > 0) throw new Error(`${record.name}的记录不合法：${errors.join("；")}`);
            const id = recordId(full);
            store.saveFaction(id, full, BUILTIN_AUTHOR);
            store.setFactionAdopted(id, true);
            store.logFaction({ action: "create", by: BUILTIN_AUTHOR, factionId: id, name: full.name, record: full });
            report.factions.push({ from, id, name: full.name, art: typeof art === "string" ? null : art.file });
        }
        store.setMeta(BUILTIN_MOVED, new Date().toISOString());
    });
    return report;
}

/** 启动时用：搬一次，日志里写一句 */
export function moveBuiltinFactionsOnStart(store: GameStore): void {
    try {
        const report = moveBuiltinFactions(store);
        if (!report.moved) return;
        for (const f of report.factions) console.log(`派系工坊：${f.name}（${f.from}）搬过来了，编号 ${f.id}${f.art === null ? "，没有板图" : ""}`);
        for (const note of report.notes) console.warn(`派系工坊：${note}`);
    } catch (e) {
        // 搬不成不影响开服：下次启动再搬
        console.error(`派系工坊：野牛族、熔岩族没搬成，下次启动再搬：${e instanceof Error ? e.message : String(e)}`);
    }
}
