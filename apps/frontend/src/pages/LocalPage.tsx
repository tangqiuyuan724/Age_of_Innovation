import { useState } from "react";
import type { SetupMode } from "@aoi/engine/aoi";
import { Shell } from "../app/Shell.tsx";
import { OFFICIAL_RULES, type FactionRules } from "../aoi/FactionRulesField.tsx";
import { LocalPlay } from "../aoi/LocalPlay.tsx";
import { clearNotice, hasSavedGame, resumeSavedGame, startFromMock, startLocalGame, useLocalGame } from "../aoi/localGame.ts";
import type { StartMode } from "../net.ts";
import { GameSetupForm, type MapChoice } from "../ui/GameSetupForm.tsx";

/** 三种开局方式在引擎里怎么写 */
const SETUP_MODES: Record<StartMode, SetupMode> = {
    sets: { kind: "sets" },
    draft: { kind: "draft", order: "snake" },
    draftAll: { kind: "draft", order: "snake", all: true },
};

/** #/local：还没开局是开始页（套在外壳里），开局以后是整张桌面 */
export function LocalPage() {
    const started = useLocalGame((s) => s.state !== null);
    return started ? <LocalPlay /> : <Shell><LocalStart /></Shell>;
}

/** 本地试玩的开始页：左边开局设置，右边名字、种子和按钮 */
function LocalStart() {
    const notice = useLocalGame((s) => s.notice);
    const [playerCount, setPlayerCount] = useState(3);
    const [mode, setMode] = useState<StartMode>("sets");
    const [reverse, setReverse] = useState(false);
    const [rules, setRules] = useState<FactionRules>(OFFICIAL_RULES);
    // 种子决定这一局的随机结果（派系、板块怎么摆）。同一个种子开出来的局一模一样，方便重现问题
    const [seed, setSeed] = useState(() => `试玩-${Math.floor(Math.random() * 100000)}`);
    const [names, setNames] = useState(["", "", "", "", ""]);
    const [mapId, setMapId] = useState<MapChoice>("aoi-base");
    const saved = hasSavedGame();

    const start = () => {
        const finalNames = names.slice(0, playerCount).map((n, i) => n.trim() || `玩家${i + 1}`);
        // 逆序选择：轮抽的顺序换成逆序蛇形（后手先拿）
        const base = SETUP_MODES[mode];
        const setupMode: SetupMode = base.kind === "draft" && reverse ? { ...base, order: "reverseSnake" } : base;
        startLocalGame({ kind: "new", options: { playerCount, mapId, setupMode, ...rules }, seed }, finalNames);
    };

    return (
        <div className="local">
            <header className="page-head">
                <span className="ui-kicker">不联机</span>
                <h1>本地试玩</h1>
                <p className="muted">
                    不连服务器，一台电脑上轮流操作。每一步都交给你写的引擎：<code>validateMove</code> 说可以才 <code>applyMove</code>。
                </p>
            </header>
            {notice && <p className="ui-notice ui-notice-error" role="alert">{notice}<button type="button" onClick={clearNotice} aria-label="关闭提示">×</button></p>}

            <div className="local-grid">
                <section className="ui-panel ui-pad">
                    <h2 className="panel-heading">开局设置</h2>
                    <GameSetupForm
                        mapId={mapId} onMap={setMapId} mode={mode} onMode={setMode} reverse={reverse} onReverse={setReverse} rules={rules} onRules={setRules}
                        playerCount={playerCount} onPlayerCount={setPlayerCount}
                    />
                </section>

                <section className="ui-panel ui-pad local-side">
                    <h2 className="panel-heading">座位</h2>
                    <div className="local-names">
                        {names.slice(0, playerCount).map((n, i) => (
                            <label key={i} className="field">
                                <span>座位 {i + 1}</span>
                                <input
                                    className="field-input" value={n} maxLength={8} placeholder={`玩家${i + 1}`}
                                    onChange={(e) => setNames(names.map((x, k) => (k === i ? e.target.value : x)))}
                                />
                            </label>
                        ))}
                    </div>
                    <label className="field">
                        <span>随机种子 <small className="muted">同一个种子开出来的局一模一样</small></span>
                        <input className="field-input" value={seed} onChange={(e) => setSeed(e.target.value)} />
                    </label>

                    <button type="button" className="ui-btn ui-btn-primary ui-btn-lg start-btn" onClick={start}>开始（{playerCount} 人）</button>
                    <div className="local-more">
                        {saved && <button type="button" className="ui-btn" onClick={resumeSavedGame}>继续上次的试玩</button>}
                        <button type="button" className="ui-btn ui-btn-quiet" onClick={startFromMock}>从示例局面开始</button>
                    </div>
                    <p className="muted local-note">
                        每一步都存在这个浏览器里（只存开局设置和指令，读档时用引擎从头重放）。改了引擎以后点"继续上次的试玩"，看到的就是新引擎算出来的结果。
                    </p>
                </section>
            </div>
        </div>
    );
}
