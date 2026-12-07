import "./games.css";
import { useEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { Shell } from "../../app/Shell.tsx";
import { href, navigate } from "../../app/router.ts";
import { PHASE_NAME, factionName } from "../../aoi/labels.ts";
import { fetchGameList, setAdminKey, type AdminGameSummary, type Fetched, type AdminGameList } from "./api.ts";
import { AdminKey } from "./AdminKey.tsx";

// #/games：历史对局列表（要管理密钥才能看，见 api.ts）。
// 上面一排筛选，下面一局一行，点一行进回放（#/games/房间码）。
// 列表、筛选条件和翻到第几页记在这个文件的 store 里：看完回放点"返回列表"，还是原来的筛选和那一页。
// 一页几局记在浏览器里（localStorage）。改了筛选、排序就回到第 1 页。

type Status = "all" | "ended" | "playing" | "broken";
type Sort = "created" | "lastMove" | "steps";

interface Filters {
    /** 名字或房间码，包含就算 */
    q: string;
    status: Status;
    /** 0 是不限 */
    players: number;
    map: "all" | "aoi-base" | "aoi-small";
    bots: "all" | "with" | "without";
    minSteps: number;
    /** "2026-12-01"：按你电脑的时区算开局那天；空的是不限 */
    from: string;
    to: string;
    sort: Sort;
}

const NO_FILTERS: Filters = { q: "", status: "all", players: 0, map: "all", bots: "all", minSteps: 0, from: "", to: "", sort: "created" };

interface GamesStore {
    list: Fetched<AdminGameList> | null;
    loading: boolean;
    filters: Filters;
    /** 第几页，从 1 数 */
    page: number;
    pageSize: number;
}

const PAGE_SIZES = [20, 50, 100];
const PAGE_SIZE_KEY = "aoi-games-page-size";

function savedPageSize(): number {
    try {
        const n = Number(localStorage.getItem(PAGE_SIZE_KEY));
        return PAGE_SIZES.includes(n) ? n : 50;
    } catch {
        return 50;
    }
}

const useGames = create<GamesStore>(() => ({ list: null, loading: false, filters: NO_FILTERS, page: 1, pageSize: savedPageSize() }));

function setPageSize(pageSize: number) {
    // 换了一页几局：尽量还停在刚才看的那几局（第一局还在新的那一页上）
    useGames.setState((s) => ({ pageSize, page: Math.floor(((s.page - 1) * s.pageSize) / pageSize) + 1 }));
    try {
        localStorage.setItem(PAGE_SIZE_KEY, String(pageSize));
    } catch {
        // 存不了就算了
    }
}

async function load() {
    if (useGames.getState().loading) return;
    useGames.setState({ loading: true });
    const list = await fetchGameList();
    useGames.setState({ list, loading: false });
}

function setFilters(patch: Partial<Filters>) {
    useGames.setState((s) => ({ filters: { ...s.filters, ...patch }, page: 1 }));
}

// ---------- 时间 ----------

const pad = (n: number) => String(n).padStart(2, "0");

/** 本地时区的那一天："2026-12-08" */
function localDay(iso: string): string {
    const d = new Date(iso);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "12-08 03:23"；不是今年的带上年份 */
export function shortTime(iso: string): string {
    const d = new Date(iso);
    const md = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}-${md}`;
}

/** "3 分钟前"、"2 小时前"、"5 天前" */
function ago(iso: string): string {
    const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    if (min < 1) return "刚刚";
    if (min < 60) return `${min} 分钟前`;
    const h = Math.floor(min / 60);
    if (h < 24) return `${h} 小时前`;
    return `${Math.floor(h / 24)} 天前`;
}

// ---------- 筛选 ----------

const humans = (g: AdminGameSummary) => g.seats.filter((s) => !s.bot);

function matches(g: AdminGameSummary, f: Filters): boolean {
    const q = f.q.trim().toLowerCase();
    if (q && !g.code.toLowerCase().includes(q) && !humans(g).some((s) => s.nickname.toLowerCase().includes(q))) return false;
    if (f.status !== "all" && g.outcome.status !== f.status) return false;
    if (f.players !== 0 && g.options.playerCount !== f.players) return false;
    if (f.map !== "all" && g.options.mapId !== f.map) return false;
    const hasBot = g.seats.some((s) => s.bot);
    if (f.bots === "with" && !hasBot) return false;
    if (f.bots === "without" && hasBot) return false;
    if (g.steps < f.minSteps) return false;
    const day = localDay(g.createdAt);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    return true;
}

function sortKey(g: AdminGameSummary, sort: Sort): string | number {
    if (sort === "steps") return g.steps;
    if (sort === "lastMove") return g.lastMoveAt ?? g.createdAt;
    return g.createdAt;
}

// ---------- 页面 ----------

export function GamesPage() {
    const list = useGames((s) => s.list);
    const loading = useGames((s) => s.loading);
    const filters = useGames((s) => s.filters);
    const pageSize = useGames((s) => s.pageSize);
    const wantedPage = useGames((s) => s.page);
    const panel = useRef<HTMLElement>(null);

    // 每次进这一页都重新拉一次（看看有没有新的对局）；之前拉到的先照样显示
    useEffect(() => { void load(); }, []);

    const games = list?.ok ? list.data.games : [];
    const shown = useMemo(() => {
        const out = games.filter((g) => matches(g, filters));
        out.sort((a, b) => {
            const ka = sortKey(a, filters.sort), kb = sortKey(b, filters.sort);
            return ka < kb ? 1 : ka > kb ? -1 : 0;
        });
        return out;
    }, [games, filters]);

    // 这一页的几局。刷新以后局数变少了、页码超出去了，就停在最后一页
    const pages = Math.max(1, Math.ceil(shown.length / pageSize));
    const page = Math.min(wantedPage, pages);
    const pageGames = shown.slice((page - 1) * pageSize, page * pageSize);
    const goPage = (n: number) => {
        useGames.setState({ page: Math.max(1, Math.min(pages, n)) });
        // 表格顶上已经滚出屏幕了（在下面的翻页按钮上点的）：滚回表格开头
        const top = panel.current?.getBoundingClientRect().top ?? 0;
        if (top < 0) window.scrollBy({ top: top - 70 });
    };

    if (list && !list.ok && list.needKey) return <Shell><AdminKey onSaved={() => void load()} /></Shell>;

    const counts = {
        ended: games.filter((g) => g.outcome.status === "ended").length,
        players: new Set(games.flatMap((g) => humans(g).map((s) => s.nickname))).size,
    };

    return (
        <Shell wide>
            <header className="page-head games-head">
                <div>
                    <span className="ui-kicker">只有你能看</span>
                    <h1>历史对局</h1>
                    <p className="muted">
                        {list?.ok
                            ? <>一共 {games.length} 局，{counts.ended} 局打完了，{counts.players} 个名字玩过。点一局看回放。</>
                            : "服务器上存档的每一局。点一局看回放。"}
                    </p>
                </div>
                <div className="games-head-actions">
                    <button
                        type="button" className="ui-btn ui-btn-quiet" title="这个浏览器不再记着管理密钥（用的是别人的电脑时）"
                        onClick={() => { setAdminKey(""); useGames.setState({ list: null }); void load(); }}
                    >
                        忘掉密钥
                    </button>
                    <button type="button" className="ui-btn" onClick={() => void load()} disabled={loading}>{loading ? "正在读…" : "刷新"}</button>
                </div>
            </header>

            {list && !list.ok && <p className="ui-notice ui-notice-error" role="alert">{list.message}</p>}

            <FilterBar filters={filters} />

            <section className="ui-panel games-panel" ref={panel}>
                <div className="games-count">
                    <span className="muted">
                        {list === null
                            ? "正在读存档…（服务器重启以后第一次打开要把每一局重放一遍，可能要几秒）"
                            : shown.length === 0
                                ? "筛出 0 局"
                                : `筛出 ${shown.length} 局，这是第 ${(page - 1) * pageSize + 1}–${(page - 1) * pageSize + pageGames.length} 局`}
                    </span>
                    {shown.length > 0 && (
                        <span className="games-pager-wrap">
                            <Pager page={page} pages={pages} onPage={goPage} />
                            <label className="games-page-size muted">
                                每页
                                <select className="field-input" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
                                    {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} 局</option>)}
                                </select>
                            </label>
                        </span>
                    )}
                </div>
                {shown.length > 0 && (
                    <table className="games-table">
                        <thead>
                            <tr>
                                <th>开局</th>
                                <th>房间</th>
                                <th>玩家（派系 · 分数）</th>
                                <th>设置</th>
                                <th>进度</th>
                                <th className="num-col">步数</th>
                                <th>最后一步</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pageGames.map((g) => <GameRow key={g.code} game={g} />)}
                        </tbody>
                    </table>
                )}
                {pages > 1 && (
                    <div className="games-count games-count-bottom">
                        <Pager page={page} pages={pages} onPage={goPage} />
                    </div>
                )}
            </section>
        </Shell>
    );
}

function FilterBar({ filters: f }: { filters: Filters }) {
    const changed = JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
    return (
        <section className="ui-panel ui-pad games-filters">
            <label className="field games-search">
                <span>名字或房间码</span>
                <input className="field-input" value={f.q} placeholder="比如 pyc、22TFE" onChange={(e) => setFilters({ q: e.target.value })} />
            </label>
            <Seg label="状态" value={f.status} onChange={(status) => setFilters({ status })}
                options={[["all", "全部"], ["ended", "打完了"], ["playing", "没打完"], ["broken", "规则改过"]]} />
            <Seg label="人数" value={f.players} onChange={(players) => setFilters({ players })}
                options={[[0, "不限"], [2, "2"], [3, "3"], [4, "4"], [5, "5"]]} />
            <Seg label="地图" value={f.map} onChange={(map) => setFilters({ map })}
                options={[["all", "不限"], ["aoi-base", "基础"], ["aoi-small", "小"]]} />
            <Seg label="电脑" value={f.bots} onChange={(bots) => setFilters({ bots })}
                options={[["all", "不限"], ["with", "有电脑"], ["without", "全是人"]]} />
            <label className="field games-num">
                <span>至少几步</span>
                <input className="field-input" type="number" min={0} step={10} value={f.minSteps || ""} placeholder="0"
                    onChange={(e) => setFilters({ minSteps: Math.max(0, Number(e.target.value) || 0) })} />
            </label>
            <label className="field">
                <span>开局日期从</span>
                <input className="field-input" type="date" value={f.from} onChange={(e) => setFilters({ from: e.target.value })} />
            </label>
            <label className="field">
                <span>到</span>
                <input className="field-input" type="date" value={f.to} onChange={(e) => setFilters({ to: e.target.value })} />
            </label>
            <Seg label="排序" value={f.sort} onChange={(sort) => setFilters({ sort })}
                options={[["created", "开局最新"], ["lastMove", "最近有人走"], ["steps", "步数最多"]]} />
            <button type="button" className="ui-btn ui-btn-quiet games-reset" disabled={!changed} onClick={() => useGames.setState({ filters: NO_FILTERS, page: 1 })}>
                清空筛选
            </button>
        </section>
    );
}

/**
 * 翻页：‹ 1 … 4 5 6 … 11 ›。第一页、最后一页、当前页前后各一页一直露着，中间省略的地方写 …
 */
function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
    const shown = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
    // 只隔一页的省略号不如直接把那一页露出来
    if (shown.has(3) && !shown.has(2)) shown.add(2);
    if (shown.has(pages - 2) && !shown.has(pages - 1)) shown.add(pages - 1);
    const nums = [...shown].sort((a, b) => a - b);
    return (
        <nav className="games-pager" aria-label="翻页">
            <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="上一页">‹ 上一页</button>
            {nums.map((n, i) => (
                <span key={n} className="games-pager-item">
                    {i > 0 && n - nums[i - 1] > 1 && <span className="games-pager-gap" aria-hidden>…</span>}
                    <button
                        type="button" className={n === page ? "ui-btn ui-btn-sm games-pager-on" : "ui-btn ui-btn-sm ui-btn-quiet"}
                        aria-current={n === page ? "page" : undefined} onClick={() => onPage(n)}
                    >
                        {n}
                    </button>
                </span>
            ))}
            <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="下一页">下一页 ›</button>
        </nav>
    );
}

function Seg<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
    return (
        <div className="field">
            <span>{label}</span>
            <div className="ui-seg games-seg" role="radiogroup" aria-label={label}>
                {options.map(([v, text]) => (
                    <button key={String(v)} type="button" role="radio" aria-checked={value === v} className={value === v ? "on" : undefined} onClick={() => onChange(v)}>
                        {text}
                    </button>
                ))}
            </div>
        </div>
    );
}

const MODE_NAME = (g: AdminGameSummary): string => {
    const m = g.options.setupMode;
    if (m.kind === "sets") return "固定组合";
    const base = "all" in m && m.all ? "全摆轮抽" : "轮抽";
    return "order" in m && m.order === "reverseSnake" ? `${base}·逆序` : base;
};

function GameRow({ game: g }: { game: AdminGameSummary }) {
    const o = g.outcome;
    const best = o.status === "ended" ? Math.max(...o.scores.map((s) => s ?? -Infinity)) : null;
    const open = () => navigate({ name: "replay", code: g.code });
    return (
        <tr className="games-row" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === "Enter") open(); }}>
            <td className="nowrap" title={new Date(g.createdAt).toLocaleString()}>{shortTime(g.createdAt)}</td>
            <td><a className="games-code" href={href({ name: "replay", code: g.code })} onClick={(e) => e.stopPropagation()}>{g.code}</a></td>
            <td>
                <ul className="games-seats">
                    {g.seats.map((s) => {
                        const faction = o.factions[s.seat];
                        const score = o.scores[s.seat];
                        const won = best !== null && score === best;
                        return (
                            <li key={s.seat} className={[s.bot ? "is-bot" : "", won ? "is-winner" : ""].join(" ").trim() || undefined}
                                title={s.bot ? "电脑" : s.host ? "房主" : undefined}>
                                <b>{s.nickname}</b>
                                {faction && <span>{factionName(faction)}</span>}
                                {score !== null && o.round > 0 && <em className="num">{score}</em>}
                            </li>
                        );
                    })}
                </ul>
            </td>
            <td>
                <span className="games-tags">
                    <span className="ui-tag">{g.options.playerCount} 人</span>
                    {g.options.mapId === "aoi-small" && <span className="ui-tag">小地图</span>}
                    <span className="ui-tag">{MODE_NAME(g)}</span>
                    {g.options.expansion && <span className="ui-tag">扩展</span>}
                    {g.options.diyBalance && <span className="ui-tag">DIY</span>}
                    {g.options.enhanced && <span className="ui-tag">强化</span>}
                    {(g.options.communityFactions?.length ?? 0) > 0 && <span className="ui-tag">民间派系</span>}
                </span>
            </td>
            <td><Progress game={g} /></td>
            <td className="num num-col">{g.steps}</td>
            <td className="nowrap muted" title={g.lastMoveAt ? new Date(g.lastMoveAt).toLocaleString() : undefined}>{g.lastMoveAt ? ago(g.lastMoveAt) : "—"}</td>
        </tr>
    );
}

function Progress({ game: g }: { game: AdminGameSummary }) {
    const o = g.outcome;
    if (o.status === "ended") return <span className="games-status is-ended">打完了</span>;
    if (o.status === "broken") {
        return (
            <span className="games-status is-broken" title={`现在的引擎重放到第 ${o.brokenAt} 步不认了：${o.error}`}>
                规则改过 · 只能回放到第 {(o.brokenAt ?? 1) - 1} 步
            </span>
        );
    }
    return <span className="games-status">{o.round === 0 ? "开局设置" : `第 ${o.round} 轮 · ${PHASE_NAME[o.phase]}`}</span>;
}
