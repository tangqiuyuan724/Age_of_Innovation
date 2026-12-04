// 组件图鉴的内容：每一类有哪些组件、叫什么、效果是什么、用哪张图。
// 名字和效果都从引擎的内容表、labels.ts、describe.ts 来，不另记一份：引擎改了规则，图鉴跟着变。
// 加一类：在 CATEGORIES 里加一项（图要先由 tools/assets/make_game_assets.py 生成到 game-assets/ 下）
import {
    BOOK_ACTION_COST, BOOK_ACTION_IDS, BONUS_TILE_IDS, COMPETENCY_IDS, FACTION_IDS, FINAL_ROUND_SCORE_IDS, INNOVATION_IDS,
    PALACE_TILE_IDS, PALACE_TILE_INCOME, PLANNING_DISPLAYS, PLANNING_IDS, POWER_ACTION_COST, ROUND_SCORE_IDS,
    type FactionId, type PlanningId, type PowerActionId,
} from "@aoi/engine/aoi";
import { assetUrl } from "../../aoi/assets.ts";
import { TERRAIN_COLOR } from "../../aoi/colors.ts";
import { describeBundle, factionAbilityLines } from "../../aoi/describe.ts";
import {
    BOOK_ACTION_LABEL, BONUS_TILE_LABEL, CITY_TILE_LABEL, CITY_TILES_IN_ORDER, COMPETENCY_LABEL, DISCIPLINE_NAME, FINAL_ROUND_LABEL,
    PALACE_TILE_EFFECT, POWER_ACTION_LABEL, ROUND_SCORE_LABEL, TERRAIN_NAME, factionName, innovationLabel,
} from "../../aoi/labels.ts";

/** 同一个组件的几个版本（派系：官方 / 强化包 / DIY 平衡；创新板块：基础版 / DIY 平衡），大图里可以切换 */
export interface CodexVariant {
    label: string;
    /** 这个版本的名字跟组件名不一样时填（创新板块两版有几块名字不同） */
    name?: string;
    img: string;
    lines: string[];
}

export interface CodexItem {
    id: string;
    name: string;
    /** 卡片上的一句话（最多显示三行） */
    note: string;
    /** 大图下面的说明，一行一条 */
    lines: string[];
    img: string;
    /** 名字前面的小圆点（规划板：家园地形的颜色） */
    color?: string;
    variants?: CodexVariant[];
}

/**
 * 卡片怎么摆这张图：
 *  portrait  派系板：只截中间的人物（和开局工具的派系卡片一样）
 *  contain   整张图放进卡片，ratio 是卡片图片区的宽高比
 */
export type CodexShape = { kind: "portrait" } | { kind: "contain"; ratio: number };

export interface CodexCategory {
    id: string;
    name: string;
    /** 标题旁边的一句说明 */
    note: string;
    /** 网格一行几张 */
    cols: number;
    shape: CodexShape;
    groups: { title: string | null; items: CodexItem[] }[];
}

const line = (s: string) => s;
const one = (items: CodexItem[]) => [{ title: null, items }];

// ---------- 派系 ----------

/** 派系的说明：照人数 4、指定的派系规则，从引擎的派系表算出来 */
function factionLines(id: FactionId, rules: { enhanced: boolean; diyBalance: boolean }) {
    return factionAbilityLines(id, { playerCount: 4, ...rules });
}

const factions: CodexItem[] = FACTION_IDS.map((id) => {
    const official = factionLines(id, { enhanced: false, diyBalance: false });
    return {
        id, name: factionName(id), note: official.join("；"), lines: official, img: assetUrl("faction", id),
        variants: [
            { label: "官方规则", img: assetUrl("faction", id), lines: official },
            { label: "派系强化包", img: assetUrl("faction", id), lines: factionLines(id, { enhanced: true, diyBalance: false }) },
            { label: "DIY 平衡", img: assetUrl("factionDiy", id), lines: factionLines(id, { enhanced: false, diyBalance: true }) },
        ],
    };
});

// ---------- 规划板 ----------

const STANDARD_GUILD = describeBundle({ power: 1, coins: 2 });

