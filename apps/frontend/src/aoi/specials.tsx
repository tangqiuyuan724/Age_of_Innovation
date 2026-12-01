// 特殊行动（橙色八边形）用过以后，在八边形上盖一个叉，和能量行动格一样。
// 引擎在 PlayerState.specialsUsed 里记着这一轮用过的特殊行动（"bonus:板块编号"、"competency:…"、"palace:…"、"innovation:…"、"faction"），
// 每轮开始清空。这里只管"叉画在图上的哪里"：下面是每张图上八边形的中心和大小（占图的宽度、高度的比例），在图上量的。
import type { PlayerState } from "@aoi/engine/aoi";
import { assetUrl, type AssetKind } from "./assets.ts";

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
    innovation: 286 / 172,
    faction: 520 / 352,
    factionDiy: 750 / 508,
};

const BONUS: Spot = { x: 0.52, y: 0.24, d: 0.66 };
const FACTION_SPOT: Record<string, Spot> = { philosophers: { x: 0.127, y: 0.8, d: 0.2 }, psychics: { x: 0.137, y: 0.56, d: 0.22 } };
const FACTION_DIY_SPOT: Record<string, Spot> = { philosophers: { x: 0.127, y: 0.76, d: 0.21 }, psychics: { x: 0.133, y: 0.56, d: 0.22 } };

const SPOTS: Partial<Record<AssetKind, Record<string, Spot>>> = {
    bonus: { spadeAction: BONUS, bridgeAction: BONUS, levelAction: BONUS },
    competency: { actionPower4: { x: 0.5, y: 0.49, d: 0.65 } },
    palace: {
        1: { x: 0.66, y: 0.48, d: 0.36 },
        2: { x: 0.48, y: 0.48, d: 0.36 },
        3: { x: 0.6, y: 0.47, d: 0.34 },
        4: { x: 0.74, y: 0.5, d: 0.36 },
        6: { x: 0.735, y: 0.5, d: 0.36 },
        13: { x: 0.205, y: 0.49, d: 0.33 },
    },
    innovation: { deusExMachina: { x: 0.26, y: 0.41, d: 0.44 }, professors: { x: 0.5, y: 0.41, d: 0.42 } },
    faction: FACTION_SPOT,
    factionDiy: FACTION_DIY_SPOT,
};

/** 引擎里的来源名（specialsUsed 里记的） */
const SOURCE_PREFIX: Partial<Record<AssetKind, string>> = {
    bonus: "bonus", competency: "competency", palace: "palace", innovation: "innovation",
};

/** 这位玩家这一轮用过 kind/id 这张图上的特殊行动了吗 */
export function specialUsed(p: PlayerState | undefined, kind: AssetKind, id: string | number): boolean {
    if (p === undefined) return false;
    const source = kind === "faction" || kind === "factionDiy" ? "faction" : `${SOURCE_PREFIX[kind]}:${id}`;
    return p.specialsUsed.includes(source) && SPOTS[kind]?.[String(id)] !== undefined;
}

/** 叉在图里的位置（占图宽、图高的比例）；这张图上没有特殊行动返回 null */
function spotBox(kind: AssetKind, id: string | number) {
    const s = SPOTS[kind]?.[String(id)];
    if (!s) return null;
    const aspect = ASPECT[kind] ?? 1;
    const size = s.d * 0.78; // 叉（marker/x 那张"已用"的八边形片）比八边形略小一点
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
