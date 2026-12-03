import { useState, type ReactNode } from "react";
import {
    BOOK_ACTION_COST, DISCIPLINES, LAST_ROUND, PLANNING_DISPLAYS, SCHOLAR_SPACE_LEVELS, innovationCost, innovationSpace,
    powerActionCost, terrainDistance, validateMove,
    type BookActionId, type ConversionId, type Discipline, type GameState, type HexId, type InnovationId, type Move, type Seat,
} from "@aoi/engine/aoi";
import { BookActionForm, BookStepper } from "./ActionRow.tsx";
import {
    FREE_KINDS, MENU_LABEL, NO_MENU, innovationTiles, menuKind, menuKinds, menuTargets, movesOf, onlyByFlight, onlyByTunnel,
    type MenuKind, type MenuState,
} from "./actionMenu.ts";
import { describeBundle, innovationBooksText, innovationCostText, innovationTitle } from "./describe.ts";
import {
    BOOK_ACTION_LABEL, CONVERSION_LABEL, DISCIPLINE_NAME, INNOVATION_LABEL, POWER_ACTION_LABEL, STRUCTURE_NAME, TERRAIN_NAME,
    reasonText,
} from "./labels.ts";
import { hexChoices, passChoices, specialActionChoices, type Choice } from "./options.ts";

interface Props {
    state: GameState;
    me: Seat;
    name: (seat: Seat) => string;
    hexName: (id: HexId) => string;
    send: (move: Move) => void;
    /** 引擎给的、me 现在能做的所有指令（getLegalMoves） */
    legal: Move[];
    menu: MenuState;
    onMenu: (menu: MenuState) => void;
    passing: boolean;
    onPassing: (on: boolean) => void;
}

/**
 * 轮到自己、没有人在等决定时的提示条：
 *  1. 先列出能做的几种行动（不带坐标）；
 *  2. 点了一种，列出这种行动的具体选项（哪一格、哪门学科、哪一个），要选格子的在地图上同时描亮框；
 *  3. 选了一格，列出在这一格的几种做法（改几铲、建不建工坊、升成什么……）。
 * 不需要再选的（推进航行轨、能量行动的某一个……）点了直接做。地图格子、行动格、学者格也照样可以直接点
 */
