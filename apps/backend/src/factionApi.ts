// 自制派系（M7-2）的接口：派系工坊把做好的派系存到服务器上，开局设置、图鉴从这里拿名单。
//
//   GET    /factions              名单：每个派系最新的那一份（记录、作者、收录了没有）
//   GET    /factions/:id          一份记录（被换下来的旧版也读得到）
//   GET    /faction-art/:file     一张派系板图
//   POST   /factions              保存一份记录，可以说明它换下哪一份
//   PUT    /faction-art           上传一张图（请求体就是图本身），返回文件名
//   POST   /factions/:id/adopt    收录、取消收录
//   DELETE /factions/:id          删除（连它以前的各版、没人用的图）
//   GET    /factions/log          修改记录：谁、什么时候、对哪个派系做了什么（新的在前）；"改了"的带上改了哪些地方
//
// 修改记录：新建、改、收录、取消收录、删除，每做成一次记一条。谁都能改，所以要留个底。
// 新建、改的那一条里存着当时的派系记录，用来算"改了哪些地方"；不再能从修改记录载入、找回（12-10：删了就是删了）。
// "谁做的"是网页报上来的名字（没有账户），只能当参考。
//
// 谁能用：**能进网站的人都能用**（过了网站密码的），不另设管理密钥。没过网站密码的人读也读不到。
// 网站密码是服务器上的 Caddy 查的（tools/deploy/Caddyfile.template）：
//   - https://网址/factions…、/faction-art… 这条路带网站密码，Caddy 核对以后转给这里，并在请求头里加上 X-Site-User；
//   - https://网址/colyseus/… 那条不设密码的路，Caddy 不放行这几个地址，还会把请求里自带的 X-Site-User 去掉。
// 这里再守一道（部署以后才守，NODE_ENV=production；开发、测试时不守）：
//   - 只接受本机来的请求（Caddy 和游戏服务器在同一台机器上）：万一 2567 端口被直接暴露到外面，从外面连进来的一律不认；
//   - 请求头里要有 X-Site-User：没走"带网站密码"那条路的一律不认。
//
// 服务器不信任网页：保存时照能力清单逐项查（packages/community 的 validateRecord），编号自己算；
// 图只收 webp、png、jpg，查文件头，限制大小；记录和图的总数有上限。
import { createHash } from "node:crypto";
import express, { type Application, type ErrorRequestHandler, type Request, type RequestHandler, type Response } from "express";
import { ART_FILE, artKind, artMime, normalizeRecord, recordChanges, recordId, validateRecord, type FactionRecord } from "@aoi/community";
import { store as defaultStore, type FactionLogAction, type FactionLogEntry, type GameStore, type SavedFaction } from "./rooms/store.js";

/** 上限。图在浏览器里缩小以后一张 60~100 KB，1 MB 足够 */
export const FACTION_LIMITS = {
    /** 一共最多存几份记录（被换下来的旧版也算） */
    records: 2000,
    /** 一共最多存几张图 */
    art: 500,
    /** 一张图最多多少字节 */
    artBytes: 1024 * 1024,
    /** 作者名最多几个字 */
    author: 12,
};
export type FactionLimits = typeof FACTION_LIMITS;

/** 名单里的一个派系 */
export interface FactionEntry {
    id: string;
    record: FactionRecord;
    author: string;
    adopted: boolean;
    /** 存进来的时间，ISO 格式（UTC，带 Z） */
    createdAt: string;
    /** 第一版（改过的派系一路往前找到最早那一份）的作者和时间（ISO）。只有名单里有；没改过的就是它自己的 */
    first?: { author: string; createdAt: string };
    /** 被哪一份换下来了；名单里的都是最新的，没有这一项 */
    supersededBy?: string;
}

export interface FactionList {
    factions: FactionEntry[];
    /** 能不能保存、传图、收录、删除（见 factionWritesOn）。关着时派系工坊只能试玩 */
    writable: boolean;
    /** 能不能收录、取消收录（见 factionAdoptOn）。writable 关着时这个也算关着 */
    adoptable: boolean;
}