function planningLines(id: PlanningId): string[] {
    const d = PLANNING_DISPLAYS[id];
    const out: string[] = [];
    const science = Object.entries(d.startScience).map(([k, v]) => `${DISCIPLINE_NAME[k as keyof typeof DISCIPLINE_NAME]} ${v}`);
    out.push(`开局：${describeBundle(d.start)}${science.length ? `；学科 ${science.join("、")}` : ""}`);
    if (d.startSailing > 0) out.push(`航行轨从 ${d.startSailing} 级开始`);
    if (d.startSpades > 0) out.push(`所有建筑放完以后，得 ${d.startSpades} 把免费铲子（不能顺带建工坊）`);
    out.push(`基础收入：${describeBundle(d.baseIncome)}`);
    const guild = describeBundle(d.income.guild[0]);
    if (guild !== STANDARD_GUILD) out.push(`第 1 座行会的收入：${guild}`);
    out.push(`推进航行轨：付 ${describeBundle(d.sailingCost)}；奖励 ${d.sailingRewards.slice(1).map((r) => describeBundle(r) || "无").join(" / ")}`);
    out.push(`推进改造轨：付 ${describeBundle(d.terraformingCost)}；奖励 ${d.terraformingRewards.slice(1).map((r) => describeBundle(r) || "无").join(" / ")}`);
    out.push(`研发创新板块另付书：第 1、2、3 块各 ${d.innovationBooks.join("、")} 本`);
    return out;
}

/** 卡片上那一句：这块规划板和别的不一样的地方 */
const PLANNING_NOTE: Record<PlanningId, string> = {
    desert: "建筑放完以后得 1 把免费铲子",
    plains: "推进改造轨更便宜",
    swamp: "开局多 1 个学者",
    lake: "航行轨从 1 级开始",
    forest: "四门学科开局各 1 级",
    mountain: "基础收入多 2 金币；第 1 座行会多 1 金币",
    wasteland: "开局多 1 本书、1 工具；第 2 块创新板块不另付书",
};

const planning: CodexItem[] = PLANNING_IDS.map((id) => ({
    id, name: `${TERRAIN_NAME[id]}规划板`, note: PLANNING_NOTE[id], lines: planningLines(id), img: assetUrl("planning", id), color: TERRAIN_COLOR[id],
}));

// ---------- 板块 ----------

const palaces: CodexItem[] = PALACE_TILE_IDS.map((id) => {
    const income = describeBundle(PALACE_TILE_INCOME[id]);
    const effect = PALACE_TILE_EFFECT[id];
    return {
        id: String(id), name: `宫殿板块 #${id}`, note: effect, img: assetUrl("palace", id),
        lines: [effect, `收入：${income === "" ? "无" : income}`, line("宫殿建好以后才生效")],
    };
});

const innovations: CodexItem[] = INNOVATION_IDS.map((id) => {
    const base = innovationLabel(id, { diyBalance: false });
    const diy = innovationLabel(id, { diyBalance: true });
    const lines = (text: string) => text.split("；");
    return {
        id, name: base.name, note: base.text, lines: lines(base.text), img: assetUrl("innovation", id),
        variants: [
            { label: "基础版", img: assetUrl("innovation", id), lines: lines(base.text) },
            {
                label: "DIY 平衡", name: diy.name === base.name ? undefined : diy.name, img: assetUrl("innovationDiy", id),
                lines: diy.text === base.text ? [...lines(diy.text), "（和基础版一样）"] : lines(diy.text),
            },
        ],
    };
});

const competencies: CodexItem[] = COMPETENCY_IDS.map((id) => ({
    id, name: COMPETENCY_LABEL[id].short, note: COMPETENCY_LABEL[id].text, lines: COMPETENCY_LABEL[id].text.split("；"), img: assetUrl("competency", id),
}));

const bonuses: CodexItem[] = BONUS_TILE_IDS.map((id) => ({
    id, name: BONUS_TILE_LABEL[id].short, note: BONUS_TILE_LABEL[id].text, lines: BONUS_TILE_LABEL[id].text.split("；"), img: assetUrl("bonus", id),
}));

const roundScores: CodexItem[] = ROUND_SCORE_IDS.map((id) => {
    const label = ROUND_SCORE_LABEL[id];
    return { id, name: label.action, note: `轮末：${label.science}`, lines: [label.action, `轮末：${label.science}`], img: assetUrl("roundScore", id) };
});

