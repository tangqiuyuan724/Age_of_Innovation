// 自制派系（M7-2）：派系工坊做的、存在服务器上的派系（编号 u-…）。
// 这里管三件事：
//   1. 和服务器打交道（apps/backend/src/factionApi.ts）：名单、保存、传图、收录、删除、修改记录。
//      走 /factions…、/faction-art…：部署以后这条路带网站密码（浏览器进网页时输过，自动带上）；开发时由 Vite 转给本机的 2567。
//   2. 把派系记录登记进引擎（registerCustom）：登记了，界面才认得它的名字、能力，引擎才能用它开局、重放。
//      派系板图：这个浏览器里刚选的（还没保存）用刚选的那张；别的用服务器上那张；没图、图取不到的现画一张占位图。
//   3. 一局用到的自制派系，记录抄在这局的开局设置里（customFactions，快照）。联机收到局面、本地读档、回放之前，
//      都先照快照登记（registerSnapshot）：服务器上那份后来被改、被删，这一局照样能看。
import { create } from "zustand";
import type { FactionId, Json, SetupOptions } from "@aoi/engine/aoi";
import { registerRecord, type FactionRecord } from "@aoi/community";
import type { FactionApiError, FactionEntry, FactionList, FactionLog, FactionLogItem } from "@aoi/backend/factionApi";
import { reportMissing, setAssetUrl } from "./assets.ts";

export type { FactionEntry, FactionLogItem };

// ---------- 登记 ----------

const escapeXml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * 没有派系板图时现画的占位图（750 × 508，和别的派系板一样大）：名字，中间一个圆片写第一个字（头像裁的就是这一块）。
 * 最上面一栏（80 像素）空着：玩家板上自制派系的图这一栏会被裁掉，露出印着的初始资源（见 PlayerBoard.tsx）
 */
