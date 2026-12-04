import { useState } from "react";
import { FACTION_IDS } from "@aoi/engine/aoi";
import { Shell } from "../app/Shell.tsx";
import { requireName } from "../app/profile.ts";
import { href, navigate } from "../app/router.ts";
import { assetUrl } from "../aoi/assets.ts";
import { factionName } from "../aoi/labels.ts";
import { clearError, createRoom, joinRoom, recentSeats, rejoinRoom, useOnline, type SavedSeat } from "../net.ts";
import { CODEX_TOTAL } from "./codex/data.ts";
import { UPDATES } from "./updates.ts";
// 二维码图片走 Vite 打包（不放 public/）：打包时重新写出一份带哈希的文件，换了图浏览器也不会用旧缓存
import qqGroupQr from "./qq-group.png";

/** 首页：大标题横幅，三种玩法，右边是"继续最近的房间"、图鉴入口、更新 */
export function HomePage() {
    const joining = useOnline((s) => s.joining);
    const error = useOnline((s) => s.error);
    const room = useOnline((s) => s.room);
    const [code, setCode] = useState("");
    const recent = recentSeats();

    const rejoin = (seat: SavedSeat) => {
        // 已经连着这个房间（比如开局前出来翻了翻图鉴）：直接回去
        if (room?.roomId === seat.code) navigate({ name: "room", code: seat.code });
        else void rejoinRoom(seat);
    };

    return (
        <Shell>
            <div className="home">
                <div className="home-main">
                    <section className="hero">
                        <div className="hero-copy">
                            <div className="hero-wordmark" aria-label="Age of Innovation">AGE <small>of</small> INNOVATION</div>
                            <h1 className="hero-title">大创造时代</h1>
                            <p className="hero-sub">和朋友在线打一局神秘大地 · 2～5 人 · 也能和电脑打</p>
                        </div>
                        <img className="hero-box" src={assetUrl("brand", "box")} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
                    </section>

                    {(error || joining) && (
                        <p className={error ? "ui-notice ui-notice-error" : "ui-notice"} role={error ? "alert" : "status"}>
                            {error ?? "正在进入房间…"}
                            {error && <button type="button" onClick={clearError} aria-label="关闭提示">×</button>}
                        </p>
                    )}

                    <section className="modes" aria-label="开始一局">
                        <article className="mode mode-main" style={{ ["--art" as string]: `url(${assetUrl("board", "map")})`, ["--pos" as string]: "40% 30%" }}>
                            <span className="ui-kicker">和朋友联机</span>
                            <h2>开一个房间</h2>
                            <p>开好以后把链接发给朋友，点开就能进来。2～5 人</p>
                            <div className="mode-row">
                                <button type="button" className="ui-btn ui-btn-primary" disabled={joining} onClick={() => requireName((n) => void createRoom(n))}>
                                    创建房间
                                </button>
                                <form className="mode-join" onSubmit={(e) => { e.preventDefault(); requireName((n) => void joinRoom(code, n)); }}>
                                    <input
                                        className="field-input field-code" value={code} maxLength={5} placeholder="房间码" aria-label="房间码"
                                        onChange={(e) => setCode(e.target.value.toUpperCase())}
                                    />
                                    <button type="submit" className="ui-btn" disabled={code.trim().length !== 5 || joining}>加入</button>
                                </form>
                            </div>
                        </article>
                        <article className="mode" style={{ ["--art" as string]: `url(${assetUrl("faction", "illusionists")})`, ["--pos" as string]: "62% 95%", ["--size" as string]: "300%" }}>
                            <span className="ui-kicker">一个人</span>
                            <h2>和电脑打</h2>
                            <p>先坐一个随机走的电脑；进了房间还能多加几个，也能叫朋友来</p>
                            <div className="mode-row">
                                <button type="button" className="ui-btn" disabled={joining} onClick={() => requireName((n) => void createRoom(n, true))}>开始</button>
                            </div>
                        </article>
                        <article className="mode" style={{ ["--art" as string]: `url(${assetUrl("board", "science")})`, ["--pos" as string]: "50% 20%" }}>
                            <span className="ui-kicker">不联机</span>
                            <h2>本地试玩</h2>
                            <p>一台电脑轮流操作，测试规则用</p>
                            <div className="mode-row">
                                <a className="ui-btn" href={href({ name: "local" })}>开始</a>
                            </div>
                        </article>
                    </section>
                </div>

                <aside className="home-side">
                    <section className="ui-panel ui-pad">
                        <h2 className="ui-kicker">继续最近的房间</h2>
                        {recent.length === 0 ? (
                            <p className="muted home-empty">还没进过房间。开一个房间或者用房间码加入以后，会出现在这里；关掉页面也能回来。</p>
                        ) : (
                            <ul className="recent">
                                {recent.map((seat) => (
                                    <li key={seat.code}>
                                        <i className={room?.roomId === seat.code ? "site-dot" : "site-dot site-dot-off"} aria-hidden />
                                        <b>{seat.code}</b>
                                        <span>{seat.nickname}</span>
                                        <button type="button" className="ui-btn ui-btn-sm" disabled={joining} onClick={() => rejoin(seat)}>回到房间</button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <TestGroup />

                    <a className="ui-panel ui-pad codex-teaser" href={href({ name: "codex", category: null, item: null })}>
                        <span className="codex-teaser-head"><span className="ui-kicker">组件图鉴</span><span className="link">全部 {CODEX_TOTAL} 件 →</span></span>
                        <span className="codex-teaser-strip">
                            {FACTION_IDS.slice(0, 6).map((id) => (
                                <span key={id} className="portrait" title={factionName(id)} style={{ backgroundImage: `url(${assetUrl("faction", id)})` }} />
                            ))}
                        </span>
                        <span className="muted">派系、规划板、宫殿、创新、能力、回合奖励……点开看大图和效果说明</span>
                    </a>

                    <section className="ui-panel ui-pad">
                        <h2 className="ui-kicker">更新</h2>
                        <ul className="updates">
                            {UPDATES.map((u) => <li key={u.text}><time>{u.date}</time>{u.text}</li>)}
                        </ul>
                    </section>
                </aside>
            </div>
        </Shell>
    );
}

/** 测试群：QQ 群的二维码、群号（点了复制）、手机上直接点的加群链接 */
const QQ_GROUP = { name: "大创aoi测试群", number: "2169073891", link: "https://qm.qq.com/q/O8KLyl9d6e" };

function TestGroup() {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(QQ_GROUP.number);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch {
            // 浏览器不让复制：群号就写在旁边，手动抄一下
        }
    };
    return (
        <section className="ui-panel ui-pad qq-group">
            <h2 className="ui-kicker">加入测试群</h2>
            <div className="qq-group-body">
                <img src={qqGroupQr} alt={`QQ 群「${QQ_GROUP.name}」的二维码`} width={112} height={112} />
                <div className="qq-group-info">
                    <b>{QQ_GROUP.name}</b>
                    <span className="qq-group-number">
                        <span className="qq-group-label">群号</span><span className="num">{QQ_GROUP.number}</span>
                        <button type="button" className="ui-btn ui-btn-sm" onClick={() => void copy()}>{copied ? "已复制" : "复制"}</button>
                    </span>
                    <span className="muted">QQ 扫码加群；在手机上可以直接<a href={QQ_GROUP.link} target="_blank" rel="noreferrer">点这里加群</a>。遇到 bug、想要的功能都可以在群里说。</span>
                </div>
            </div>
        </section>
    );
}
