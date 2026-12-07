// 特殊行动（橙色八边形）用过以后，在八边形上盖一个叉，和能量行动格一样。
// 引擎在 PlayerState.specialsUsed 里记着这一轮用过的特殊行动（"bonus:板块编号"、"competency:…"、"palace:…"、"innovation:…"、"faction"），
// 每轮开始清空。下面是每张图上八边形的中心和大小（占图的宽度、高度的比例），在图上量的：
// 用过了在这里盖叉；轮到自己、现在能做时，八边形上亮一圈亮边，直接点就做（SpecialHot）。
import { createContext, useContext } from "react";
import { PALACE_TILES, type BookActionId, type Move, type PalaceTileId, type PlayerState, type RuleError, type Seat } from "@aoi/engine/aoi";
import { assetUrl, type AssetKind } from "./assets.ts";
import { sacrificeText, type PowerPlan } from "./options.ts";

interface Spot {
    /** 八边形中心：占图宽、图高的比例 */
    x: number;
    y: number;
    /** 八边形的直径：占图宽的比例 */
    d: number;
}

/** 图的原始像素大小（宽 / 高），用来把"占宽的比例"换成"占高的比例" */
const ASPECT: Partial<Record<AssetKind, number>> = {
    bonus: 239 / 640,
    competency: 260 / 251,
    palace: 400 / 195,
    innovation: 663 / 404,
    innovationDiy: 286 / 172,
    faction: 520 / 352,
    factionDiy: 750 / 508,
    // "DIY 平衡"的板块图生成时统一成了基础板块的尺寸（make_game_assets.py 的 to_base_size）
    palaceDiy: 400 / 195,
    competencyDiy: 260 / 251,
    bonusDiy: 239 / 640,
};

const BONUS: Spot = { x: 0.52, y: 0.24, d: 0.66 };
const FACTION_SPOT: Record<string, Spot> = { philosophers: { x: 0.127, y: 0.8, d: 0.2 }, psychics: { x: 0.137, y: 0.56, d: 0.22 } };
// 魔术师（DIY）：派系板左下角的八边形是"做一个这轮已经有人做过的能量行动"；
// 机械人（DIY，"DIY 平衡"补全第 3 步）同一个位置，书本行动、能量行动都行
const FACTION_DIY_SPOT: Record<string, Spot> = {
    philosophers: { x: 0.127, y: 0.76, d: 0.21 }, psychics: { x: 0.133, y: 0.56, d: 0.22 }, illusionists: { x: 0.127, y: 0.82, d: 0.215 },
    mechas: { x: 0.128, y: 0.822, d: 0.215 },
};

const SPOTS: Partial<Record<AssetKind, Record<string, Spot>>> = {
    bonus: {
        spadeAction: BONUS, bridgeAction: BONUS, levelAction: BONUS,
        // 过去与未来扩展：原图比基础的窄，生成素材时左右补了透明边（make_game_assets.py 的 pad_to_aspect）
        timeTravelAction: { x: 0.521, y: 0.252, d: 0.66 },
    },
    competency: {
        actionPower4: { x: 0.5, y: 0.49, d: 0.65 },
        actionGuildVpCoins: { x: 0.52, y: 0.53, d: 0.75 }, // 过去与未来扩展：行会得分
    },
    // "DIY 平衡"版的「6 能量」（开局工具里的图）
    competencyDiy: { actionPower4: { x: 0.487, y: 0.492, d: 0.66 } },
    palace: {
        1: { x: 0.66, y: 0.48, d: 0.36 },
        2: { x: 0.48, y: 0.48, d: 0.36 },
        3: { x: 0.6, y: 0.47, d: 0.34 },
        4: { x: 0.74, y: 0.5, d: 0.36 },
        6: { x: 0.735, y: 0.5, d: 0.36 },
        13: { x: 0.205, y: 0.49, d: 0.33 },
    },
    // "DIY 平衡"版的宫殿板块（开局工具里的图）：八边形挪到了右边（4、12 号在左边），比官方的大一点
    palaceDiy: {
        1: { x: 0.751, y: 0.48, d: 0.365 },
        2: { x: 0.746, y: 0.48, d: 0.365 },
        3: { x: 0.751, y: 0.48, d: 0.365 },
        4: { x: 0.226, y: 0.487, d: 0.365 },
        6: { x: 0.746, y: 0.482, d: 0.365 },
        12: { x: 0.222, y: 0.487, d: 0.36 },
    },
    innovation: { deusExMachina: { x: 0.27, y: 0.45, d: 0.43 }, professors: { x: 0.51, y: 0.45, d: 0.42 } },
    innovationDiy: { deusExMachina: { x: 0.26, y: 0.41, d: 0.44 }, professors: { x: 0.5, y: 0.41, d: 0.42 } },
    faction: FACTION_SPOT,
    factionDiy: FACTION_DIY_SPOT,
};

