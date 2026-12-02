#!/usr/bin/env python3
"""把 素材/Models 里的 3D 棋子模型（Tabletop Simulator 的 .obj）渲染成图片，
放进 apps/frontend/public/game-assets/piece/，地图、规划板、学科板上的木头棋子都用这些图。

每种棋子 × 8 种颜色（7 种家园地形 + 中立），一张 256 × 256 的透明 PNG，文件名是"种类-颜色.png"。
附楼（紫色楔形块）没有模型，在这里用几个三角形拼出来，只有一张 annex-neutral.png。
所有图用同一个相机、同一个比例：模型的底面中心都落在图上同一个点（ANCHOR），前端按这个点摆。

这里自己写了一个很小的渲染器（只用 numpy 和 Pillow），不用装 3D 软件：
  1. 读 .obj 的顶点和三角形，缩放到规定的大小，底面中心挪到原点
  2. 正交相机从左前上方看过去（仰角 42°），把每个三角形投影到图上
  3. 逐个三角形"涂色"：近的盖住远的（深度缓冲，z-buffer）；每个面按朝向算光照，再叠一层木纹
  4. 先画 4 倍大，再缩小，边缘就不会有锯齿

用法（在仓库根目录运行）：
    python3 tools/assets/render_pieces.py
需要 numpy 和 Pillow。模型和生成的图都不提交（素材/ 和 game-assets/ 在 .gitignore 里）。
"""
from __future__ import annotations

import math
from pathlib import Path
import sys

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "素材" / "Models"
OUT = ROOT / "apps" / "frontend" / "public" / "game-assets" / "piece"

# 种类 -> (模型文件名末尾, 最长的一边有多长)。长度的单位：地图上一格宽 3
PIECES: dict[str, tuple[str, float]] = {
    "workshop": ("EB0F3E.obj", 1.05),
    "guild": ("B1351B.obj", 1.35),
    "school": ("535686.obj", 1.15),
    "university": ("C1B642.obj", 1.5),
    "palace": ("581D4B.obj", 1.5),
    "monument": ("4CAB23.obj", 1.45),
    "tower": ("31DC85.obj", 1.45),
    "scholar": ("HmcSEh.obj", 1.1),
    "marker": ("390895.obj", 0.95),  # 状态标记
    "cube": ("E9B96C.obj", 0.62),  # 轨道标记
}

# 没有模型、在这里直接拼出来的棋子：种类 -> 颜色（只出一种颜色，文件名照样是"种类-neutral.png"）
ANNEX_COLOR = "#8048D0"  # 附楼：紫色楔形块（中立的，谁拿到都一样）

# 棋子的颜色：比地形色（colors.ts 的 TERRAIN_COLOR）更鲜艳，和地图、规划板上印的画面分得开
COLORS: dict[str, str] = {
    "desert": "#FFC414",
    "plains": "#6B3A1C",  # 深巧克力棕：原来的橙棕（#B9531A）打上光以后和荒地的红色分不太开
    "swamp": "#1C1C21",
    "lake": "#1A7BE6",
    "forest": "#12A03C",
    "mountain": "#6E7B8C",  # 石板灰：比山地格子深，也和中立的米白、学科板上浅色的医学塔分得开
    "wasteland": "#EE2418",
    "neutral": "#F1E8D4",
}

SIZE = 256  # 输出图的边长（像素）
SS = 4  # 先画几倍大
HALF = 1.4  # 图的一半对应多长：整张图是 2.8 × 2.8
LOOK = np.array([0.0, 0.45, 0.0])  # 相机看的点
ELEVATION, AZIMUTH = math.radians(42), math.radians(-22)

# 光：上方的天光 + 左上的主光 + 右后方一点冷色的轮廓光（和 three.js 里试出来的样稿一样）
SKY, GROUND = np.array([1.0, 1.0, 1.0]), np.array([0.19, 0.19, 0.22])
KEY_DIR, KEY = np.array([-3.0, 6.0, 4.0]), 1.0
RIM_DIR, RIM = np.array([4.0, 2.0, -3.0]), np.array([0.55, 0.62, 0.72])