const finalRounds: CodexItem[] = FINAL_ROUND_SCORE_IDS.map((id) => ({
    id, name: FINAL_ROUND_LABEL[id].replace("最后一轮：", ""), note: FINAL_ROUND_LABEL[id], lines: [FINAL_ROUND_LABEL[id], "盖在第 6 轮回合计分板块的右半边"], img: assetUrl("finalRound", id),
}));

const cities: CodexItem[] = CITY_TILES_IN_ORDER.map((id) => ({
    id, name: CITY_TILE_LABEL[id], note: "另外都拿 1 把钥匙", lines: [CITY_TILE_LABEL[id], "组成城市时拿一张，另外都拿 1 把钥匙"], img: assetUrl("cityTile", id),
}));

const POWER_ACTION_IDS = Object.keys(POWER_ACTION_LABEL) as PowerActionId[];

const powerActions: CodexItem[] = POWER_ACTION_IDS.map((id) => ({
    id, name: POWER_ACTION_LABEL[id], note: `花 ${POWER_ACTION_COST[id]} 能量`, img: assetUrl("powerAction", id),
    lines: [`花 ${POWER_ACTION_COST[id]} 能量：${POWER_ACTION_LABEL[id]}`, "每轮每个格子只能用一次（用过盖叉）"],
}));

const bookActions: CodexItem[] = BOOK_ACTION_IDS.map((id) => ({
    id, name: BOOK_ACTION_LABEL[id], note: `付 ${BOOK_ACTION_COST[id]} 本同色的书`, img: assetUrl("bookAction", id),
    lines: [`付 ${BOOK_ACTION_COST[id]} 本同色的书：${BOOK_ACTION_LABEL[id]}`, "每局摆出 3 个，每轮每个只能用一次"],
}));

// ---------- 分类 ----------

export const CATEGORIES: CodexCategory[] = [
    { id: "faction", name: "派系", note: "点开看完整的派系板；能切换官方 / 强化包 / DIY 平衡", cols: 6, shape: { kind: "portrait" }, groups: one(factions) },
    { id: "planning", name: "规划板", note: "规划板决定家园地形", cols: 3, shape: { kind: "contain", ratio: 1400 / 734 }, groups: one(planning) },
    { id: "palace", name: "宫殿板块", note: "#17 是固定组合开局时每局都在的那块", cols: 4, shape: { kind: "contain", ratio: 400 / 195 }, groups: one(palaces) },
    { id: "innovation", name: "创新板块", note: "每局摆出一部分，付书研发；能切换基础版 / DIY 平衡", cols: 4, shape: { kind: "contain", ratio: 663 / 404 }, groups: one(innovations) },
    { id: "competency", name: "能力板块", note: "学科前进到对应格子时拿", cols: 6, shape: { kind: "contain", ratio: 260 / 251 }, groups: one(competencies) },
    { id: "bonus", name: "回合奖励", note: "每轮 pass 时换一块", cols: 10, shape: { kind: "contain", ratio: 239 / 640 }, groups: one(bonuses) },
    {
        id: "round", name: "回合计分", note: "每局随机摆 6 块，加一块终局回合计分", cols: 4, shape: { kind: "contain", ratio: 360 / 194 },
        groups: [{ title: "回合计分板块", items: roundScores }, { title: "终局回合计分板块", items: finalRounds }],
    },
    { id: "city", name: "城市板块", note: "组成城市时拿", cols: 7, shape: { kind: "contain", ratio: 173 / 200 }, groups: one(cities) },
    {
        id: "action", name: "公共行动", note: "地图下面那一排", cols: 4, shape: { kind: "contain", ratio: 377 / 191 },
        groups: [{ title: "能量行动", items: powerActions }, { title: "书本行动", items: bookActions }],
    },
];

export const CODEX_TOTAL = CATEGORIES.reduce((n, c) => n + c.groups.reduce((m, g) => m + g.items.length, 0), 0);

export function itemsOf(category: CodexCategory): CodexItem[] {
    return category.groups.flatMap((g) => g.items);
}