export function MyTurn({ state, me, name, hexName, send, legal, menu, onMenu, passing, onPassing }: Props) {
    const who = <strong>{name(me)}</strong>;
    const back = (to: MenuState) => <button type="button" className="btn btn-quiet btn-small" onClick={() => onMenu(to)}>← 返回</button>;

    if (passing) {
        const choices = passChoices(state, me).filter((c) => c.error === null);
        return (
            <>
                <p className="prompt-text">{who}：pass，选一块回合奖励板块带走（上面的金币一起拿）<span className="prompt-hint">右边亮起来的板块也能点</span></p>
                <span className="prompt-buttons">
                    <button type="button" className="btn btn-quiet btn-small" onClick={() => onPassing(false)}>← 返回</button>
                    {choices.map((c) => <ChoiceButton key={c.label} choice={c} send={send} small />)}
                </span>
            </>
        );
    }

    // 第 3 步：书本行动选好了是哪一个，接着选付哪几本书
    if (menu.kind === "book" && menu.book !== null) {
        return (
            <>
                <p className="prompt-text">{who}：书本行动 · {BOOK_ACTION_LABEL[menu.book]}</p>
                <span className="prompt-buttons">
                    {back({ ...NO_MENU, kind: "book" })}
                    <span className="menu-pop">
                        <BookActionForm key={menu.book} state={state} seat={me} id={menu.book} hexName={hexName} send={send} onCancel={() => onMenu({ ...NO_MENU, kind: "book" })} />
                    </span>
                </span>
            </>
        );
    }

    // 第 3 步：创新板块选好了是哪一块，接着选付哪几本书
    if (menu.kind === "innovation" && menu.innovation !== null) {
        return (
            <>
                <p className="prompt-text">{who}：研发创新 · {INNOVATION_LABEL[menu.innovation].name}</p>
                <span className="prompt-buttons">
                    {back({ ...NO_MENU, kind: "innovation" })}
                    <span className="menu-pop">
                        <InnovationForm
                            key={menu.innovation} state={state} me={me} tile={menu.innovation} legal={legal} send={send}
                            onCancel={() => onMenu({ ...NO_MENU, kind: "innovation" })}
                        />
                    </span>
                </span>
            </>
        );
    }

    // 第 3 步：选好了一格，列出在这一格的做法
    if (menu.kind !== null && menu.hex !== null) {
        const kind = menu.kind;
        const all = hexChoices(state, me, menu.hex, hexName).filter((c) => menuKind(c.move) === kind);
        // 只能飞过去、挖隧道过去的格子：直接去够不着的那几个选项不列
        const reachable = all.filter((c) => c.error !== "not-in-reach");
        const choices = reachable.length > 0 ? reachable : all;
        return (
            <>
                <p className="prompt-text">{who}：{MENU_LABEL[kind]} · {hexName(menu.hex)}<span className="prompt-hint">选一种做法</span></p>
                <span className="prompt-buttons">
                    {back({ ...NO_MENU, kind })}
                    {choices.map((c) => <ChoiceButton key={c.label} choice={c} send={send} showCost />)}
                </span>
            </>
        );
    }

    // 第 2 步：选好了一种行动，列出具体选项
    if (menu.kind !== null) {
        return (
            <>
                <p className="prompt-text">{who}：{MENU_LABEL[menu.kind]}<span className="prompt-hint">{KIND_HINT[menu.kind]}</span></p>
                <span className="prompt-buttons">
                    {back(NO_MENU)}
                    <KindOptions state={state} me={me} hexName={hexName} send={send} legal={legal} kind={menu.kind} onMenu={onMenu} />
                </span>
            </>
        );
    }

    // 第 1 步：能做的几种行动
    const mainDone = state.turn!.mainActionDone;
    const kinds = menuKinds(legal);
    const end = legal.find((m) => m.t === "endTurn");
    return (
        <>
            <p className="prompt-text">
                {who}：{mainDone ? "主行动做完了。还可以做自由行动，然后结束回合" : "做一个主行动"}
                {!mainDone && <span className="prompt-hint">选一种行动，或者直接点地图格子、行动格、学者格</span>}
            </p>
            <span className="prompt-buttons action-bar">
                {ACTION_GROUPS.map((g) => {
                    const ks = g.kinds.filter((k) => kinds.includes(k));
                    if (ks.length === 0) return null;
                    return (
                        <span key={g.label} className={`action-group action-group-${g.id}`}>
                            <span className="action-group-label">{g.label}</span>
                            <span className="action-group-btns">
                                {ks.map((k) => <KindButton key={k} state={state} me={me} send={send} legal={legal} kind={k} onMenu={onMenu} onPassing={onPassing} />)}
                            </span>
                        </span>
                    );
                })}
                {mainDone && (
                    <button type="button" className="btn btn-primary action-end" disabled={end === undefined} onClick={() => end && send(end)}>结束回合</button>
                )}
            </span>
        </>
    );
}

/** 第 1 步的按钮分组：顶栏第二行从左到右 */
const ACTION_GROUPS: { id: string; label: string; kinds: MenuKind[] }[] = [
    { id: "map", label: "地图", kinds: ["build", "upgrade", "annex", "toolBridge"] },
    { id: "board", label: "版图", kinds: ["scholar", "innovation", "power", "book", "special"] },
    { id: "track", label: "轨道", kinds: ["sailing", "terraforming"] },
    { id: "free", label: "自由行动", kinds: ["convert", "riverCity"] },
    { id: "pass", label: "", kinds: ["pass"] },
];

/** 第 2 步提示条上的说明 */
const KIND_HINT: Record<MenuKind, string> = {
    build: "选一格（地图上描了亮框），数字是改成家园地形要几铲",
    upgrade: "选一座建筑（地图上描了亮框）",
    annex: "选一座建筑（地图上描了亮框）",
    scholar: "选一门学科",
    sailing: "",
    terraforming: "",
    power: "选一个能量行动",
    book: "选一个书本行动，再选付哪几本书",
    innovation: "选一块创新板块（右边展示区亮起来的也能点），再选付哪几本书",
    special: "选一个特殊行动；要选建筑的（宫殿板块），直接点地图上亮框的建筑",
    toolBridge: "选桥的一头（地图上描了亮框），再选另一头；桥可以跨过陆地格",
    pass: "",
    riverCity: "选隔着哪一格河：点地图上亮框的河流格，或者点下面的按钮",
    convert: "",
};

/**
 * 第 1 步的一个按钮。不用再选什么的直接做：推进航行轨、推进改造轨、最后一轮的 pass。
 * 转换 / 牺牲能量还是原来那个小面板
 */