function placeholderBoard(name: string): string {
    // 名字长了字就小一点，12 个字也排得下
    const size = Math.min(40, Math.floor(300 / Math.max([...name].length, 1)));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 750 508">
<rect y="80" width="750" height="428" rx="10" fill="#3f4d5c"/>
<text x="24" y="140" font-size="${size}" font-weight="700" fill="#e8dcc0" font-family="sans-serif">${escapeXml(name)}</text>
<circle cx="390" cy="254" r="120" fill="#8fb3c9"/><text x="390" y="290" font-size="110" font-weight="700" text-anchor="middle" fill="#1d2a35" font-family="sans-serif">${escapeXml([...name][0] ?? "?")}</text>
<text x="726" y="486" font-size="22" text-anchor="end" fill="#aab8c5" font-family="sans-serif">自制派系 · 还没有派系板图</text>
</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * 自制派系的图在玩家板上怎么裁（玩家板 PlayerBoard.tsx 和派系工坊的预览都照这个）：
 *   1. 先铺满派系板那块地方（宽 : 高 = 450 : 305，和官方派系板一样）：长宽比对不上时，多出来的两边或上下从中间对称地裁掉；
 *   2. 再把最上面那一栏（这块地方高度的 16.2%）整条裁掉：官方图在这一栏里左边是名字、右边透明，露出下面印的初始资源。
 *      自制派系的图多半不带透明（jpg 根本存不了透明），不裁就把初始资源盖住了
 */
export const CUSTOM_BOARD = { ratio: 450 / 305, topStrip: 0.162 } as const;

/** 一张宽 width、高 height 的图，在玩家板上留下来的那一块（占图宽、图高的比例，左上角 x0、y0，右下角 x1、y1） */
export function keptRegion(width: number, height: number): { x0: number; y0: number; x1: number; y1: number } {
    const ratio = width / height;
    // 铺满：图比派系板扁，两边裁；比派系板高，上下裁
    const w = ratio > CUSTOM_BOARD.ratio ? CUSTOM_BOARD.ratio / ratio : 1;
    const h = ratio > CUSTOM_BOARD.ratio ? 1 : ratio / CUSTOM_BOARD.ratio;
    const x0 = (1 - w) / 2, top = (1 - h) / 2;
    return { x0, y0: top + h * CUSTOM_BOARD.topStrip, x1: x0 + w, y1: top + h };
}

/**
 * 这个浏览器里刚选的图（派系工坊里选的，可能还没保存到服务器）：文件名 → 图和它在浏览器里的临时地址。
 * 文件名是图的内容算出来的，同名就是同一张图。只留在这一次打开的网页里，刷新就没了
 */
const LOCAL_ART = new Map<string, { blob: Blob; url: string; uploaded: boolean }>();

/** 记下一张刚选的图。之后预览、试玩里用到这张图的地方，都直接用浏览器里这一份 */
export function keepLocalArt(file: string, blob: Blob): void {
    if (!LOCAL_ART.has(file)) LOCAL_ART.set(file, { blob, url: URL.createObjectURL(blob), uploaded: false });
}

/** 这张图是刚选的、还没传到服务器：返回图本身（保存时传上去）；不是就返回 null */
export function artToUpload(file: string): Blob | null {
    const local = LOCAL_ART.get(file);
    return local === undefined || local.uploaded ? null : local.blob;
}

/** 一张派系板图的地址：这个浏览器里刚选的用浏览器里那一份，别的从服务器拿 */
export const artUrl = (file: string) => LOCAL_ART.get(file)?.url ?? `/faction-art/${file}`;

/** 试过"服务器上有没有"的图（每张只试一次），和试出来没有的 */
const PROBED = new Set<string>();
const GONE = new Set<string>();

/**
 * 把一份派系记录登记进引擎，并告诉界面它的派系板图在哪。返回它的编号。记录不合法会抛错。
 * 图在服务器上取不到时（没保存就试玩、之后刷新了页面；派系连图一起被删了），换成占位图
 */
export function registerCustom(record: unknown): FactionId {
    const id = registerRecord(record);
    const { art, name } = record as FactionRecord;
    const placeholder = placeholderBoard(name);
    if (art === null) {
        setAssetUrl("factionCommunity", id, placeholder);
        return id;
    }
    const url = artUrl(art.board);
    if (GONE.has(url)) {
        setAssetUrl("factionCommunity", id, placeholder);
        return id;
    }
    setAssetUrl("factionCommunity", id, url, placeholder);
    // 服务器上的图先悄悄取一次：取不到就换成占位图（有的地方画图时不管加载失败，所以不能只等它们来报）
    if (!LOCAL_ART.has(art.board) && !PROBED.has(url) && typeof Image !== "undefined") {
        PROBED.add(url);
        const probe = new Image();
        probe.onerror = () => {
            GONE.add(url);
            reportMissing(url);
        };
        probe.src = url;
    }
    return id;
}

/** 照一局开局设置里的快照，把这局用到的自制派系登记上。有一份登记不了（现在的清单不认了）就跳过它，后面开局会报出来 */
export function registerSnapshot(options: Pick<SetupOptions, "customFactions"> | null | undefined): void {
    for (const record of options?.customFactions ?? []) {
        try {
            registerCustom(record);
        } catch (e) {
            console.error("这一局里有一个自制派系登记不了", e);
        }
    }
}

// ---------- 和服务器打交道 ----------

export type Reply<T> = { ok: true; data: T } | { ok: false; message: string; problems?: string[] };

async function call<T>(method: string, path: string, body?: unknown): Promise<Reply<T>> {
    let res: Response;
    try {
        res = await fetch(path, {
            method, cache: "no-store",
            ...(body instanceof Blob ? { body, headers: { "Content-Type": body.type || "application/octet-stream" } }
                : body !== undefined ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}),
        });
    } catch {
        return { ok: false, message: "连不上服务器" };
    }
    let data: unknown = null;
    try {
        data = await res.json();
    } catch { /* 回的不是 JSON：下面按出错处理 */ }
    if (!res.ok || data === null) {
        const err = (data ?? {}) as Partial<FactionApiError>;
        return { ok: false, message: err.error ?? `服务器出错了（${res.status}）`, ...(err.problems !== undefined ? { problems: err.problems } : {}) };
    }
    return { ok: true, data: data as T };
}

