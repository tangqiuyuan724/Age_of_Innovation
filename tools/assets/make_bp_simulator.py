#!/usr/bin/env python3
"""把 @月海 做的「大创造时代BP模拟器.html」放进前端，网站上的 #/bp 页面用 iframe 打开它。

原文件放在 素材/大创造时代BP模拟器.html（单文件版：图片以 base64 PNG 内嵌在 window.PAGE_IMAGES 里，约 12 MB）。
这个脚本只做一件事：把内嵌的 PNG 重新压成 WebP（尺寸不变，带透明），其余内容一个字不改，
写到 apps/frontend/public/game-assets/bp-simulator.html。

里面的图是官方美术，所以和别的贴图一样放在 game-assets（.gitignore 里有，不提交），部署时跟着网页一起上去。
月海发了新版本：覆盖 素材/ 里的原文件，再跑一次这个脚本。

用法（在仓库根目录运行）：
    python3 tools/assets/make_bp_simulator.py
需要 Pillow（pip install pillow）。
"""
from __future__ import annotations

import base64
import io
from pathlib import Path
import re
import sys

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "素材" / "大创造时代BP模拟器.html"
OUT = ROOT / "apps" / "frontend" / "public" / "game-assets" / "bp-simulator.html"
QUALITY = 88

DATA_URI = re.compile(r"data:image/png;base64,([A-Za-z0-9+/=]+)")


def to_webp(match: re.Match[str]) -> str:
    png = base64.b64decode(match.group(1))
    img = Image.open(io.BytesIO(png))
    img = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=QUALITY, method=6)
    webp = buf.getvalue()
    if len(webp) >= len(png):   # 压不小就保留原图
        return match.group(0)
    return "data:image/webp;base64," + base64.b64encode(webp).decode("ascii")


def main() -> None:
    if not SRC.exists():
        sys.exit(f"找不到 {SRC.relative_to(ROOT)}，先把月海的 BP 模拟器放进 素材/")
    html = SRC.read_text(encoding="utf-8")
    out, n = DATA_URI.subn(to_webp, html)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(out, encoding="utf-8")
    mb = lambda s: f"{len(s.encode('utf-8')) / 1e6:.1f} MB"
    print(f"BP 模拟器：{n} 张图压成 WebP，{mb(html)} → {mb(out)}，写到 {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