def srgb_to_linear(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c: np.ndarray) -> np.ndarray:
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def unit(v: np.ndarray) -> np.ndarray:
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def load_obj(path: Path) -> np.ndarray:
    """读 .obj，返回所有三角形：形状 (三角形数, 3 个顶点, xyz)。多边形按扇形拆成三角形"""
    verts: list[list[float]] = []
    tris: list[tuple[int, int, int]] = []
    for line in path.read_text(errors="ignore").splitlines():
        if line.startswith("v "):
            verts.append([float(x) for x in line.split()[1:4]])
        elif line.startswith("f "):
            # 每个顶点写成 "v/vt/vn"，只要第一个数；负数表示"倒数第几个"
            idx = [int(p.split("/")[0]) for p in line.split()[1:]]
            idx = [i - 1 if i > 0 else len(verts) + i for i in idx]
            for k in range(1, len(idx) - 1):
                tris.append((idx[0], idx[k], idx[k + 1]))
    return np.array(verts)[np.array(tris)]


def normalize(tris: np.ndarray, longest: float) -> np.ndarray:
    """缩放到最长边 = longest，底面中心挪到原点"""
    lo, hi = tris.reshape(-1, 3).min(0), tris.reshape(-1, 3).max(0)
    tris = tris * (longest / (hi - lo).max())
    lo, hi = tris.reshape(-1, 3).min(0), tris.reshape(-1, 3).max(0)
    return tris - np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])


def camera() -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """正交相机：位置、朝前、朝右、朝上三个方向"""
    pos = LOOK + 10 * np.array([math.sin(AZIMUTH) * math.cos(ELEVATION), math.sin(ELEVATION), math.cos(AZIMUTH) * math.cos(ELEVATION)])
    fwd = unit(LOOK - pos)
    right = unit(np.cross(fwd, [0.0, 1.0, 0.0]))
    up = np.cross(right, fwd)
    return pos, fwd, right, up


def anchor() -> tuple[float, float]:
    """原点（棋子底面中心）在图上的位置，0~1。前端 pieces.tsx 的 SPRITE_ANCHOR 要和这个一样"""
    _, _, right, up = camera()
    p = -LOOK
    return (p @ right / HALF + 1) / 2, (1 - p @ up / HALF) / 2


