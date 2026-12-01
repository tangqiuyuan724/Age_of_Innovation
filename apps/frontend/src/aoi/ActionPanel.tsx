import { useState, type ReactNode } from "react";
import {
    DISCIPLINES, bridgeOptions, swapTowerOptions, validateMove,
    type Decision, type DecisionChoice, type Discipline, type GameState, type HexId, type Move, type Seat,
} from "@aoi/engine/aoi";
import { MyTurn } from "./ActionMenu.tsx";
import { BookStepper } from "./ActionRow.tsx";
import type { MenuState } from "./actionMenu.ts";
import { describeDecision } from "./describe.ts";
import { winnerText } from "./FinalScoreSheet.tsx";
import { REWARD_PACKAGE_LABEL, reasonText } from "./labels.ts";

interface Props {
    state: GameState;
    /** 现在由谁操作；只读预览时为 null */
    actor: Seat | null;
    name: (seat: Seat) => string;
    hexName: (id: HexId) => string;
    send?: (move: Move) => void;
    /** 引擎给的、actor 现在能做的所有指令（getLegalMoves），行动列表用 */
    legal: Move[];
    /** 行动列表停在哪一步 */
    menu: MenuState;
    onMenu: (menu: MenuState) => void;
    /** 正在选 pass 时拿哪块回合奖励板块 */
    passing: boolean;
    onPassing: (on: boolean) => void;
    /** 游戏结束后重新打开终局计分表 */
    onShowFinal?: () => void;
}

/** 现在要等 actor 做事吗（轮到 TA 行动，或者第一个决定是 TA 的） */
function isMine(state: GameState, actor: Seat | null, send: unknown): boolean {
    const d = state.pending[0];
    return send !== undefined && actor !== null && (d !== undefined ? d.seat === actor : state.turn?.seat === actor);
}

/**
 * 顶栏中间那一句：现在轮到谁、要做什么。轮到操作的人时前面有一块金色的"轮到你"。
 * 只是说明，按钮都在底部抽屉的行动面板（ActionPanel）里
 */
export function StatusLine({ state, actor, name, send }: { state: GameState; actor: Seat | null; name: (seat: Seat) => string; send?: unknown }) {
    const d = state.pending[0];
    const turn = state.turn;
    const mine = isMine(state, actor, send);
    let text: ReactNode;
    if (state.phase === "ended") {
        text = <>游戏结束{state.finalScores && <>：<strong>{winnerText(state.finalScores, name)}</strong></>}</>;
    } else if (d !== undefined) {
        text = <><strong>{name(d.seat)}</strong>{mine ? "：" : " 正在决定："}{describeDecision(d, name)}</>;
    } else if (turn) {
        text = mine
            ? turn.mainActionDone
                ? <><strong>{name(turn.seat)}</strong>：主行动做完了，还可以做自由行动，然后结束回合</>
                : <><strong>{name(turn.seat)}</strong>：做一个主行动<span className="status-hint">在下面选一种行动，或者直接点地图格子、行动格、学者格</span></>
            : <><strong>{name(turn.seat)}</strong> 正在行动</>;
    } else {
        text = "等待下一步";
    }
    return (
        <p className={mine ? "status status-mine" : "status"} aria-live="polite">
            {mine && <span className="status-badge">轮到你</span>}
            <span className="status-text">{text}</span>
        </p>
    );
}

/**
 * 底部抽屉右边的行动面板：
 * 轮到自己时是行动列表（ActionMenu.tsx），有人在等决定时是这个决定的说明和选项，轮到别人时写在等谁。
 * 地图格子、行动格、学者格、板块也可以直接在桌面上点
 */
export function ActionPanel({ state, actor, name, hexName, send, legal, menu, onMenu, passing, onPassing, onShowFinal }: Props) {
    const d = state.pending[0];
    const turn = state.turn;
    const mine = isMine(state, actor, send);

    let body: ReactNode;
    if (state.phase === "ended") {
        body = (
            <>
                <p className="prompt-text">游戏结束{state.finalScores && <>：<strong>{winnerText(state.finalScores, name)}</strong></>}</p>
                {onShowFinal && <span className="prompt-buttons"><button type="button" className="btn" onClick={onShowFinal}>看终局计分</button></span>}
            </>
        );
    } else if (d !== undefined) {
        const waiting = state.pending.length - 1;
        body = (
            <>
                <p className="prompt-text">
                    <strong>{name(d.seat)}</strong>
                    {mine ? "：" : " 正在决定："}{describeDecision(d, name)}
                    {waiting > 0 && <span className="prompt-queue">后面还有 {waiting} 个决定</span>}
                </p>
                {mine && <DecisionControls state={state} d={d} hexName={hexName} send={send!} />}
            </>
        );
    } else if (turn) {
        body = mine
            ? <MyTurn state={state} me={actor!} name={name} hexName={hexName} send={send!} legal={legal} menu={menu} onMenu={onMenu} passing={passing} onPassing={onPassing} />
            : <p className="actions-wait">等待 <strong>{name(turn.seat)}</strong> 行动…</p>;
    } else {
        body = <p className="actions-wait">等待下一步</p>;
    }

    return (
        <section className={mine ? "actions actions-mine" : "actions"} aria-label="行动">
            <h3 className="actions-title">{mine ? "轮到你 · 行动" : "行动"}</h3>
            <div className="actions-body">{body}</div>
        </section>
    );
}

