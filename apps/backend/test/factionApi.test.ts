// 自制派系的接口（src/factionApi.ts）。和 admin.test.ts 一样：单独开一个只挂这些路由的小服务，端口让系统随便给；
// 每个测试用自己的一份内存存档，互不影响。网站密码是 Caddy 查的，这里测不到（部署配置另外用真的 Caddy 试过）；
// 这里测得到的是游戏服务器自己守的那一道（最后一组）
import { describe, it, expect, afterEach } from "vitest";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import { emptyRecord, recordId, type FactionRecord } from "@aoi/community";
import {
    ADOPTED_LOCKED_MESSAGE, ADOPT_OFF_MESSAGE, FACTION_LIMITS, WRITES_OFF_MESSAGE, factionAdoptOn, factionRoutes, factionWritesOn, isLocalAddress,
    type FactionEntry, type FactionLimits, type FactionList, type FactionLog, type FactionLogItem,
} from "../src/factionApi.js";
import { GameStore } from "../src/rooms/store.js";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const WEBP = Uint8Array.from([..."RIFF"].map((c) => c.charCodeAt(0)).concat([4, 0, 0, 0], [..."WEBP"].map((c) => c.charCodeAt(0)), [9, 9]));
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const GIF = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0]);
const sha = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

const record = (name: string, extra: Partial<FactionRecord> = {}): FactionRecord => ({
    ...emptyRecord(name), start: { coins: 2 }, abilities: [{ item: "perSpade", params: { gain: { coins: 1 } } }], ...extra,
});

let server: Server | null = null;
afterEach(() => new Promise<void>((resolve) => (server === null ? resolve() : server.close(() => resolve()))));

