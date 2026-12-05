// 实物图片：由 tools/assets/make_game_assets.py 从 Images 文件夹生成到 public/game-assets/。
// 这些图只在你自己电脑上有（不提交、不发布）。整个桌面都靠它们画，
// 某张图加载失败时，Table 顶上会出现"缺少素材"的提示，告诉你运行哪个脚本。
import { create } from "zustand";

export type AssetKind =
    | "faction" | "factionDiy" | "factionEnhanced" | "planning" | "planningCard" | "competency" | "palace" | "bonus" | "bookAction"
    | "roundScore" | "finalRound" | "marker" | "book" | "board" | "terrain" | "powerAction" | "cityTile" | "innovation" | "innovationDiy"
    | "brand" | "token";

/** public 文件夹里的文件，网页上从根路径 / 开始就能访问到 */
export function assetUrl(kind: AssetKind, id: string | number): string {
    return `/game-assets/${kind}/${id}.webp`;
}

/** 过去与未来扩展的创新板块只有一个版本，图放在 innovation 里 */
const EXPANSION_INNOVATION_ART: readonly string[] = ["ponteVecchio", "metropolis", "constitution"];

/** 创新板块的图：开了"DIY 平衡"用 DIY 版（innovationDiy），没开用基础版（innovation）；扩展的 3 块都用 innovation */
export function innovationArt(options: { diyBalance?: boolean }, tile?: string): "innovation" | "innovationDiy" {
    if (tile !== undefined && EXPANSION_INNOVATION_ART.includes(tile)) return "innovation";
    return options.diyBalance === true ? "innovationDiy" : "innovation";
}

/** 过去与未来扩展的派系（只有官方版的图） */
const EXPANSION_FACTION_ART: readonly string[] = ["aristocrats", "mechas", "urbaneers", "riverguards", "libellas", "futurists"];

/** 派系强化包改了派系板的派系（官方素材-种族修正.pdf 里的 3 块）：只有它们有 factionEnhanced 的图 */
const ENHANCED_ART: readonly string[] = ["moles", "navigators", "illusionists"];

/**
 * 派系板的图：开了"DIY 平衡"用 DIY 版（factionDiy）；只开"派系强化包"时，改过的 3 个派系用种族修正版（factionEnhanced）；
 * 别的用官方的（faction）
 */
export function factionArt(options: { enhanced?: boolean; diyBalance?: boolean }, faction: string): "faction" | "factionDiy" | "factionEnhanced" {
    // 过去与未来扩展的派系只有官方版一张图，开了 DIY 平衡、强化包也用它
    if (EXPANSION_FACTION_ART.includes(faction)) return "faction";
    if (options.diyBalance === true) return "factionDiy";
    if (options.enhanced === true && ENHANCED_ART.includes(faction)) return "factionEnhanced";
    return "faction";
}

/** 加载失败的图片地址。有一个就在页面顶上提示一次 */
export const useMissingAssets = create<{ urls: string[] }>(() => ({ urls: [] }));

export function reportMissing(url: string) {
    const { urls } = useMissingAssets.getState();
    if (!urls.includes(url)) useMissingAssets.setState({ urls: [...urls, url] });
}
