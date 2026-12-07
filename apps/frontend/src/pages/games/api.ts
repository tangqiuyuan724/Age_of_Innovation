// 管理页（历史对局、回放）向服务器要数据。接口在后端 src/admin.ts。
//
// 走的是 /colyseus/admin/...：部署以后由 Caddy 转给游戏服务器，Caddy 先看请求头 X-Admin-Key
// 是不是 server.env 里的 ADMIN_KEY（tools/deploy/set-admin-key.sh 生成），不是就回 403；
// 开发时由 Vite 转给本机的 2567（vite.config.ts），不查密钥。
// 密钥记在这个浏览器里（localStorage），第一次打开管理页时粘贴进去（AdminKey.tsx）。
import type { AdminGame, AdminGameList } from "@aoi/backend/admin";

export type { AdminGame, AdminGameList, AdminGameSummary, AdminSeat, GameOutcome } from "@aoi/backend/admin";

const BASE = "/colyseus/admin";
const KEY_STORAGE = "aoi-admin-key";

export function adminKey(): string {
    try {
        return localStorage.getItem(KEY_STORAGE) ?? "";
    } catch {
        return "";
    }
}

/** 记住密钥；传空字符串是忘掉 */
export function setAdminKey(key: string) {
    try {
        if (key) localStorage.setItem(KEY_STORAGE, key);
        else localStorage.removeItem(KEY_STORAGE);
    } catch {
        // 浏览器不让存：这次照样能用（下面每次请求都从这里读，存不住就是空的，会再让你输）
    }
}

export type Fetched<T> =
    | { ok: true; data: T }
    /** needKey：密钥没有或者不对（403）；别的错误是 false */
    | { ok: false; needKey: boolean; message: string };

async function getJson<T>(path: string): Promise<Fetched<T>> {
    let res: Response;
    try {
        res = await fetch(`${BASE}${path}`, { cache: "no-store", headers: { "X-Admin-Key": adminKey() } });
    } catch {
        return { ok: false, needKey: false, message: "连不上服务器" };
    }
    if (res.status === 403) return { ok: false, needKey: true, message: adminKey() ? "密钥不对" : "需要管理密钥" };
    if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        return { ok: false, needKey: false, message: body?.error ?? `服务器出错了（${res.status}）` };
    }
    try {
        return { ok: true, data: (await res.json()) as T };
    } catch {
        return { ok: false, needKey: false, message: "服务器回的不是对局数据" };
    }
}

export const fetchGameList = () => getJson<AdminGameList>("/games");
export const fetchGame = (code: string) => getJson<AdminGame>(`/games/${encodeURIComponent(code)}`);