/** 开一个小服务，返回几个像浏览器一样发请求的函数 */
async function serve(limits: Partial<FactionLimits> = {}, guard = false, writable = true, adoptable = true) {
    const db = new GameStore(":memory:");
    const app = express();
    factionRoutes(app, db, { ...FACTION_LIMITS, ...limits }, guard, writable, adoptable);
    server = await new Promise<Server>((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const call = async (method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) => {
        const res = await fetch(base + path, {
            method,
            ...(body instanceof Uint8Array ? { body: Buffer.from(body) } : body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
            headers: { ...(body === undefined ? {} : { "Content-Type": body instanceof Uint8Array ? "image/webp" : "application/json" }), ...extraHeaders },
        });
        return { status: res.status, data: await res.json() as Record<string, unknown>, headers: res.headers };
    };
    const save = async (rec: unknown, extra: Record<string, unknown> = {}) => call("POST", "/factions", { record: rec, ...extra });
    return { db, base, call, save };
}

describe("自制派系接口：保存和读取", () => {
    it("保存一份记录：编号由服务器照内容算；名单、单份都读得到", async () => {
        const { call, save } = await serve();
        expect((await call("GET", "/factions")).data).toEqual({ factions: [], writable: true, adoptable: true });
        const rec = record("沙漠商队");
        const saved = await save(rec, { author: "  秋源  " });
        expect(saved.status).toBe(200);
        const id = recordId(rec);
        expect(saved.data).toMatchObject({ id, author: "秋源", adopted: false, record: { name: "沙漠商队" } });
        expect(saved.data.createdAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
        const list = (await call("GET", "/factions")).data as unknown as FactionList;
        expect(list.factions.map((f) => f.id)).toEqual([id]);
        expect((await call("GET", `/factions/${id}`)).data).toEqual(saved.data);
        expect((await call("GET", "/factions/u-0000000000000000")).status).toBe(404);
    });
    it("存进去的是规整过的记录：字段顺序、多余的 0 不影响编号；同样的内容再存一次不多出一份", async () => {
        const { db, save } = await serve();
        const a = await save(record("甲", { start: { coins: 2, tools: 0 } }));
        const b = await save(record("甲"), { author: "别人" });
        expect(a.data.id).toBe(b.data.id);
        expect((a.data as unknown as FactionEntry).record.start).toEqual({ coins: 2 });
        expect(db.countFactions()).toBe(1);
    });
    it("作者名太长只留前 12 个字；不写就是空的", async () => {
        const { save } = await serve();
        expect((await save(record("甲"), { author: "一二三四五六七八九十一二三四五" })).data.author).toBe("一二三四五六七八九十一二");
        expect((await save(record("乙"))).data.author).toBe("");
        expect((await save(record("丙"), { author: 42 })).data.author).toBe("");
    });
    it("不合法的记录：拒绝，并说出每一处问题", async () => {
        const { db, call, save } = await serve();
        const bad = await save({ ...record("甲"), start: { coins: 99 }, abilities: [{ item: "nope", params: {} }] });
        expect(bad.status).toBe(400);
        expect(bad.data.error).toBe("派系记录不合法");
        expect((bad.data.problems as string[]).length).toBeGreaterThanOrEqual(2);
        for (const body of [{}, { record: null }, { record: "x" }, { record: { ...record("甲"), extra: 1 } }, { record: { ...record("甲"), name: "" } }]) {
            expect((await call("POST", "/factions", body)).status, JSON.stringify(body)).toBe(400);
        }
        expect((await call("POST", "/factions", "{不是 JSON")).data).toEqual({ error: "请求的内容不是合法的 JSON" });
        expect((await save(record("甲"), { replaces: "goblins" })).status).toBe(400);
        expect(db.countFactions()).toBe(0);
    });
    it("记录太多：到上限以后新的存不进去，已经有的再存一次可以", async () => {
        const { save } = await serve({ records: 2 });
        await save(record("甲"));
        await save(record("乙"));
        const full = await save(record("丙"));
        expect(full.status).toBe(409);
        expect(full.data.error).toContain("上限");
        expect((await save(record("甲"))).status).toBe(200);
    });
});

describe("自制派系接口：派系板图", () => {
    it("上传：文件名是图内容的 SHA-256 加扩展名；取回来的和传上去的一样，浏览器可以一直缓存", async () => {
        const { base, call } = await serve();
        const up = await call("PUT", "/faction-art", WEBP);
        expect(up.data).toEqual({ file: `${sha(WEBP)}.webp` });
        expect((await call("PUT", "/faction-art", PNG)).data).toEqual({ file: `${sha(PNG)}.png` });
        const res = await fetch(`${base}/faction-art/${sha(WEBP)}.webp`);
        expect(res.headers.get("content-type")).toBe("image/webp");
        expect(res.headers.get("cache-control")).toContain("immutable");
        expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([...WEBP]);
        expect((await fetch(`${base}/faction-art/${sha(PNG)}.png`)).headers.get("content-type")).toBe("image/png");
    });
    it("jpg 也收：存成 .jpg，取回来的类型是 image/jpeg；存在记录里能保存", async () => {
        const { base, call } = await serve();
        expect((await call("PUT", "/faction-art", JPG)).data).toEqual({ file: `${sha(JPG)}.jpg` });
        const res = await fetch(`${base}/faction-art/${sha(JPG)}.jpg`);
        expect(res.headers.get("content-type")).toBe("image/jpeg");
        expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([...JPG]);
        // 文件名只认 .jpg 这一种写法：.jpeg、大写的都当没有
        for (const ext of ["jpeg", "JPG"]) expect((await fetch(`${base}/faction-art/${sha(JPG)}.${ext}`)).status).toBe(404);
        const saved = await call("POST", "/factions", { record: record("甲", { art: { board: `${sha(JPG)}.jpg`, avatar: { x: 0.5, y: 0.5 } } }), author: "Alice" });
        expect(saved.status).toBe(200);
    });
    it("不是 webp、png、jpg 的不收；空的不收；太大的不收", async () => {
        const { db, call } = await serve({ artBytes: 64 });
        expect((await call("PUT", "/faction-art", GIF)).data).toEqual({ error: "只收 webp、png、jpg 格式的图" });
        expect((await call("PUT", "/faction-art", new TextEncoder().encode("<svg onload=alert(1)>"))).status).toBe(400);
        expect((await call("PUT", "/faction-art")).status).toBe(400);
        const big = await call("PUT", "/faction-art", Uint8Array.from([...PNG, ...new Array(100).fill(7)]));
        expect(big.status).toBe(413);
        expect(big.data.error).toContain("太大了");
        expect(db.countArt()).toBe(0);
    });
    it("图太多：到上限以后新的传不上去，已经有的再传一次可以", async () => {
        const { call } = await serve({ art: 1 });
        await call("PUT", "/faction-art", PNG);
        expect((await call("PUT", "/faction-art", WEBP)).status).toBe(409);
        expect((await call("PUT", "/faction-art", PNG)).status).toBe(200);
    });
    it("没有的图、文件名不像样的：404", async () => {
        const { call } = await serve();
        for (const file of [`${"0".repeat(64)}.webp`, "x.webp", `${sha(PNG)}.gif`, "..%2F..%2Fdata%2Faoi.sqlite"]) {
            expect((await call("GET", `/faction-art/${file}`)).status, file).toBe(404);
        }
    });
    it("记录里写了图：图要先传上来才能保存", async () => {
        const { call, save } = await serve();
        const art = { board: `${sha(PNG)}.png`, avatar: { x: 0.5, y: 0.4 } };
        const early = await save(record("甲", { art }));
        expect(early.status).toBe(400);
        expect(early.data.error).toContain("先上传图");
        await call("PUT", "/faction-art", PNG);
        expect((await save(record("甲", { art }))).status).toBe(200);
    });
});

describe("自制派系接口：换版、收录、删除", () => {
    it("改一个派系：存成新的一份，名单里只有新的；旧的还读得到，写着被谁换下来了；收录跟着新的走", async () => {
        const { call, save } = await serve();
        const v1 = (await save(record("甲"))).data.id as string;
        expect((await call("POST", `/factions/${v1}/adopt`, { adopted: true })).data).toMatchObject({ id: v1, adopted: true });
        const v2 = (await save(record("甲", { start: { coins: 3 } }), { replaces: v1 })).data.id as string;
        expect(v2).not.toBe(v1);
        const list = (await call("GET", "/factions")).data as unknown as FactionList;
        expect(list.factions.map((f) => [f.id, f.adopted])).toEqual([[v2, true]]);
        // 名单里带着第一版的作者和时间（派系工坊首页写"作者、创建时间"用），时间是 ISO 格式
        const first = (await call("GET", `/factions/${v1}`)).data as unknown as FactionEntry;
        expect(list.factions[0].first).toEqual({ author: first.author, createdAt: first.createdAt });
        expect((await call("GET", `/factions/${v1}`)).data).toMatchObject({ id: v1, supersededBy: v2 });
    });
    it("收录、取消收录；没有这个派系 404；没写清楚 400", async () => {
        const { call, save } = await serve();
        const id = (await save(record("甲"))).data.id as string;
        expect((await call("POST", `/factions/${id}/adopt`, { adopted: true })).data.adopted).toBe(true);
        expect((await call("POST", `/factions/${id}/adopt`, { adopted: false })).data.adopted).toBe(false);
        expect((await call("POST", `/factions/${id}/adopt`, { adopted: "yes" })).status).toBe(400);
        expect((await call("POST", `/factions/${id}/adopt`)).status).toBe(400);
        expect((await call("POST", "/factions/u-0000000000000000/adopt", { adopted: true })).status).toBe(404);
    });
    it("删除：连以前的各版、没人用的图一起删；再删一次 404", async () => {
        const { db, call, save } = await serve();
        await call("PUT", "/faction-art", PNG);
        await call("PUT", "/faction-art", WEBP);
        const png = { board: `${sha(PNG)}.png`, avatar: { x: 0.5, y: 0.5 } };
        const webp = { board: `${sha(WEBP)}.webp`, avatar: { x: 0.5, y: 0.5 } };
        const v1 = (await save(record("甲", { art: png }))).data.id as string;
        const v2 = (await save(record("甲", { art: webp }), { replaces: v1 })).data.id as string;
        const other = (await save(record("乙", { art: webp }))).data.id as string;
        expect((await call("DELETE", `/factions/${v2}`)).data).toEqual({ records: 2, art: 1 });
        expect(((await call("GET", "/factions")).data as unknown as FactionList).factions.map((f) => f.id)).toEqual([other]);
        expect((await call("GET", `/factions/${v1}`)).status).toBe(404);
        expect(db.hasArt(png.board)).toBe(false);
        expect(db.hasArt(webp.board)).toBe(true);
        expect((await call("DELETE", `/factions/${v2}`)).status).toBe(404);
    });
});

describe("自制派系接口：修改记录", () => {
    it("新建、改、收录、取消收录、删除各记一条：谁、什么时候、哪个派系；新的在前", async () => {
        const { call, save } = await serve();
        const v1 = (await save(record("甲"), { author: "秋源" })).data.id as string;
        const v2 = (await save(record("甲改", { start: { coins: 3 } }), { author: "小明", replaces: v1 })).data.id as string;
        await call("POST", `/factions/${v2}/adopt`, { adopted: true, by: "秋源" });
        await call("POST", `/factions/${v2}/adopt`, { adopted: false, by: "小明" });
        await call("DELETE", `/factions/${v2}?by=${encodeURIComponent("小红")}`);
        const log = (await call("GET", "/factions/log")).data as unknown as FactionLog;
        expect(log.entries.map((e) => [e.action, e.by, e.factionId, e.name])).toEqual([
            ["delete", "小红", v2, "甲改"], ["unadopt", "小明", v2, "甲改"], ["adopt", "秋源", v2, "甲改"], ["edit", "小明", v2, "甲改"], ["create", "秋源", v1, "甲"],
        ]);
        expect(log.entries[0].removed).toEqual({ records: 2, art: 0 });
        expect(log.entries[3].previous).toBe(v1);
        expect(log.entries[0].at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
        expect(log.entries.some((e) => "record" in e)).toBe(false);
    });
    it("单独读一条：带着当时的记录内容；删掉的派系照着它能原样存回来", async () => {
        const { call, save } = await serve();
        const id = (await save(record("甲"), { author: "秋源" })).data.id as string;
        await call("DELETE", `/factions/${id}`);
        expect((await call("GET", `/factions/${id}`)).status).toBe(404);
        const log = (await call("GET", "/factions/log")).data as unknown as FactionLog;
        const deleted = (await call("GET", `/factions/log/${log.entries[0].seq}`)).data as unknown as FactionLogItem;
        expect(deleted).toMatchObject({ action: "delete", factionId: id, record: { name: "甲", start: { coins: 2 } } });
        // 照着记录里的内容重新存：编号和原来一样
        const back = await save(deleted.record, { author: "秋源" });
        expect(back.data.id).toBe(id);
        expect(((await call("GET", "/factions/log")).data as unknown as FactionLog).entries.map((e) => e.action)).toEqual(["create", "delete", "create"]);
        for (const seq of ["999", "0", "abc", "1.5", "-1"]) expect((await call("GET", `/factions/log/${seq}`)).status, seq).toBe(404);
    });
    it("什么都没变的不记：一模一样的内容又存一次、已经收录了再点收录；没做成的也不记", async () => {
        const { call, save } = await serve();
        const id = (await save(record("甲"))).data.id as string;
        await save(record("甲"), { author: "别人" });
        await call("POST", `/factions/${id}/adopt`, { adopted: false });
        await call("POST", `/factions/${id}/adopt`, { adopted: true });
        await call("POST", `/factions/${id}/adopt`, { adopted: true });
        await save({ ...record("乙"), start: { coins: 99 } });
        await call("DELETE", "/factions/u-0000000000000000");
        await call("POST", "/factions/u-0000000000000000/adopt", { adopted: true });
        const log = (await call("GET", "/factions/log")).data as unknown as FactionLog;
        expect(log.entries.map((e) => e.action)).toEqual(["adopt", "create"]);
    });
    it("改回原来的内容也算一次改；要换下的那一份不存在就算新建", async () => {
        const { call, save } = await serve();
        const v1 = (await save(record("甲"))).data.id as string;
        const v2 = (await save(record("甲", { start: { coins: 3 } }), { replaces: v1 })).data.id as string;
        await save(record("甲"), { replaces: v2 });
        await save(record("乙"), { replaces: "u-0000000000000000" });
        const log = (await call("GET", "/factions/log")).data as unknown as FactionLog;
        expect(log.entries.map((e) => [e.action, e.previous])).toEqual([["create", undefined], ["edit", v2], ["edit", v1], ["create", undefined]]);
    });
    it("翻页：limit 一次要几条，before 要比哪一条更早的；名字太长只留 12 个字", async () => {
        const { call, save } = await serve();
        for (const name of ["甲", "乙", "丙", "丁"]) await save(record(name), { author: "一二三四五六七八九十一二三四五" });
        const page = async (query: string) => ((await call("GET", `/factions/log${query}`)).data as unknown as FactionLog).entries.map((e) => e.name);
        expect(await page("?limit=2")).toEqual(["丁", "丙"]);
        expect(await page("?limit=2&before=3")).toEqual(["乙", "甲"]);
        expect(await page("?limit=abc&before=xyz")).toEqual(["丁", "丙", "乙", "甲"]);
        expect(((await call("GET", "/factions/log?limit=1")).data as unknown as FactionLog).entries[0].by).toBe("一二三四五六七八九十一二");
    });
});

describe("自制派系接口：部署以后游戏服务器自己守的那一道", () => {
    // Caddy 核对过网站密码才会加 X-Site-User；从不设密码的那条路（/colyseus/…）来的请求，Caddy 会把它去掉
    const SITE = { "X-Site-User": "aoi" };
    it("没带“过了网站密码”的记号：读名单、读记录、读图、读修改记录、保存、传图、收录、删除，一律不认", async () => {
        const { db, call } = await serve({}, true);
        db.saveArt(`${sha(PNG)}.png`, PNG);
        db.saveFaction("u-1234567890abcdef", record("甲"), "Alice");
        const tries: [string, string, unknown?][] = [
            ["GET", "/factions"], ["GET", "/factions/u-1234567890abcdef"], ["GET", `/faction-art/${sha(PNG)}.png`],
            ["GET", "/factions/log"], ["GET", "/factions/log/1"],
            ["POST", "/factions", { record: record("乙") }], ["PUT", "/faction-art", WEBP],
            ["POST", "/factions/u-1234567890abcdef/adopt", { adopted: true }], ["DELETE", "/factions/u-1234567890abcdef"],
        ];
        for (const [method, path, body] of tries) {
            const res = await call(method, path, body);
            expect(res.status, `${method} ${path}`).toBe(403);
            expect(res.data.error, `${method} ${path}`).toBe("要先输入网站密码");
            expect((await call(method, path, body, { "X-Site-User": "" })).status, `${method} ${path} 空的记号`).toBe(403);
        }
        // 什么都没被改
        expect(db.countFactions()).toBe(1);
        expect(db.countArt()).toBe(1);
        expect(db.getFaction("u-1234567890abcdef")!.adopted).toBe(false);
    });
    it("带着记号：照常能用", async () => {
        const { call } = await serve({}, true);
        const saved = await call("POST", "/factions", { record: record("甲"), author: "秋源" }, SITE);
        expect(saved.status).toBe(200);
        expect(((await call("GET", "/factions", undefined, SITE)).data as unknown as FactionList).factions.map((f) => f.id)).toEqual([saved.data.id]);
        expect((await call("PUT", "/faction-art", PNG, SITE)).data).toEqual({ file: `${sha(PNG)}.png` });
        expect((await call("POST", `/factions/${saved.data.id as string}/adopt`, { adopted: true }, SITE)).data.adopted).toBe(true);
        expect((await call("DELETE", `/factions/${saved.data.id as string}`, undefined, SITE)).data).toEqual({ records: 1, art: 0 });
    });
    it("开发、测试时不守这一道（前面几组测试都没带记号）", async () => {
        const { call } = await serve({}, false);
        expect((await call("GET", "/factions")).status).toBe(200);
    });
});

describe("小工具", () => {
    it("isLocalAddress：只认本机", () => {
        for (const a of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) expect(isLocalAddress(a), a).toBe(true);
        for (const a of ["47.83.150.114", "192.168.1.5", "::ffff:10.0.0.2", "", undefined]) expect(isLocalAddress(a), String(a)).toBe(false);
    });
});

describe("自制派系接口：只能试玩（关掉写）", () => {
    it("开发、测试时开着；部署以后默认关着，AOI_FACTION_WRITES=1 才打开", () => {
        expect(factionWritesOn({})).toBe(true);
        expect(factionWritesOn({ NODE_ENV: "development" })).toBe(true);
        expect(factionWritesOn({ NODE_ENV: "production" })).toBe(false);
        expect(factionWritesOn({ NODE_ENV: "production", AOI_FACTION_WRITES: "1" })).toBe(true);
        expect(factionWritesOn({ NODE_ENV: "production", AOI_FACTION_WRITES: "0" })).toBe(false);
        expect(factionWritesOn({ NODE_ENV: "production", AOI_FACTION_WRITES: "true" })).toBe(false);
    });
    it("关着时：保存、传图、收录、删除都回绝，什么都不改；读名单、读图、读修改记录照常，名单里说明关着", async () => {
        const { db, base, call, save } = await serve({}, false, false);
        // 服务器上本来就有的一份（比如以前存的）
        db.saveArt(`${sha(PNG)}.png`, PNG);
        db.saveFaction("u-1234567890abcdef", record("甲", { art: { board: `${sha(PNG)}.png`, avatar: { x: 0.5, y: 0.5 } } }), "秋源");
        db.logFaction({ action: "create", by: "秋源", factionId: "u-1234567890abcdef", name: "甲", record: record("甲") });

        for (const res of [
            await save(record("乙"), { author: "秋源" }),
            await call("PUT", "/faction-art", WEBP),
            await call("POST", "/factions/u-1234567890abcdef/adopt", { adopted: true, by: "秋源" }),
            await call("DELETE", "/factions/u-1234567890abcdef?by=秋源"),
        ]) expect(res).toMatchObject({ status: 403, data: { error: WRITES_OFF_MESSAGE } });
        expect(db.countFactions()).toBe(1);
        expect(db.countArt()).toBe(1);
        expect(db.getFaction("u-1234567890abcdef")?.adopted).toBe(false);
        expect(db.listFactionLog(10)).toHaveLength(1);

        const list = await call("GET", "/factions");
        expect(list.status).toBe(200);
        expect(list.data.writable).toBe(false);
        expect(list.data.adoptable).toBe(false);
        expect((list.data.factions as unknown[]).length).toBe(1);
        expect((await call("GET", "/factions/u-1234567890abcdef")).status).toBe(200);
        expect((await call("GET", "/factions/log")).status).toBe(200);
        expect((await fetch(`${base}/faction-art/${sha(PNG)}.png`)).status).toBe(200);
    });
});

describe("自制派系接口：能存、不能收录（12-10）", () => {
    it("开发、测试时开着；部署以后默认关着，AOI_FACTION_ADOPT=1 才打开；保存关着时收录也关着", () => {
        expect(factionAdoptOn({})).toBe(true);
        expect(factionAdoptOn({ NODE_ENV: "production" })).toBe(false);
        expect(factionAdoptOn({ NODE_ENV: "production", AOI_FACTION_WRITES: "1" })).toBe(false);
        expect(factionAdoptOn({ NODE_ENV: "production", AOI_FACTION_WRITES: "1", AOI_FACTION_ADOPT: "1" })).toBe(true);
        expect(factionAdoptOn({ NODE_ENV: "production", AOI_FACTION_ADOPT: "1" })).toBe(false);
    });
    it("收录、取消收录回绝，什么都不改；保存、传图、删除照常；名单里说明能写、不能收录", async () => {
        const { db, call, save } = await serve({}, false, true, false);
        const id = (await save(record("甲"), { author: "秋源" })).data.id as string;
        expect((await call("PUT", "/faction-art", WEBP)).status).toBe(200);
        for (const adopted of [true, false]) {
            expect(await call("POST", `/factions/${id}/adopt`, { adopted, by: "秋源" })).toMatchObject({ status: 403, data: { error: ADOPT_OFF_MESSAGE } });
        }
        expect(db.getFaction(id)?.adopted).toBe(false);
        expect(db.listFactionLog(10).map((e) => e.action)).toEqual(["create"]);
        const list = await call("GET", "/factions");
        expect(list.data).toMatchObject({ writable: true, adoptable: false });
        expect((await call("DELETE", `/factions/${id}?by=秋源`)).status).toBe(200);
    });
});

describe("自制派系接口：收录关着时，收录了的派系不能改、不能删（12-10）", () => {
    it("改（换下收录了的那一份）、删：回绝，什么都不改；没收录的照常能改、能删", async () => {
        const { db, call, save } = await serve({}, false, true, false);
        const adopted = (await save(record("甲"), { author: "秋源" })).data.id as string;
        db.setFactionAdopted(adopted, true);
        const plain = (await save(record("乙"), { author: "秋源" })).data.id as string;
        expect(await save(record("甲", { start: { coins: 5 } }), { replaces: adopted })).toMatchObject({ status: 403, data: { error: ADOPTED_LOCKED_MESSAGE } });
        expect(await call("DELETE", `/factions/${adopted}?by=秋源`)).toMatchObject({ status: 403, data: { error: ADOPTED_LOCKED_MESSAGE } });
        expect(db.listFactions().map((f) => f.id)).toEqual([adopted, plain]);
        const edited = await save(record("乙", { start: { coins: 5 } }), { replaces: plain });
        expect(edited.status).toBe(200);
        expect((await call("DELETE", `/factions/${edited.data.id as string}?by=秋源`)).status).toBe(200);
    });
    it("收录开着时照常能改、能删", async () => {
        const { db, call, save } = await serve();
        const adopted = (await save(record("甲"))).data.id as string;
        db.setFactionAdopted(adopted, true);
        const edited = await save(record("甲", { start: { coins: 5 } }), { replaces: adopted });
        expect(edited.status).toBe(200);
        expect((await call("DELETE", `/factions/${edited.data.id as string}`)).status).toBe(200);
    });
});

describe("自制派系接口：名字不能重（12-10）", () => {
    it("新建的派系和服务器上的重名：回绝；改名改成别人的名字也回绝；不改名、同样的内容再存一次照常", async () => {
        const { db, save } = await serve();
        const a = (await save(record("甲"), { author: "秋源" })).data.id as string;
        const b = (await save(record("乙"))).data.id as string;
        const again = await save(record("甲", { start: { coins: 9 } }));
        expect(again.status).toBe(409);
        expect(again.data.error).toBe("服务器上已经有一个叫“甲”的派系了（秋源做的），换一个名字");
        expect((await save(record("甲", { start: { coins: 7 } }), { replaces: b })).status).toBe(409); // 乙改名叫甲
        expect((await save(record("甲"))).status).toBe(200); // 一模一样的内容再存一次
        const changed = await save(record("甲", { start: { coins: 9 } }), { replaces: a }); // 甲改了数，名字不变
        expect(changed.status).toBe(200);
        expect(db.listFactions().map((f) => (f.record as { name: string }).name).sort()).toEqual(["乙", "甲"]);
    });
});