def render(tris: np.ndarray, color: str) -> Image.Image:
    n = SIZE * SS
    pos, fwd, right, up = camera()
    rel = tris - LOOK
    sx = (rel @ right / HALF + 1) / 2 * n  # 屏幕坐标（像素）
    sy = (1 - rel @ up / HALF) / 2 * n
    depth = (tris - pos) @ fwd  # 离相机多远

    # 每个面的朝向（法线）。模型里有的面是反着绕的，统一翻成朝向相机的一面
    normals = unit(np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0]))
    normals[(normals @ fwd) > 0] *= -1

    # 每个面的光照（平涂：一个面一个亮度），在线性颜色空间里算
    albedo = srgb_to_linear(np.array([int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]))
    hemi = GROUND + (SKY - GROUND) * ((normals[:, 1:2] + 1) / 2)
    key = KEY * np.clip(normals @ unit(KEY_DIR), 0, None)[:, None]
    rim = RIM * np.clip(normals @ unit(RIM_DIR), 0, None)[:, None]
    diffuse = albedo * (0.34 * hemi + key + 0.25 * rim)
    # 清漆：主光的一点高光（Blinn-Phong），再加一层朝上的面反射的天光（黑色棋子也看得出形状）
    half = unit(unit(KEY_DIR) - fwd)
    spec = 0.3 * np.clip(normals @ half, 0, None) ** 30 + 0.012 * (normals[:, 1] + 1) / 2

    rgb = np.zeros((n, n, 3))
    zbuf = np.full((n, n), np.inf)
    for t in range(len(tris)):
        x, y, z = sx[t], sy[t], depth[t]
        x0, x1 = max(int(x.min()), 0), min(int(x.max()) + 1, n - 1)
        y0, y1 = max(int(y.min()), 0), min(int(y.max()) + 1, n - 1)
        if x0 > x1 or y0 > y1:
            continue
        px, py = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        # 重心坐标：像素在三角形里面时三个都 ≥ 0
        d = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if abs(d) < 1e-9:
            continue
        w0 = ((y[1] - y[2]) * (px - x[2]) + (x[2] - x[1]) * (py - y[2])) / d
        w1 = ((y[2] - y[0]) * (px - x[2]) + (x[0] - x[2]) * (py - y[2])) / d
        w2 = 1 - w0 - w1
        inside = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
        if not inside.any():
            continue
        pz = w0 * z[0] + w1 * z[1] + w2 * z[2]
        win = zbuf[y0:y1 + 1, x0:x1 + 1]
        draw = inside & (pz < win)
        if not draw.any():
            continue
        win[draw] = pz[draw]
        # 木纹：按这个点在模型上的位置，沿高度方向一圈圈的纹路
        p = w0[..., None] * tris[t, 0] + w1[..., None] * tris[t, 1] + w2[..., None] * tris[t, 2]
        g = np.sin(p[..., 1] * 55 + np.sin(p[..., 0] * 7 + p[..., 2] * 5) * 2.5)
        g2 = np.sin(p[..., 1] * 13 + p[..., 0] * 3)
        grain = (0.95 + 0.035 * g + 0.02 * g2)[..., None]
        rgb[y0:y1 + 1, x0:x1 + 1][draw] = (diffuse[t] * grain + spec[t])[draw]

    alpha = np.isfinite(zbuf).astype(float)
    img = np.dstack([linear_to_srgb(rgb) * 255, alpha * 255]).astype(np.uint8)
    return Image.fromarray(img, "RGBA").resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def wedge(length: float = 0.7, depth: float = 0.5, height: float = 0.42, yaw: float = -100) -> np.ndarray:
    """楔形块（附楼）：底面是长方形，后边高、前边贴地，两头是直角三角形。
    再绕竖直方向转 yaw 度，让一头的三角形和斜面都朝着相机，一眼看得出是楔形"""
    x, z = length / 2, depth / 2
    a, b, c, d = (-x, 0, -z), (x, 0, -z), (x, 0, z), (-x, 0, z)  # 底面四个角（后左、后右、前右、前左）
    e, f = (-x, height, -z), (x, height, -z)  # 后面那条高的棱
    quads = [(a, b, c, d), (a, b, f, e), (e, f, c, d)]  # 底面、后面、斜面
    tris = [(q[0], q[1], q[2]) for q in quads] + [(q[0], q[2], q[3]) for q in quads]
    tris += [(a, d, e), (b, c, f)]  # 左右两个三角形
    t = math.radians(yaw)
    turn = np.array([[math.cos(t), 0, math.sin(t)], [0, 1, 0], [-math.sin(t), 0, math.cos(t)]])
    return np.array(tris, dtype=float) @ turn.T


def find_model(suffix: str) -> Path | None:
    matches = [p for p in MODELS.glob("*.obj") if p.name.endswith(suffix)]
    return matches[0] if len(matches) == 1 else None


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    # 附楼不用模型，先画出来
    render(wedge(), ANNEX_COLOR).save(OUT / "annex-neutral.png", optimize=True)
    made = 1
    print("  annex：楔形块")
    if not MODELS.is_dir():
        print(f"找不到模型文件夹 {MODELS.relative_to(ROOT)}", file=sys.stderr)
        return 1
    missing = []
    for kind, (suffix, longest) in PIECES.items():
        path = find_model(suffix)
        if path is None:
            missing.append(f"{kind}（文件名以 {suffix} 结尾）")
            continue
        tris = normalize(load_obj(path), longest)
        for color_id, color in COLORS.items():
            render(tris, color).save(OUT / f"{kind}-{color_id}.png", optimize=True)
            made += 1
        print(f"  {kind}：{len(tris)} 个三角形")
    ax, ay = anchor()
    print(f"生成了 {made} 张图，放在 {OUT.relative_to(ROOT)}（底面中心在图上 {ax:.4f}, {ay:.4f}）")
    if missing:
        print("缺少这些模型：\n  " + "\n  ".join(missing), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