function KindButton({ state, me, send, legal, kind, onMenu, onPassing }: {
    state: GameState; me: Seat; send: (move: Move) => void; legal: Move[]; kind: MenuKind;
    onMenu: (menu: MenuState) => void; onPassing: (on: boolean) => void;
}) {
    const display = PLANNING_DISPLAYS[state.players[me].planning];
    const free = FREE_KINDS.includes(kind);
    if (kind === "sailing" || kind === "terraforming") {
        const cost = kind === "sailing" ? display.sailingCost : display.terraformingCost;
        return <MoveButton state={state} me={me} send={send} move={{ t: "advanceTrack", track: kind }} label={MENU_LABEL[kind]} hint={`付 ${describeBundle(cost)}`} />;
    }
    if (kind === "convert") return <FreeActions state={state} me={me} send={send} />;
    if (kind === "pass") {
        if (state.round === LAST_ROUND) {
            const pass = movesOf(legal, "pass")[0];
            return (
                <button type="button" className="btn" title="最后一轮，不拿板块。pass 时碗 II 里的能量自动全部牺牲（每 2 个：1 个移出游戏、1 个进碗 III），碗 III 的能量终局算资源" onClick={() => send(pass)}>pass</button>
            );
        }
        return <button type="button" className="btn" title="这一轮不再行动：选一块回合奖励板块带走" onClick={() => onPassing(true)}>pass…</button>;
    }
    return (
        <button type="button" className="btn" onClick={() => onMenu({ ...NO_MENU, kind })}>
            {MENU_LABEL[kind]}
        </button>
    );
}

/** 第 2 步：这种行动的具体选项 */
function KindOptions({ state, me, hexName, send, legal, kind, onMenu }: {
    state: GameState; me: Seat; hexName: (id: HexId) => string; send: (move: Move) => void; legal: Move[];
    kind: MenuKind; onMenu: (menu: MenuState) => void;
}) {
    const p = state.players[me];
    const pickHex = (hex: HexId) => onMenu({ ...NO_MENU, kind, hex });
    const structureAt = (hex: HexId) => {
        const s = state.hexes[hex]?.structure;
        return s ? STRUCTURE_NAME[s.type] : "";
    };
    switch (kind) {
        case "build":
            return (
                <>
                    {menuTargets(state, me, legal, kind).map((hex) => {
                        const terrain = state.hexes[hex].terrain;
                        const need = terrainDistance(terrain, p.homeTerrain);
                        return (
                            <button key={hex} type="button" className="btn btn-small" onClick={() => pickHex(hex)}>
                                {hexName(hex)}<small>{TERRAIN_NAME[terrain]} · {need === 0 ? "可建" : `${need} 铲`}{onlyByFlight(legal, hex) ? " · 飞" : onlyByTunnel(legal, hex) ? " · 隧道" : ""}</small>
                            </button>
                        );
                    })}
                </>
            );
        case "upgrade":
        case "annex":
        case "toolBridge":
            return (
                <>
                    {menuTargets(state, me, legal, kind).map((hex) => (
                        <button key={hex} type="button" className="btn btn-small" onClick={() => pickHex(hex)}>
                            {hexName(hex)}<small>{structureAt(hex)}</small>
                        </button>
                    ))}
                </>
            );
        case "special": {
            // 不用选建筑的直接做；宫殿板块 3、4 要选一座建筑
            const direct = specialActionChoices(state, me).filter((c) => c.error === null);
            return (
                <>
                    {direct.map((c) => <ChoiceButton key={c.label} choice={c} send={send} small />)}
                    {menuTargets(state, me, legal, kind).map((hex) => (
                        <button key={hex} type="button" className="btn btn-small" onClick={() => pickHex(hex)}>
                            宫殿特殊行动：{hexName(hex)}<small>{structureAt(hex)}</small>
                        </button>
                    ))}
                </>
            );
        }
        case "scholar":
            return (
                <>
                    {DISCIPLINES.map((d) => {
                        const moves = movesOf(legal, kind).filter((m) => m.t === "sendScholar" && m.discipline === d);
                        // 学者格从第 1 格开始放：第 1 格 +3 级，后面的 +2 级。只给能放的第一格，再加上"退回"
                        const space = moves.map((m) => (m.t === "sendScholar" ? m.space : "return")).filter((s): s is number => s !== "return").sort((a, b) => a - b)[0];
                        const back = moves.some((m) => m.t === "sendScholar" && m.space === "return");
                        return (
                            <span key={d} className="menu-group">
                                {space !== undefined && (
                                    <button type="button" className="btn btn-small" onClick={() => send({ t: "sendScholar", discipline: d, space })}>
                                        {DISCIPLINE_NAME[d]} +{SCHOLAR_SPACE_LEVELS[space]} 级<small>学者格第 {space + 1} 格</small>
                                    </button>
                                )}
                                {back && (
                                    <button type="button" className="btn btn-small" onClick={() => send({ t: "sendScholar", discipline: d, space: "return" })}>
                                        {DISCIPLINE_NAME[d]} +1 级<small>学者退回供应区</small>
                                    </button>
                                )}
                            </span>
                        );
                    })}
                </>
            );
        case "power":
            return (
                <>
                    {movesOf(legal, kind).map((m) => m.t === "powerAction" && (
                        <button key={`${m.id}${m.occupied ? "-occupied" : ""}`} type="button" className="btn btn-small" onClick={() => send(m)}
                            title={m.occupied ? "派系特殊行动（每轮一次）：这一格这轮已经有人做过，照样能做" : undefined}>
                            {POWER_ACTION_LABEL[m.id]}{m.occupied ? "（已有人做过）" : ""}<small>花 {powerActionCost(state, me, m.id).power} 能量</small>
                        </button>
                    ))}
                </>
            );
        case "book": {
            const ids = [...new Set(movesOf(legal, kind).map((m) => (m.t === "bookAction" ? m.id : null)))].filter((id): id is BookActionId => id !== null);
            return (
                <>
                    {ids.map((id) => (
                        <button key={id} type="button" className="btn btn-small" onClick={() => onMenu({ ...NO_MENU, kind, book: id })}>
                            {BOOK_ACTION_LABEL[id]}<small>付 {BOOK_ACTION_COST[id]} 本书</small>
                        </button>
                    ))}
                </>
            );
        }
        case "innovation":
            return (
                <>
                    {innovationTiles(legal).map((tile) => {
                        const space = innovationSpace(state, tile)!;
                        return (
                            <button key={tile} type="button" className="btn btn-small" title={innovationTitle(tile)} onClick={() => onMenu({ ...NO_MENU, kind, innovation: tile })}>
                                {INNOVATION_LABEL[tile].name}<small>{innovationBooksText(innovationCost(p, space).books)}</small>
                            </button>
                        );
                    })}
                </>
            );
        case "riverCity":
            return (
                <>
                    {movesOf(legal, kind).map((m) => m.t === "riverCity" && (
                        <button key={m.river} type="button" className="btn btn-small" onClick={() => send(m)}>隔着 {hexName(m.river)}</button>
                    ))}
                </>
            );
        default:
            return null;
    }
}

