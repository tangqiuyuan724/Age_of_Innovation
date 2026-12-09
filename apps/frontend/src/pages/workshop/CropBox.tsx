// 拖框裁图：选好图以后，拖一个固定比例（和派系板一样，750 : 508）的框，框住的那一块就是派系板。
// 框能拖着走，四个角能拉大缩小。点"用这一块"：浏览器把框里的部分画成 750 × 508 的一张图，
// 存成 webp（浏览器存不了 webp 时存成 jpg），再交给派系工坊。原图不上传，也就不会带上原图里的拍摄信息（Exif）。
import { useEffect, useRef, useState } from "react";
import { CUSTOM_BOARD } from "../../aoi/customFactions.ts";

/** 裁出来的图多大（和官方派系板图一样） */
export const BOARD_SIZE = { w: 750, h: 508 } as const;
const RATIO = BOARD_SIZE.w / BOARD_SIZE.h;
/** 框最小多宽（原图像素）；原图比这还窄就是原图的宽 */
const MIN_WIDTH = 120;

/** 框的位置和大小，原图像素。高 = 宽 / RATIO */
interface Frame { x: number; y: number; w: number }

type Corner = "nw" | "ne" | "sw" | "se";

/** 原图里能放下的最大的框，摆在正中间 */
function largestFrame(width: number, height: number): Frame {
    const w = Math.min(width, height * RATIO);
    return { x: (width - w) / 2, y: (height - w / RATIO) / 2, w };
}

/** 把画布存成一张图：先试 webp，浏览器存不了 webp（会给 png）就存 jpg */
async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
    const as = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    const webp = await as("image/webp", 0.86);
    if (webp !== null && webp.type === "image/webp") return webp;
    const jpg = await as("image/jpeg", 0.9);
    if (jpg === null) throw new Error("浏览器没能把图存下来");
    return jpg;
}

/** onFail：浏览器打不开这张图（格式不认识、文件坏了） */
export function CropBox({ src, onDone, onCancel, onFail }: { src: string; onDone: (image: Blob) => void; onCancel: () => void; onFail: () => void }) {
    const imgRef = useRef<HTMLImageElement>(null);
    const [size, setSize] = useState<{ w: number; h: number } | null>(null);
    const [frame, setFrame] = useState<Frame | null>(null);
    const [busy, setBusy] = useState(false);
    /** 正在拖：拖的是整个框还是一个角，按下时指针在原图上的位置和当时的框 */
    const drag = useRef<{ what: "move" | Corner; px: number; py: number; start: Frame } | null>(null);

    useEffect(() => {
        setSize(null);
        setFrame(null);
    }, [src]);

    /** 屏幕上的一点换成原图像素 */
    const toImage = (clientX: number, clientY: number) => {
        const box = imgRef.current!.getBoundingClientRect();
        return { x: ((clientX - box.left) / box.width) * size!.w, y: ((clientY - box.top) / box.height) * size!.h };
    };

    const onDown = (what: "move" | Corner) => (e: React.PointerEvent) => {
        if (frame === null || size === null) return;
        e.preventDefault();
        e.stopPropagation();
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        const p = toImage(e.clientX, e.clientY);
        drag.current = { what, px: p.x, py: p.y, start: frame };
    };
    const onMove = (e: React.PointerEvent) => {
        const d = drag.current;
        if (d === null || size === null) return;
        const p = toImage(e.clientX, e.clientY);
        const s = d.start;
        if (d.what === "move") {
            const x = Math.min(Math.max(s.x + p.x - d.px, 0), size.w - s.w);
            const y = Math.min(Math.max(s.y + p.y - d.py, 0), size.h - s.w / RATIO);
            setFrame({ x, y, w: s.w });
            return;
        }
        // 拉一个角：对面那个角不动，框跟着指针变大变小，比例不变，不出原图
        const right = d.what === "ne" || d.what === "se";
        const bottom = d.what === "sw" || d.what === "se";
        const ax = right ? s.x : s.x + s.w;
        const ay = bottom ? s.y : s.y + s.w / RATIO;
        // 横着拉和竖着拉各算出一个宽度，取平均：只往一个方向拉也跟着变
        const want = ((right ? p.x - ax : ax - p.x) + (bottom ? p.y - ay : ay - p.y) * RATIO) / 2;
        const most = Math.min(right ? size.w - ax : ax, (bottom ? size.h - ay : ay) * RATIO);
        const w = Math.min(Math.max(want, Math.min(MIN_WIDTH, most)), most);
        setFrame({ x: right ? ax : ax - w, y: bottom ? ay : ay - w / RATIO, w });
    };
    const onUp = () => { drag.current = null; };

    const use = async () => {
        if (frame === null || imgRef.current === null) return;
        setBusy(true);
        try {
            const canvas = document.createElement("canvas");
            canvas.width = BOARD_SIZE.w;
            canvas.height = BOARD_SIZE.h;
            const ctx = canvas.getContext("2d")!;
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(imgRef.current, frame.x, frame.y, frame.w, frame.w / RATIO, 0, 0, BOARD_SIZE.w, BOARD_SIZE.h);
            onDone(await encode(canvas));
        } finally {
            setBusy(false);
        }
    };

    const pct = (n: number, of: number) => `${(n / of) * 100}%`;
    return (
        <div className="ws-crop">
            <p className="muted ws-hint">拖着框挪位置，拉四个角改大小。框里就是派系板；最上面那一条（斜线）用不上：左边会画上名字栏，右边空着露出玩家板上印的初始资源。</p>
            <div className="ws-crop-stage" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
                <img
                    ref={imgRef} src={src} alt="要裁的图" draggable={false} onError={onFail}
                    onLoad={(e) => {
                        const w = e.currentTarget.naturalWidth, h = e.currentTarget.naturalHeight;
                        setSize({ w, h });
                        setFrame(largestFrame(w, h));
                    }}
                />
                {size !== null && frame !== null && (
                    <div
                        className="ws-crop-frame" onPointerDown={onDown("move")}
                        style={{ left: pct(frame.x, size.w), top: pct(frame.y, size.h), width: pct(frame.w, size.w), height: pct(frame.w / RATIO, size.h) }}
                    >
                        <i className="ws-crop-strip" style={{ height: `${CUSTOM_BOARD.topStrip * 100}%` }} aria-hidden />
                        {(["nw", "ne", "sw", "se"] as const).map((c) => (
                            <b key={c} className={`ws-crop-handle ${c}`} onPointerDown={onDown(c)} aria-hidden />
                        ))}
                    </div>
                )}
            </div>
            <div className="ws-art-row">
                <button type="button" className="ui-btn ui-btn-primary" disabled={frame === null || busy} onClick={() => void use()}>用这一块</button>
                {size !== null && <button type="button" className="ui-btn ui-btn-quiet" onClick={() => setFrame(largestFrame(size.w, size.h))}>框到最大</button>}
                <button type="button" className="ui-btn ui-btn-quiet" onClick={onCancel}>不换了</button>
                {size !== null && frame !== null && (
                    <small className="muted">原图 {size.w} × {size.h}，框住 {Math.round(frame.w)} × {Math.round(frame.w / RATIO)}，存成 {BOARD_SIZE.w} × {BOARD_SIZE.h}</small>
                )}
            </div>
        </div>
    );
}