const by = (name: string) => `?by=${encodeURIComponent(name)}`;

/** 保存一份记录。replaces：它是从服务器上哪一份改出来的（那一份会被换下来） */
export const saveFaction = (record: FactionRecord, author: string, replaces?: string) =>
    call<FactionEntry>("POST", "/factions", { record, author, ...(replaces !== undefined ? { replaces } : {}) });
/** 上传一张派系板图，返回服务器给的文件名。传上去以后记一下，下次保存不用再传 */
export async function uploadArt(image: Blob): Promise<Reply<{ file: string }>> {
    const reply = await call<{ file: string }>("PUT", "/faction-art", image);
    const local = reply.ok ? LOCAL_ART.get(reply.data.file) : undefined;
    if (local !== undefined) local.uploaded = true;
    return reply;
}
export const setAdopted = (id: string, adopted: boolean, who: string) => call<FactionEntry>("POST", `/factions/${id}/adopt`, { adopted, by: who });
export const deleteFaction = (id: string, who: string) => call<{ records: number; art: number }>("DELETE", `/factions/${id}${by(who)}`);
/** 修改记录，新的在前（不带当时的记录内容） */
export const fetchLog = (limit = 200) => call<FactionLog>("GET", `/factions/log?limit=${limit}`);
/** 修改记录里的一条，带当时的记录内容 */
export const fetchLogEntry = (seq: number) => call<FactionLogItem>("GET", `/factions/log/${seq}`);

// ---------- 名单 ----------

interface CustomStore {
    /** 服务器上的自制派系（每个派系最新的那一份）。还没拿到、拿不到（比如只开了网页没开游戏服务器）都是空的 */
    entries: FactionEntry[];
    /** 拿过一次了没有（不管成没成） */
    loaded: boolean;
    loading: boolean;
    /** 上一次没拿到的原因；拿到了是 null */
    error: string | null;
    /** 服务器让不让保存、收录、删除（部署以后默认不让，派系工坊只能试玩）。还没问到、问不到时当作不让 */
    writable: boolean;
}

export const useCustomFactions = create<CustomStore>(() => ({ entries: [], loaded: false, loading: false, error: null, writable: false }));

/**
 * 向服务器要一次名单，拿到的派系都登记上（开局设置里才看得到名字）。已经在要了就不再要。
 * 有哪一份登记不了（现在的清单不认了），名单里不列它
 */
export async function loadCustomFactions(): Promise<void> {
    if (useCustomFactions.getState().loading) return;
    useCustomFactions.setState({ loading: true });
    const reply = await call<FactionList>("GET", "/factions");
    if (!reply.ok) {
        useCustomFactions.setState({ loaded: true, loading: false, error: reply.message, writable: false });
        return;
    }
    const entries = reply.data.factions.filter((f) => {
        try {
            return registerCustom(f.record) === f.id;
        } catch (e) {
            console.error(`自制派系 ${f.id} 登记不了`, e);
            return false;
        }
    });
    useCustomFactions.setState({ entries, loaded: true, loading: false, error: null, writable: reply.data.writable === true });
}

/** 这几个编号对应的记录（本地试玩开局时抄进开局设置当快照）。名单里没有的跳过 */
export function customRecords(ids: readonly string[]): Json[] {
    const { entries } = useCustomFactions.getState();
    return ids.flatMap((id) => {
        const found = entries.find((f) => f.id === id);
        return found === undefined ? [] : [found.record as unknown as Json];
    });
}
