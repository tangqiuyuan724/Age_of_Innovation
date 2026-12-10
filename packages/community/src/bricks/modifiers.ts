// 改数的三块积木（M7-3 清单 v1 第 1~3 项）：都接在引擎 M7-1 留的 modify 上。
import { OFFICIAL_POWER, POWER_TYPES, type Params } from "../catalog/index.js";
import type { Brick } from "./part.js";

/** 建筑能量值：五种建筑各算几点。引擎给的数已经算了附楼（+1），这里只把差的补上 */
export const buildingPower: Brick = (p: Params) => {
    const delta: Partial<Record<string, number>> = {};
    const named: string[] = [];
    for (const [type, name] of POWER_TYPES) {
        const n = p[type] as number;
        if (n === OFFICIAL_POWER[type]) continue;
        delta[type] = n - OFFICIAL_POWER[type];
        named.push(`${name}算 ${n} 点`);
    }
    return {
        lines: [`你的${named.join("、")}能量值（中立的也算，带附楼的再 +1）：组城、吸能、按能量值算分的板块都用这个数`],
        modify: { structurePower: (base, { structure }) => base + (delta[structure.type] ?? 0) },
    };
};

/** 组城最少几座：和别的"少几座就能组城"（宫殿板块 8 的 DIY 版）不叠加，取小的 */
export const cityMin: Brick = (p: Params) => {
    const n = p.n as number;
    return {
        lines: [`${n} 座建筑就能组成城市（能量值的要求不变）`],
        modify: { cityMinBuildings: (base) => Math.min(base, n) },
    };
};

/** 组城时桥算几座、几点。和创新板块"老桥"（每座桥 1 点）不叠加，取大的 */
export const cityBridges: Brick = (p: Params) => {
    const count = p.count as number;
    const power = p.power as number;
    const what = [...(count > 0 ? [`算 ${count} 座建筑`] : []), ...(power > 0 ? [`算 ${power} 点能量值`] : [])];
    return {
        lines: [`组成城市时，连着这组建筑的每座自己的桥${what.join("、")}`],
        modify: {
            ...(count > 0 ? { cityBridgeCount: (base: number) => Math.max(base, count) } : {}),
            ...(power > 0 ? { cityBridgePower: (base: number) => Math.max(base, power) } : {}),
        },
    };
};

/**
 * 宫殿从别的建筑升（造物师；M7-4 清单 v2 第 6 项）：从填的那种建筑（现在只有学校）升宫殿，行会不能再升宫殿。费用照旧。
 * 中立建筑不能升（和引擎本来的规矩一样）：引擎 M7-4 起把要升的那一格（hex）告诉口子，这一格是中立的就不让升
 */
export const palaceFrom: Brick = (p: Params) => {
    const from = p.from as string;
    const name = from === "school" ? "学校" : from;
    return {
        lines: [`宫殿从${name}升（行会不能再升宫殿；费用照旧）`],
        modify: {
            canUpgrade: (base, { state, hex, from: was, to }) => {
                if (to !== "palace") return base;
                return was === from && state.hexes[hex]?.structure?.neutral !== true;
            },
        },
    };
};