interface InnovationFormProps {
    state: GameState;
    me: Seat;
    tile: InnovationId;
    legal: Move[];
    send: (move: Move) => void;
    onCancel: () => void;
}

/**
 * 研发创新的表单：每种颜色付几本。一开始先填好引擎给的第一种付法，可以改；
 * 指定颜色的书不够、总数不对时"确定"按钮是灰的
 */
function InnovationForm({ state, me, tile, legal, send, onCancel }: InnovationFormProps) {
    const p = state.players[me];
    const first = legal.find((m) => m.t === "developInnovation" && m.tile === tile);
    const start = first?.t === "developInnovation" ? first.books : {};
    const [books, setBooks] = useState<Record<Discipline, number>>(
        Object.fromEntries(DISCIPLINES.map((x) => [x, start[x] ?? 0])) as Record<Discipline, number>);
    const space = innovationSpace(state, tile);
    if (space === undefined) return null;

    const cost = innovationCost(p, space);
    const need = Object.values(cost.books).reduce((sum, n) => sum + n, 0);
    const total = DISCIPLINES.reduce((sum, x) => sum + books[x], 0);
    const payment = Object.fromEntries(DISCIPLINES.filter((x) => books[x] > 0).map((x) => [x, books[x]]));
    const move: Move = { t: "developInnovation", tile, books: payment };
    const error = validateMove(state, me, move);
    // 界面发出的付法格式一定对，引擎说 bad-move 只会是指定颜色的书不够
    const why = error === null ? null : error === "bad-move" ? "指定颜色的书不够" : reasonText(error);

    return (
        <div className="popover bookform innovform" role="dialog" aria-label={`研发「${INNOVATION_LABEL[tile].name}」：付哪几本书`}>
            <p className="popover-title">研发「{INNOVATION_LABEL[tile].name}」</p>
            <p className="innovform-text">{INNOVATION_LABEL[tile].text}</p>
            <p className="innovform-cost">付：{innovationCostText(cost)}</p>
            <BookStepper books={books} max={(x) => Math.min(p.books[x], books[x] + need - total)} onChange={(x, by) => setBooks({ ...books, [x]: books[x] + by })} />
            <p className="bookform-row">
                <button type="button" className="btn btn-primary" disabled={error !== null} title={why ?? undefined} onClick={() => send(move)}>
                    确定（{total} / {need}）
                </button>
                <button type="button" className="btn" onClick={onCancel}>取消</button>
                {why !== null && total === need && <span className="muted">{why}</span>}
            </p>
        </div>
    );
}