/** 引擎里的来源名（specialsUsed 里记的） */
const SOURCE_PREFIX: Partial<Record<AssetKind, string>> = {
    bonus: "bonus", competency: "competency", palace: "palace", innovation: "innovation", innovationDiy: "innovation",
    bonusDiy: "bonus", competencyDiy: "competency", palaceDiy: "palace",
};

/** 引擎里这个特殊行动的来源（specialAction 指令的 source） */
function sourceOf(kind: AssetKind, id: string | number): string {
    return kind === "faction" || kind === "factionDiy" || kind === "factionEnhanced" ? "faction" : `${SOURCE_PREFIX[kind]}:${id}`;
}

/**
 * 桌面上能直接点着做的东西（特殊行动的八边形、规划板上的航行轨和改造轨）要知道：现在谁在操作、引擎允许哪些指令、怎么发。
 * Table 在最外面放一个 PlayContext.Provider；预览页、不轮到自己、正在选 pass 板块时 seat 是 null，什么都不亮
 */
export interface PlayCtx {
    seat: Seat | null;
    legal: readonly Move[];
    send?: (move: Move) => void;
    /** 要选一座建筑的特殊行动（宫殿板块 3、4）：打开行动列表的"特殊行动"，地图上描亮框 */
    pickSpecialHex: () => void;
    /** 魔术师（DIY）的派系特殊行动有好几格能量行动能选：打开行动列表的"能量行动" */
    pickPowerAction: () => void;
    /** 魔术师、机械人（DIY）的派系特殊行动现在能做的几种做法（包括先牺牲能量才够的） */
    occupiedPower: PowerPlan[];
    /** 机械人（DIY）的派系特殊行动现在能做的书本行动（这轮已经有人做过的） */
    occupiedBooks?: BookActionId[];
    /** 打开行动列表的"书本行动"；给了 id 就直接到付书那一步 */
    pickBookAction?: (id?: BookActionId) => void;
    /** 连着发几条（先牺牲能量、再做能量行动） */
    sendSeq?: (moves: Move[]) => void;
    /**
     * 书本行动"免费升行会"：书选好了，正在地图上选升哪个工坊（hex 还没填）。
     * 这时地图上能升的工坊描亮框，点一个就做；不在选的时候是 null
     */
    bookPick: BookMove | null;
    setBookPick: (move: BookMove | null) => void;
    /** 轮到操作的人时：引擎觉得这一步现在能不能走（资源转换的小按钮用） */
    check?: (move: Move) => RuleError | null;
}
export type BookMove = Extract<Move, { t: "bookAction" }>;
export const PlayContext = createContext<PlayCtx>({ seat: null, legal: [], pickSpecialHex: () => {}, pickPowerAction: () => {}, occupiedPower: [], bookPick: null, setBookPick: () => {} });

