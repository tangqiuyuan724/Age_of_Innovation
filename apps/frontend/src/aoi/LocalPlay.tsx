import "./aoi.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Seat } from "@aoi/engine/aoi";
import { clearNotice, quitLocalGame, sendLocal, setAutoSpeed, startAuto, stopAuto, undoLocal, useLocalGame, type AutoGoal, type AutoSpeed } from "./localGame.ts";
import { actingSeat } from "./options.ts";
import { Table } from "./Table.tsx";

/**
 * 本地试玩：一台电脑，大家轮流操作，每一步都由你写的引擎判断和执行。
 * extra：顶栏右边多放的按钮（从派系工坊开的试玩，放"回到派系工坊"）
 */
export function LocalPlay({ extra }: { extra?: ReactNode }) {
    const state = useLocalGame((s) => s.state);
    const names = useLocalGame((s) => s.names);
    const steps = useLocalGame((s) => s.steps);
    const notice = useLocalGame((s) => s.notice);
    const auto = useLocalGame((s) => s.auto);

    // 还没开局时的开始页在 pages/LocalPage.tsx
    if (state === null) return null;

    const name = (seat: Seat) => names[seat] || `玩家${seat + 1}`;
    // 该谁操作就以谁的身份操作。正常不会出现"没有人该操作"，万一出现就停在行动顺序第一个人
    const me = actingSeat(state) ?? state.turnOrder[0];

    return (
        <Table
            state={state}
            name={name}
            me={me}
            send={sendLocal}
            log={steps}
            notice={notice}
            onCloseNotice={clearNotice}
            tools={
                <>
                    {/* 正在随机走的时候，"停下"和速度挪到撤销前面 */}
                    {auto !== null && <AutoPlay ended={state.phase === "ended"} />}
                    <button type="button" className="btn btn-icon" title="撤销一步" disabled={steps.length === 0 || auto !== null} onClick={undoLocal}>↶ 撤销</button>
                </>
            }
            more={
                <>
                    {auto === null && <AutoPlay ended={state.phase === "ended"} />}
                    {extra}
                    <button type="button" className="btn btn-quiet" onClick={quitLocalGame}>结束试玩</button>
                </>
            }
        />
    );
}

const AUTO_SPEED_LABEL: [AutoSpeed, string][] = [["slow", "慢"], ["normal", "中"], ["fast", "快"]];

/** 速度：慢 / 中 / 快，三个小按钮 */
function SpeedPicker() {
    const speed = useLocalGame((s) => s.autoSpeed);
    return (
        <span className="seg autoplay-speed" role="radiogroup" aria-label="随机走的速度">
            {AUTO_SPEED_LABEL.map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={speed === k} className={speed === k ? "seg-on" : undefined}
                    title={k === "slow" ? "每步停 0.9 秒，看得清每一步" : k === "normal" ? "每步停 0.4 秒" : "很快，用来跳到后面的局面"}
                    onClick={() => setAutoSpeed(k)}>
                    {label}
                </button>
            ))}
        </span>
    );
}

const AUTO_GOALS: { goal: AutoGoal; label: string }[] = [
    { goal: "step", label: "走一步" },
    { goal: "round", label: "走到下一轮" },
    { goal: "end", label: "走到游戏结束" },
];

/**
 * 随机走：电脑替该操作的人挑一条引擎说能走的指令（getLegalMoves），用来快速走到想看的局面。
 * 走的每一步和手动走的一样记进日志、能撤销、会存档。正在走的时候按钮变成"停下"
 */
function AutoPlay({ ended }: { ended: boolean }) {
    const auto = useLocalGame((s) => s.auto);
    const [open, setOpen] = useState(false);
    // 菜单打开时：点到菜单外面、按 Esc 就关上
    const ref = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        if (!open) return;
        const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
        document.addEventListener("pointerdown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    if (auto !== null) {
        return (
            <span className="autoplay autoplay-on">
                <SpeedPicker />
                <button type="button" className="btn btn-quiet autoplay-running" onClick={stopAuto}>
                    停下<small className="num">已走 {auto.done} 步</small>
                </button>
            </span>
        );
    }
    return (
        <span className="autoplay" ref={ref}>
            <button
                type="button" className="btn btn-quiet" disabled={ended} aria-expanded={open}
                title="电脑替大家随机走，用来快速走到想看的局面" onClick={() => setOpen(!open)}
            >
                随机走…
            </button>
            {open && (
                <span className="popover autoplay-panel" role="menu" aria-label="随机走到哪里">
                    <span className="autoplay-speed-row">速度 <SpeedPicker /></span>
                    {AUTO_GOALS.map(({ goal, label }) => (
                        <button key={goal} type="button" role="menuitem" className="btn" onClick={() => { setOpen(false); startAuto(goal); }}>
                            {label}
                        </button>
                    ))}
                </span>
            )}
        </span>
    );
}
