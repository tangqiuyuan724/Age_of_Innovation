// 开局设置：人数（只有本地试玩要选，联机看房间里几个人）、开局方式（轮抽可以选逆序）、派系规则。
// 联机房间的房主、本地试玩的开始页都用这一块
import type { StartMode } from "../net.ts";
import { FactionRulesField, type FactionRules } from "../aoi/FactionRulesField.tsx";

const MODES: { id: StartMode; name: string; text: string }[] = [
    { id: "sets", name: "固定组合", text: "摆 7 组「规划板 + 派系 + 回合奖励板块」，行动顺序倒过来每人选一组" },
    { id: "draft", name: "轮抽", text: "4 类东西分开摆：规划板随机拿掉 1 块摆 6 块，别的每类比人数多几个，蛇形顺序轮流拿" },
    { id: "draftAll", name: "全摆轮抽", text: "所有规划板、派系、回合奖励板块、宫殿板块都摆出来，蛇形顺序轮流拿" },
];

interface Props {
    mode: StartMode;
    onMode: (mode: StartMode) => void;
    /** 逆序选择：轮抽时后手玩家先拿 */
    reverse: boolean;
    onReverse: (reverse: boolean) => void;
    rules: FactionRules;
    onRules: (rules: FactionRules) => void;
    /** 不传就不显示人数 */
    playerCount?: number;
    onPlayerCount?: (n: number) => void;
}

export function GameSetupForm({ mode, onMode, reverse, onReverse, rules, onRules, playerCount, onPlayerCount }: Props) {
    return (
        <div className="setup-form">
            {playerCount !== undefined && onPlayerCount && (
                <section>
                    <h3 className="ui-kicker">人数</h3>
                    <div className="ui-seg" role="radiogroup" aria-label="人数">
                        {[2, 3, 4, 5].map((n) => (
                            <button key={n} type="button" role="radio" aria-checked={playerCount === n} className={playerCount === n ? "on" : undefined} onClick={() => onPlayerCount(n)}>
                                {n} 人
                            </button>
                        ))}
                    </div>
                    {playerCount === 2 && <p className="muted setup-note">双人局有一个中立派系，终局和你们一起排名区域和学科（它自己不得分）</p>}
                </section>
            )}
            <section>
                <h3 className="ui-kicker">开局方式</h3>
                <div className="mode-picks" role="radiogroup" aria-label="开局方式">
                    {MODES.map((m) => (
                        <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={mode === m.id ? "mode-pick on" : "mode-pick"} onClick={() => onMode(m.id)}>
                            <b>{m.name}</b>
                            <span>{m.text}</span>
                        </button>
                    ))}
                </div>
                {/* 固定组合本来就是行动顺序倒过来（后手先选），只有轮抽要选 */}
                {mode !== "sets" && (
                    <label className="switch reverse-switch">
                        <input type="checkbox" role="switch" checked={reverse} onChange={(e) => onReverse(e.target.checked)} />
                        <span className="switch-track" aria-hidden />
                        <span className="switch-text">
                            <strong>逆序选择</strong>
                            <small>后手玩家先拿：行动顺序最后的人第一个拿，再蛇形往回。不开就是起始玩家先拿</small>
                        </span>
                    </label>
                )}
            </section>
            <section>
                <FactionRulesField value={rules} onChange={onRules} />
            </section>
        </div>
    );
}