/**
 * 派系工坊能不能往服务器上写（保存、传图、收录、删除）。读名单、读图、读修改记录不受影响。
 * 开发、测试时一直开着；部署以后（NODE_ENV=production）默认关着，派系工坊只能试玩，
 * 要打开就在 tools/deploy/ecosystem.config.cjs 的 env 里加 AOI_FACTION_WRITES: "1"，再部署一次
 */
export function factionWritesOn(env: NodeJS.ProcessEnv = process.env): boolean {
    return env.NODE_ENV !== "production" || env.AOI_FACTION_WRITES === "1";
}

export const WRITES_OFF_MESSAGE = "派系工坊现在只能试玩：服务器上暂时关掉了保存、收录、删除";

/**
 * 能不能收录、取消收录（12-10）。保存打开了也可以单独关掉收录：大家能存、能改，收不收录由你在别处定。
 * 开发、测试时开着；部署以后默认关着，要打开就在 ecosystem.config.cjs 的 env 里加 AOI_FACTION_ADOPT: "1"，再部署一次。
 * 保存关着（factionWritesOn 是 false）时，收录也一定关着
 */
export function factionAdoptOn(env: NodeJS.ProcessEnv = process.env): boolean {
    return factionWritesOn(env) && (env.NODE_ENV !== "production" || env.AOI_FACTION_ADOPT === "1");
}

export const ADOPT_OFF_MESSAGE = "服务器上关掉了收录：现在不能收录、取消收录。派系照样能存、能改、能删";

/** 收录关着时，收录了的派系不能改、不能删（12-10）：收录了的会默认进大家的随机池，线上谁都能改就管不住了 */
export const ADOPTED_LOCKED_MESSAGE = "收录了的派系现在不能改、不能删（服务器上关掉了收录）";

/** 修改记录里的一条（时间是 ISO 格式）。"改了"的那一条带着改了哪些地方（一处一句；算不出来就没有） */
export type FactionLogItem = Omit<FactionLogEntry, "record"> & { changes?: string[] };
export interface FactionLog {
    entries: FactionLogItem[];
}
export type { FactionLogAction };

/** 出错时回的内容：一句说明；记录不合法时 problems 里是每一处问题 */
export interface FactionApiError {
    error: string;
    problems?: string[];
}

/** 自制派系的编号：u- 加 16 位十六进制（packages/community 的 recordId 算出来的样子） */
const CUSTOM_ID = /^u-[0-9a-f]{16}$/;

const iso = (sqliteTime: string) => sqliteTime.replace(" ", "T") + "Z";
const logItem = ({ record: _record, ...e }: FactionLogEntry, changes?: string[]): FactionLogItem => ({ ...e, at: iso(e.at), ...(changes !== undefined ? { changes } : {}) });
const nameOf = (record: unknown): string => {
    const name = (record as { name?: unknown } | null)?.name;
    return typeof name === "string" ? name : "";
};

function entry(f: SavedFaction): FactionEntry {
    return {
        id: f.id, record: f.record as FactionRecord, author: f.author, adopted: f.adopted,
        createdAt: iso(f.createdAt),
        ...(f.first !== undefined ? { first: { author: f.first.author, createdAt: iso(f.first.createdAt) } } : {}),
        ...(f.supersededBy !== null ? { supersededBy: f.supersededBy } : {}),
    };
}