/** 这张图上的特殊行动现在能不能点：能的话返回点了以后做什么、鼠标停上去的说明 */
function useSpecialAction(p: PlayerState | undefined, kind: AssetKind, id: string | number): { run: () => void; title: string } | null {
    const ctx = useContext(PlayContext);
    const send = ctx.send;
    if (p === undefined || send === undefined || ctx.seat !== p.seat || SPOTS[kind]?.[String(id)] === undefined) return null;
    const source = sourceOf(kind, id);
    // 用过了（盖着叉）、手上有解锁、还没做主行动（过去与未来扩展）：点一下用 1 个解锁拿掉叉
    const unlock = ctx.legal.find((m) => m.t === "unlock" && m.space.kind === "special" && m.space.source === source);
    if (unlock !== undefined) return { run: () => send(unlock), title: "用 1 个解锁拿掉这个特殊行动上的叉（这回合就能再做）" };
    const moves = ctx.legal.filter((m) => m.t === "specialAction" && m.source === source);
    if (moves.length === 0 && source === "faction") {
        // 魔术师（DIY）的派系特殊行动在引擎里不是 specialAction，是"能量行动 + occupied"：做一格这轮已经有人做过的能量行动。
        // 碗 III 不够、但先牺牲几次能量就够的也算能做
        const power = ctx.occupiedPower;
        // 机械人（DIY）还可以做有人做过的书本行动（"书本行动 + occupied"）：有的话先去书本行动那边选
        const books = ctx.occupiedBooks ?? [];
        if (books.length > 0 && ctx.pickBookAction !== undefined) {
            const pick = ctx.pickBookAction;
            const also = power.length > 0 ? "；有人做过的能量行动也能做，在能量行动那一排点" : "";
            return books.length === 1 && power.length === 0
                ? { run: () => pick(books[0]), title: "派系特殊行动：做这轮已经有人做过的那个书本行动，点一下再选付哪几本书" }
                : { run: () => pick(), title: `派系特殊行动：点一下，再选做哪个已经有人做过的书本行动${also}` };
        }
        if (power.length === 1) {
            const { plan, times } = power[0];
            const sendSeq = ctx.sendSeq ?? ((moves: Move[]) => moves.forEach(send));
            return {
                run: () => sendSeq(plan),
                title: `派系特殊行动：做这轮已经有人做过的那个能量行动，点一下就做${times > 0 ? `（碗 III 不够：${sacrificeText(times)}）` : ""}`,
            };
        }
        if (power.length > 1) return { run: ctx.pickPowerAction, title: "派系特殊行动：点一下，再选做哪个已经有人做过的能量行动" };
        return null;
    }
    if (moves.length === 0) return null;
    // 二选一的（宫殿板块 2 的 DIY 版）：点一下，在特殊行动列表里选铲子还是航行；只剩一种能做（航行轨到顶）就直接做
    const picks = moves.filter((m) => m.t === "specialAction" && m.pick !== undefined);
    if (picks.length > 1) return { run: ctx.pickSpecialHex, title: "特殊行动：点一下，再选 2 把免费铲子还是航行轨前进 1 格" };
    if (picks.length === 1) {
        const only = picks[0];
        const what = only.t === "specialAction" && only.pick === "spades" ? "2 把免费铲子（航行轨已经到顶）" : "航行轨前进 1 格";
        return { run: () => send(only), title: `特殊行动：${what}，点一下就做` };
    }
    // 要选建筑的（宫殿板块 3、4），而且现在有建筑能选：点一下，再在地图上选那座建筑
    if (moves.some((m) => m.t === "specialAction" && m.hex !== undefined)) {
        return { run: ctx.pickSpecialHex, title: "特殊行动：点一下，再在地图上点一座亮框的建筑" };
    }
    const direct = moves.find((m) => m.t === "specialAction" && m.hex === undefined);
    if (direct === undefined) return null;
    // 宫殿板块 4 的"不填格子"写法：没有能升级的工坊（行会用完了、或者没有自己的工坊）时，
    // 照样能点、照样用掉这次主行动，但什么都不升。点之前问一下，免得误点浪费一个主行动
    if (needsBuilding(kind, id)) {
        return {
            run: () => {
                if (window.confirm("现在没有可以升级的工坊，做这个特殊行动会用掉一次主行动，但什么都不会升级。确定要做吗？")) send(direct);
            },
            title: "特殊行动：现在没有可以升级的工坊；点了会用掉一次主行动，什么都不升",
        };
    }
    return { run: () => send(direct), title: "特殊行动：点一下就做" };
}

/** 这张图上的特殊行动要不要选一座建筑（宫殿板块 3：学校变回行会；4：工坊升行会） */
function needsBuilding(kind: AssetKind, id: string | number): boolean {
    if (kind !== "palace" && kind !== "palaceDiy") return false;
    return PALACE_TILES[Number(id) as PalaceTileId]?.special?.building !== undefined;
}