/** 第一个决定的选择按钮。地图、学科板、板块上能点的，这里只给提示 */
function DecisionControls({ state, d, hexName, send }: {
    state: GameState; d: Decision; hexName: (id: HexId) => string; send: (move: Move) => void;
}) {
    /** 一个选项按钮：先问引擎这个回应行不行，不行就变灰，鼠标悬停显示原因 */
    const option = (key: string, choice: DecisionChoice, label: ReactNode, primary = false) => {
        const move: Move = { t: "decide", id: d.id, choice };
        const error = validateMove(state, d.seat, move);
        return (
            <button key={key} type="button" className={primary ? "btn btn-primary" : "btn"} disabled={error !== null} title={error === null ? undefined : reasonText(error)} onClick={() => send(move)}>
                {label}
            </button>
        );
    };
    const hint = (text: string) => <span className="prompt-hint">{text}</span>;

    switch (d.kind) {
        case "leech":
            return <span className="prompt-buttons">{option("yes", { kind: "leech", accept: true }, "接受", true)}{option("no", { kind: "leech", accept: false }, "不要")}</span>;
        case "scienceLevels":
            return <span className="prompt-buttons">{hint("在学科板上点一条轨道")}{option("skip", { kind: "scienceLevels", skip: true }, "放弃")}</span>;
        case "bookColor":
            return <BookColorPicker key={d.id} count={d.count} onDone={(books) => send({ t: "decide", id: d.id, choice: { kind: "bookColor", books } })} />;
        case "competency":
            return <span className="prompt-buttons">{hint("在右边的能力板块里点一张亮起来的")}</span>;
        case "palaceTile":
            return <span className="prompt-buttons">{hint("在右边点一块宫殿板块")}</span>;
        case "cityTile":
            return <span className="prompt-buttons">{hint("在右边点一种城市板块")}</span>;
        case "initialWorkshop":
            return <span className="prompt-buttons">{hint("在地图上点一个金框格子")}</span>;
        case "spades":
            return <span className="prompt-buttons">{hint(`在地图上点一个金框格子${d.canBuild ? "，可以顺带建工坊" : ""}`)}{option("skip", { kind: "spades", skip: true }, "放弃")}</span>;
        case "bridge": {
            // 能架的桥一般没几座，直接列成按钮；也可以在地图上点桥的一头
            const options = bridgeOptions(state, d.seat);
            return (
                <span className="prompt-buttons">
                    {options.length === 0 && hint("没有能架桥的地方，只能放弃")}
                    {options.map((o) => option(`${o.a}-${o.b}`, { kind: "bridge", a: o.a, b: o.b }, `${hexName(o.a)}—${hexName(o.b)}`))}
                    {option("skip", { kind: "bridge", skip: true }, "放弃建桥")}
                </span>
            );
        }
        case "neutralBuilding":
            return <span className="prompt-buttons">{hint("在地图上点一个金框格子；不是家园地形的话要用工具买铲子")}{option("skip", { kind: "neutralBuilding", skip: true }, "不放")}</span>;
        case "placeBuilding":
            // 开局放的塔（奥马尔）、大学（僧侣）不能不放
            return (
                <span className="prompt-buttons">
                    {hint("在地图上点一个金框格子（自己家园地形的空格，哪里都行）")}
                    {state.phase !== "setup" && option("skip", { kind: "placeBuilding", skip: true }, "不放")}
                </span>
            );
        case "swapTower":
            return (
                <span className="prompt-buttons">
                    {swapTowerOptions(state, d.seat).map((o) => option(`${o.tower}-${o.guild}`, { kind: "swapTower", tower: o.tower, guild: o.guild }, `塔 ${hexName(o.tower)} ⇄ 行会 ${hexName(o.guild)}`))}
                    {option("skip", { kind: "swapTower", skip: true }, "不对调")}
                </span>
            );
        case "rewardOrder":
            return <span className="prompt-buttons">{d.rewards.map((r) => option(r, { kind: "rewardOrder", next: r }, REWARD_PACKAGE_LABEL[r]))}</span>;
        case "pickSet":
        case "draftPick":
            return <span className="prompt-buttons">{hint("在左边选")}</span>;
        default: {
            const unhandled: never = d;
            return unhandled;
        }
    }
}

/** 选书的颜色：每种颜色加减，加起来等于 count 本才能确定 */
function BookColorPicker({ count, onDone }: { count: number; onDone: (books: Partial<Record<Discipline, number>>) => void }) {
    const [books, setBooks] = useState<Record<Discipline, number>>({ banking: 0, law: 0, engineering: 0, medicine: 0 });
    const total = DISCIPLINES.reduce((sum, x) => sum + books[x], 0);
    return (
        <span className="prompt-buttons">
            <BookStepper books={books} max={(x) => books[x] + count - total} onChange={(x, by) => setBooks({ ...books, [x]: books[x] + by })} />
            {/* 只把选了的颜色发出去，日志里就不会出现"0 本银行书" */}
            <button type="button" className="btn btn-primary" disabled={total !== count}
                onClick={() => onDone(Object.fromEntries(DISCIPLINES.filter((x) => books[x] > 0).map((x) => [x, books[x]])))}>
                确定（{total} / {count}）
            </button>
        </span>
    );
}