/** 一个选项按钮。引擎说不行的变灰，鼠标悬停显示原因；showCost 时在按钮上写要付什么 */
function ChoiceButton({ choice, send, small = false, showCost = false }: { choice: Choice; send: (move: Move) => void; small?: boolean; showCost?: boolean }) {
    const cost = describeBundle(choice.cost);
    return (
        <button
            type="button" className={small ? "btn btn-small" : "btn"} disabled={choice.error !== null}
            title={choice.error === null ? undefined : reasonText(choice.error)} onClick={() => send(choice.move)}
        >
            {choice.label}{showCost && <small>{cost === "无" ? "免费" : `付 ${cost}`}</small>}
        </button>
    );
}

interface MoveButtonProps {
    state: GameState;
    me: Seat;
    send: (move: Move) => void;
    move: Move;
    label: string;
    hint?: string;
    primary?: boolean;
}

/** 一个"问过引擎"的按钮：不能做时变灰，鼠标悬停显示原因 */
function MoveButton({ state, me, send, move, label, hint, primary = false }: MoveButtonProps) {
    const error = validateMove(state, me, move);
    return (
        <button type="button" className={primary ? "btn btn-primary" : "btn"} disabled={error !== null} title={error === null ? hint : reasonText(error)} onClick={() => send(move)}>
            {label}{hint && <small>{hint}</small>}
        </button>
    );
}

const CONVERSIONS = Object.keys(CONVERSION_LABEL) as ConversionId[];

/** 自由行动：资源转换、牺牲能量。点"转换"弹出一个小面板 */
function FreeActions({ state, me, send }: { state: GameState; me: Seat; send: (move: Move) => void }) {
    const [open, setOpen] = useState(false);
    const [conversion, setConversion] = useState<ConversionId>("power1ToCoin");
    const [times, setTimes] = useState(1);
    const [color, setColor] = useState<Discipline>("banking");
    const [sacrifice, setSacrifice] = useState(1);

    const needsColor = conversion === "power5ToBook" || conversion === "bookToCoin";
    const convertMove: Move = { t: "convert", conversion, times, ...(needsColor ? { color } : {}) };
    const convertError = validateMove(state, me, convertMove);
    const sacrificeMove: Move = { t: "sacrificePower", times: sacrifice };
    const sacrificeError = validateMove(state, me, sacrificeMove);

    const panel: ReactNode = open && (
        <div className="popover free-panel" role="dialog" aria-label="自由行动">
            <p className="free-row">
                <select value={conversion} onChange={(e) => setConversion(e.target.value as ConversionId)} aria-label="转换哪一种">
                    {CONVERSIONS.map((c) => <option key={c} value={c}>{CONVERSION_LABEL[c]}</option>)}
                </select>
                {needsColor && (
                    <select value={color} onChange={(e) => setColor(e.target.value as Discipline)} aria-label="书的颜色">
                        {DISCIPLINES.map((x) => <option key={x} value={x}>{DISCIPLINE_NAME[x]}书</option>)}
                    </select>
                )}
                <input type="number" min={1} max={20} value={times} onChange={(e) => setTimes(Number(e.target.value))} aria-label="转换几次" title="转换几次" />
                <button type="button" className="btn btn-primary" disabled={convertError !== null} title={convertError ? reasonText(convertError) : undefined} onClick={() => send(convertMove)}>转换</button>
            </p>
            <p className="free-row">
                <span title="牺牲 1 次：碗 II 里拿 2 个能量，一个移出游戏，一个放进碗 III">牺牲能量</span>
                <input type="number" min={1} max={12} value={sacrifice} onChange={(e) => setSacrifice(Number(e.target.value))} aria-label="牺牲几次" title="牺牲几次" />
                <span>次</span>
                <button type="button" className="btn btn-primary" disabled={sacrificeError !== null} title={sacrificeError ? reasonText(sacrificeError) : undefined} onClick={() => send(sacrificeMove)}>牺牲</button>
            </p>
            {(convertError || sacrificeError) && (
                <p className="muted">{convertError ? `转换：${reasonText(convertError)}` : ""}{convertError && sacrificeError ? "；" : ""}{sacrificeError ? `牺牲：${reasonText(sacrificeError)}` : ""}</p>
            )}
        </div>
    );

    return (
        <span className="free">
            <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{MENU_LABEL.convert}<small>自由行动</small></button>
            {panel}
        </span>
    );
}