/** 这位玩家这一轮用过 kind/id 这张图上的特殊行动了吗 */
export function specialUsed(p: PlayerState | undefined, kind: AssetKind, id: string | number): boolean {
    if (p === undefined) return false;
    return p.specialsUsed.includes(sourceOf(kind, id)) && SPOTS[kind]?.[String(id)] !== undefined;
}

/** 叉在图里的位置（占图宽、图高的比例）；这张图上没有特殊行动返回 null */
function spotBox(kind: AssetKind, id: string | number, scale = 0.78) {
    const s = SPOTS[kind]?.[String(id)];
    if (!s) return null;
    const aspect = ASPECT[kind] ?? 1;
    const size = s.d * scale; // 叉（marker/x 那张"已用"的八边形片）比八边形略小一点；能点的亮框和八边形一样大
    return { left: s.x - size / 2, top: s.y - (size * aspect) / 2, w: size, h: size * aspect };
}

/** 盖在一张 HTML 图片（<img>，宽度撑满父元素）上的叉。父元素要是 position: relative */
export function UsedX({ kind, id }: { kind: AssetKind; id: string | number }) {
    const b = spotBox(kind, id);
    if (!b) return null;
    return (
        <img
            className="special-x" src={assetUrl("marker", "x")} alt="本轮已用" title="这个特殊行动本轮已经用过了" draggable={false}
            style={{ left: `${b.left * 100}%`, top: `${b.top * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
        />
    );
}

/**
 * 盖在 SVG 里一张图上的叉。box 是这张图在 SVG 里占的格子（preserveAspectRatio="xMidYMid meet"：图按比例缩放、居中），
 * 先算出图实际画在哪，再按比例放叉
 */
export function UsedXSvg({ kind, id, box }: { kind: AssetKind; id: string | number; box: { x: number; y: number; w: number; h: number } }) {
    const b = spotBox(kind, id);
    if (!b) return null;
    const aspect = ASPECT[kind] ?? 1;
    const w = Math.min(box.w, box.h * aspect), h = w / aspect;
    const x0 = box.x + (box.w - w) / 2, y0 = box.y + (box.h - h) / 2;
    return (
        <image className="special-x" href={assetUrl("marker", "x")} x={x0 + b.left * w} y={y0 + b.top * h} width={b.w * w} height={b.h * h}>
            <title>这个特殊行动本轮已经用过了</title>
        </image>
    );
}

/** 盖在一张 HTML 图片上、能直接点的特殊行动八边形（亮框一闪一闪）。现在不能做就什么都不画。父元素要是 position: relative */
export function SpecialHot({ p, kind, id }: { p: PlayerState | undefined; kind: AssetKind; id: string | number }) {
    const act = useSpecialAction(p, kind, id);
    const b = spotBox(kind, id, 1);
    if (act === null || b === null) return null;
    return (
        <button
            type="button" className="special-hot" title={act.title} aria-label={act.title}
            style={{ left: `${b.left * 100}%`, top: `${b.top * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
            onClick={(e) => { e.stopPropagation(); act.run(); }}
        />
    );
}

/** 同上，盖在 SVG 里一张图上（box 的意思和 UsedXSvg 的一样） */
export function SpecialHotSvg({ p, kind, id, box }: {
    p: PlayerState | undefined; kind: AssetKind; id: string | number; box: { x: number; y: number; w: number; h: number };
}) {
    const act = useSpecialAction(p, kind, id);
    const b = spotBox(kind, id, 1);
    if (act === null || b === null) return null;
    const aspect = ASPECT[kind] ?? 1;
    const w = Math.min(box.w, box.h * aspect), h = w / aspect;
    const x0 = box.x + (box.w - w) / 2, y0 = box.y + (box.h - h) / 2;
    const cx = x0 + (b.left + b.w / 2) * w, cy = y0 + (b.top + b.h / 2) * h, r = (b.w * w) / 2;
    // 八边形：8 个顶点，第一个转 22.5°，平边朝上
    const pts = Array.from({ length: 8 }, (_, k) => {
        const a = (Math.PI / 4) * k + Math.PI / 8;
        return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
    return (
        <polygon
            className="special-hot-svg" points={pts} role="button" tabIndex={0} aria-label={act.title}
            onClick={act.run} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act.run(); } }}
        >
            <title>{act.title}</title>
        </polygon>
    );
}