/** 是不是本机来的请求（服务器上的 Caddy 转过来的） */
export function isLocalAddress(address: string | undefined): boolean {
    return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function fail(res: Response, status: number, error: string, problems?: string[]) {
    const body: FactionApiError = { error, ...(problems !== undefined ? { problems } : {}) };
    res.status(status).json(body);
}

/** Caddy 核对过网站密码以后加在请求上的记号（值是登录用的用户名） */
export const SITE_USER_HEADER = "x-site-user";

/**
 * 把接口挂到 express 上。db、limits 只有测试会传别的。
 * guard：要不要守"本机来的、带着过了网站密码的记号"这一道。部署以后守，开发和测试时不守。
 * writable：能不能保存、传图、收录、删除（见 factionWritesOn）；adoptable：能不能收录、取消收录（见 factionAdoptOn）
 */
export function factionRoutes(
    app: Application, db: GameStore = defaultStore, limits: FactionLimits = FACTION_LIMITS, guard: boolean = process.env.NODE_ENV === "production",
    writable: boolean = factionWritesOn(), adoptable: boolean = factionAdoptOn(),
) {
    const api = express.Router();
    const siteOnly: RequestHandler = (req, res, next) => {
        if (!guard) return next();
        if (!isLocalAddress(req.socket.remoteAddress)) return fail(res, 403, "这个接口只能从服务器本机访问");
        const user = req.headers[SITE_USER_HEADER];
        if (typeof user !== "string" || user === "") return fail(res, 403, "要先输入网站密码");
        next();
    };
    api.use(["/factions", "/faction-art"], siteOnly);
    /** 往服务器上写的接口先过这一道：关着就直接回绝（放在读请求体之前，传上来的图也不收） */
    const writeOnly: RequestHandler = (_req, res, next) => (writable ? next() : fail(res, 403, WRITES_OFF_MESSAGE));
    /** 收录、取消收录再过这一道 */
    const adoptOnly: RequestHandler = (_req, res, next) => (adoptable ? next() : fail(res, 403, ADOPT_OFF_MESSAGE));
    const json = express.json({ limit: "64kb" });
    /** 谁做的：请求里报上来的名字（请求体的 by 或 author，或者地址后面的 ?by=），最多留 12 个字 */
    const actor = (req: Request): string => {
        const body = (req.body ?? {}) as { by?: unknown; author?: unknown };
        const raw = [body.by, body.author, req.query.by].find((v) => typeof v === "string" && v.trim() !== "");
        return typeof raw === "string" ? [...raw.trim()].slice(0, limits.author).join("") : "";
    };

    // 修改记录（要写在 /factions/:id 前面，不然 "log" 会被当成编号）
    api.get("/factions/log", (req, res) => {
        const limit = Math.min(Math.max(Math.trunc(Number(req.query.limit)) || 100, 1), 500);
        const before = Math.trunc(Number(req.query.before));
        const entries = db.listFactionLog(limit, before > 0 ? before : undefined, true);
        const log: FactionLog = { entries: entries.map((e) => logItem(e, e.action === "edit" ? changesOf(e) : undefined)) };
        res.json(log);
    });

    /** "改了"的那一条改了哪些地方：改之前那一份（还在库里就从库里拿，连旧版删了就从修改记录里找）比改之后那一份 */
    const changesOf = (e: FactionLogEntry): string[] | undefined => {
        if (e.previous === undefined || e.record === undefined) return undefined;
        const before = db.getFaction(e.previous)?.record ?? db.loggedFactionRecord(e.previous);
        if (before === null || before === undefined) return undefined;
        try {
            return recordChanges(before as FactionRecord, e.record as FactionRecord);
        } catch {
            return undefined; // 格式认不得的旧记录：不写改了哪些
        }
    };

    api.get("/factions", (_req, res) => {
        const list: FactionList = { factions: db.listFactions().map(entry), writable, adoptable: writable && adoptable };
        res.json(list);
    });

    api.get("/factions/:id", (req, res) => {
        const saved = db.getFaction(String(req.params.id));
        if (saved === null) return fail(res, 404, "没有这个派系");
        res.json(entry(saved));
    });

    api.get("/faction-art/:file", (req, res) => {
        const file = String(req.params.file);
        const data = ART_FILE.test(file) ? db.getArt(file) : null;
        if (data === null) return fail(res, 404, "没有这张图");
        // 文件名是图的内容算出来的，同一个名字永远是同一张图，浏览器可以一直留着
        res.set("Cache-Control", "private, max-age=31536000, immutable");
        res.type(artMime(file)).send(Buffer.from(data));
    });

    api.post("/factions", writeOnly, json, (req: Request, res) => {
        const body = (req.body ?? {}) as { record?: unknown; author?: unknown; replaces?: unknown };
        const problems = validateRecord(body.record);
        if (problems.length > 0) return fail(res, 400, "派系记录不合法", problems);
        const record = normalizeRecord(body.record as FactionRecord);
        const id = recordId(record);
        if (record.art !== null && !db.hasArt(record.art.board)) return fail(res, 400, "记录里的派系板图服务器上没有，先上传图再保存");
        if (body.replaces !== undefined && (typeof body.replaces !== "string" || !CUSTOM_ID.test(body.replaces))) return fail(res, 400, "要换下的那一份的编号不对");
        const before = db.getFaction(id);
        if (before === null && db.countFactions() >= limits.records) return fail(res, 409, `服务器上的派系记录已经到上限了（${limits.records} 份），先删掉一些不用的`);
        const replaces = typeof body.replaces === "string" && body.replaces !== id && db.getFaction(body.replaces) !== null ? body.replaces : undefined;
        if (replaces !== undefined && !adoptable && db.getFaction(replaces)!.adopted) return fail(res, 403, ADOPTED_LOCKED_MESSAGE);
        // 名字不能和服务器上别的派系重名（12-10）：新建的不能，改名改成别人的名字也不能。换下的那一份、内容一模一样的那一份不算
        const clash = db.listFactions().find((f) => f.id !== id && f.id !== replaces && nameOf(f.record) === record.name);
        if (clash !== undefined) return fail(res, 409, `服务器上已经有一个叫“${record.name}”的派系了（${clash.first?.author || clash.author || "有人"}做的），换一个名字`);
        const author = actor(req);
        db.saveFaction(id, record, author, replaces);
        // 修改记录：换下了别的一份是"改"；全新的是"新建"；内容一模一样又存了一次（什么都没变）不记
        if (replaces !== undefined) db.logFaction({ action: "edit", by: author, factionId: id, name: record.name, previous: replaces, record });
        else if (before === null) db.logFaction({ action: "create", by: author, factionId: id, name: record.name, record });
        res.json(entry(db.getFaction(id)!));
    });

    api.put("/faction-art", writeOnly, express.raw({ type: () => true, limit: limits.artBytes }), (req: Request, res) => {
        const data: unknown = req.body;
        if (!Buffer.isBuffer(data) || data.length === 0) return fail(res, 400, "没有收到图");
        const kind = artKind(data);
        if (kind === null) return fail(res, 400, "只收 webp、png、jpg 格式的图");
        const file = `${createHash("sha256").update(data).digest("hex")}.${kind}`;
        if (!db.hasArt(file) && db.countArt() >= limits.art) return fail(res, 409, `服务器上的图已经到上限了（${limits.art} 张），先删掉一些不用的派系`);
        db.saveArt(file, data);
        res.json({ file });
    });

    api.post("/factions/:id/adopt", writeOnly, adoptOnly, json, (req: Request, res) => {
        const adopted = (req.body as { adopted?: unknown } | undefined)?.adopted;
        if (typeof adopted !== "boolean") return fail(res, 400, "要写明收录（true）还是取消收录（false）");
        const id = String(req.params.id);
        const before = db.getFaction(id);
        if (before === null || !db.setFactionAdopted(id, adopted)) return fail(res, 404, "没有这个派系");
        if (before.adopted !== adopted) db.logFaction({ action: adopted ? "adopt" : "unadopt", by: actor(req), factionId: id, name: nameOf(before.record) });
        res.json(entry(db.getFaction(id)!));
    });

    api.delete("/factions/:id", writeOnly, (req, res) => {
        const id = String(req.params.id);
        const before = db.getFaction(id);
        if (before !== null && before.adopted && !adoptable) return fail(res, 403, ADOPTED_LOCKED_MESSAGE);
        const removed = db.deleteFaction(id);
        if (before === null || removed.records === 0) return fail(res, 404, "没有这个派系");
        // 删了就是删了（12-10）：修改记录里只记谁删了哪个，不再留被删掉的内容
        db.logFaction({ action: "delete", by: actor(req), factionId: id, name: nameOf(before.record), removed });
        res.json(removed);
    });

    // 请求体读不了（太大、不是 JSON）：回一句看得懂的话，不要 express 默认的那一页
    const bodyError: ErrorRequestHandler = (err: { type?: string; status?: number }, _req, res, next) => {
        if (err.type === "entity.too.large") return fail(res, 413, `太大了：图最多 ${Math.round(limits.artBytes / 1024)} KB，记录最多 64 KB`);
        if (err.type === "entity.parse.failed") return fail(res, 400, "请求的内容不是合法的 JSON");
        next(err);
    };
    api.use(["/factions", "/faction-art"], bodyError);

    app.use(api);
}
