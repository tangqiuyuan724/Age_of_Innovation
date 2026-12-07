// 组件图鉴上面那排"官方基础 / 强化包 / DIY 平衡 / 官方扩展 / 民间"：现在看的是哪一套。
// 记在浏览器里（localStorage），下次打开图鉴还是上次选的那套
import { create } from "zustand";

export type CodexEdition = "base" | "enhanced" | "diy" | "expansion" | "community";

export const EDITIONS: { id: CodexEdition; label: string; note: string }[] = [
    { id: "base", label: "官方基础", note: "基础游戏，官方规则" },
    { id: "enhanced", label: "强化包", note: "派系用派系强化包的数值，其余同官方基础" },
    { id: "diy", label: "DIY 平衡", note: "派系（含过去与未来的机械人、城市规划师）、创新板块，和改过的宫殿板块、能力板块、回合奖励板块、书本行动用 DIY 平衡版，其余同官方基础" },
    { id: "expansion", label: "官方扩展", note: "官方基础 + 过去与未来扩展的新组件" },
    { id: "community", label: "民间", note: "玩家自己设计的派系。开局设置里打开「民间派系」，勾上的才会进随机池" },
];

const KEY = "aoi.codexEdition";

function load(): CodexEdition {
    try {
        const v = localStorage.getItem(KEY);
        if (EDITIONS.some((e) => e.id === v)) return v as CodexEdition;
    } catch { /* 隐私模式之类读不了，就用默认的 */ }
    return "base";
}

export const useCodexEdition = create<{ edition: CodexEdition }>(() => ({ edition: load() }));

export function setCodexEdition(edition: CodexEdition) {
    useCodexEdition.setState({ edition });
    try { localStorage.setItem(KEY, edition); } catch { /* 存不了也没关系 */ }
}
