// 派系的导出、导入：一个派系存成一个 .json 文件，派系板图也装在里面（base64），一个文件就是全部。
// 用处：存不了服务器的时候（部署的版本现在只能试玩）自己留一份；线上做的派系拿到本地开发时看；发给别人。
// 导入只是把内容填回表单，和"从修改记录载入"一样，要存到服务器还得点保存。
import { ART_KINDS, artKind, normalizeRecord, recordId, sha256Bytes, validateRecord, type FactionRecord } from "@aoi/community";
import { artUrl, keepLocalArt } from "../../aoi/customFactions.ts";

/** 文件最外层写的格式名和版本：以后格式变了，导入时照这个分辨 */
const FORMAT = "aoi-faction";
const VERSION = 1;
/** 导入的文件最大多少（图 1 MB 以内，base64 以后大三分之一，再加记录） */
const MAX_FILE_BYTES = 3 * 1024 * 1024;

interface ExportFile {
    format: typeof FORMAT;
    v: typeof VERSION;
    /** 导出时的编号，只给人看；导入时照内容重算 */
    id: string;
    exportedAt: string;
    record: FactionRecord;
    /** 派系板图：文件名（内容指纹 + 扩展名）和图本身（base64）。没图是 null */
    art: { file: string; data: string } | null;
}

function toBase64(bytes: Uint8Array): string {
    let text = "";
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
}

function fromBase64(text: string): Uint8Array {
    const raw = atob(text);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
}

/** 文件名里不能有的字符换成下划线 */
const safeName = (name: string) => name.replace(/[\\/:*?"<>|\s]+/g, "_") || "派系";

/**
 * 把一个派系（要先过了校验）下载成一个文件。图从浏览器里（刚选的）或者服务器上拿；拿不到就只导出记录，返回一句提醒
 */
export async function exportFaction(record: FactionRecord): Promise<string | null> {
    const normalized = normalizeRecord(record);
    let art: ExportFile["art"] = null;
    let warning: string | null = null;
    if (normalized.art !== null) {
        try {
            const res = await fetch(artUrl(normalized.art.board));
            if (!res.ok) throw new Error(`${res.status}`);
            art = { file: normalized.art.board, data: toBase64(new Uint8Array(await res.arrayBuffer())) };
        } catch {
            warning = "派系板图没拿到（服务器上可能已经没有这张图了），导出的文件里只有记录，没有图";
        }
    }
    const file: ExportFile = { format: FORMAT, v: VERSION, id: recordId(normalized), exportedAt: new Date().toISOString(), record: normalized, art };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeName(normalized.name)}.aoi-faction.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return warning;
}

/** 导入的结果：填回表单的记录（可能还有要改的地方，表单上会列出来），和要告诉人的话 */
export type ImportResult = { ok: true; record: FactionRecord; note: string } | { ok: false; message: string };

/** 读一个导出的文件。图对得上就留在浏览器里（和刚选的图一样，保存时才传） */
export async function importFaction(file: File): Promise<ImportResult> {
    if (file.size > MAX_FILE_BYTES) return { ok: false, message: `文件 ${Math.round(file.size / 1024)} KB，太大了，不像是导出的派系文件` };
    let data: Partial<ExportFile>;
    try {
        data = JSON.parse(await file.text()) as Partial<ExportFile>;
    } catch {
        return { ok: false, message: "读不懂这个文件：不是派系工坊导出的 .json 文件" };
    }
    if (data === null || typeof data !== "object" || data.format !== FORMAT) return { ok: false, message: "这个文件不是派系工坊导出的派系" };
    if (data.v !== VERSION) return { ok: false, message: `这个文件的格式版本是 ${String(data.v)}，这里只认 ${VERSION}` };
    const record = data.record;
    if (record === null || typeof record !== "object" || Array.isArray(record)) return { ok: false, message: "文件里没有派系记录" };
    const notes: string[] = [];
    let next = record as FactionRecord;
    const board = typeof next.art === "object" && next.art !== null ? next.art.board : null;
    if (data.art != null && board !== null) {
        let bytes: Uint8Array | null = null;
        try {
            bytes = fromBase64(String(data.art.data));
        } catch {
            bytes = null;
        }
        const kind = bytes === null ? null : artKind(bytes);
        if (bytes !== null && kind !== null && `${sha256Bytes(bytes)}.${kind}` === board && data.art.file === board) {
            keepLocalArt(board, new Blob([bytes as BlobPart], { type: ART_KINDS[kind] }));
        } else {
            next = { ...next, art: null };
            notes.push("文件里的图对不上（可能被改过），没用它，要重新选一张");
        }
    } else if (board !== null) {
        notes.push("文件里没带图：服务器上还有这张图就照常显示，没有的话要重新选一张");
    }
    const problems = validateRecord(next);
    if (problems.length > 0) notes.push(`有 ${problems.length} 处要改，表单上面列出来了`);
    return { ok: true, record: next, note: notes.join("；") };
}
