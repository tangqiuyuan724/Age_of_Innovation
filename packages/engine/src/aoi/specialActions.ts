// 主行动"特殊行动"：橙色八边形，每轮一次，不用付任何东西。source 说明是哪一个：
//  - "bonus:板块编号"：回合奖励板块上的，有 3 个：免费 1 铲改造并建造、免费建桥、任选学科前进 1 级
//    （过去与未来扩展再加一个：拿 1 个时间旅行板块并放下）
//  - "competency:板块编号"：能力板块上的："获得 4 能量"；过去与未来扩展的"每座行会 1 分、1 金币"
//  - "palace:板块编号"：宫殿板块上的，宫殿建好以后才能用。宫殿板块 3、4 要用 hex 说明对哪座建筑做
//    （开了"DIY 平衡"时用 DIY 版的那一份，见 content/palaceTiles.ts 的 palaceTileDef）
//  - "innovation:板块编号"：创新板块上的，有 2 个：1 铲改造并建造、1 学者和 3 分
//  - "faction"：派系板上的：哲学家 1 本任选颜色的书；通灵者 5 能量（DIY 6 能量），不算主行动
//    （魔术师 DIY 的特殊行动是"做一个已经有人做过的能量行动"，写在 powerActions.ts）
// 特殊行动随时能做（每轮一次），排出来的铲子、建桥、学科前进的决策都可以选放弃。
import { chronoDecision } from "./chrono.js";
import { bonusTileDef } from "./content/bonusTiles.js";
import { COMPETENCIES } from "./content/competencies.js";
import { innovationDef, type InnovationDef } from "./content/innovations.js";
import { palaceTileDef, type PalaceSpecial } from "./content/palaceTiles.js";
import { factionOf } from "./faction.js";
import { activePalace } from "./palace.js";
import { gainResources, scaleBundle } from "./resources.js";
import { checkMainAction, type Applied } from "./turn.js";
import type {
    BonusTileId, CompetencyId, Decision, GameEvent, GameState, HexId, HexState, PlayerState, RuleError, Seat,
} from "./types.js";

/** source 是 "bonus:板块编号"，而且正是这位玩家手上那块：返回板块编号，否则返回 null */
function bonusTileOf(state: GameState, seat: Seat, source: string): BonusTileId | null {
    const tile = state.players[seat].bonusTile;
    return tile !== null && source === `bonus:${tile}` ? tile : null;
}

/** source 是 "competency:板块编号"，而且这位玩家有这块：返回板块编号，否则返回 null */
function competencyOf(state: GameState, seat: Seat, source: string): CompetencyId | null {
    return state.players[seat].competencies.find((c) => source === `competency:${c}`) ?? null;
}

/** source 是 "palace:板块编号"，而且是这位玩家已经建好的宫殿：返回这块宫殿板块的特殊行动，否则返回 undefined */
function palaceSpecialOf(state: GameState, seat: Seat, source: string): PalaceSpecial | undefined {
    const tile = activePalace(state.players[seat]);
    return tile !== null && source === `palace:${tile}` ? palaceTileDef(tile, state.options).special : undefined;
}

/** source 是 "innovation:板块编号"，而且这位玩家有这块：返回这块板块的特殊行动，否则返回 undefined */
function innovationSpecialOf(state: GameState, seat: Seat, source: string): InnovationDef["special"] {
    const tile = state.players[seat].innovations.find((i) => source === `innovation:${i}`);
    return tile === undefined ? undefined : innovationDef(tile, state.options).special;
}

/** source 是 "faction"：返回这位玩家派系的特殊行动；没有返回 undefined */
function factionSpecialOf(state: GameState, seat: Seat, source: string) {
    return source === "faction" ? factionOf(state, seat).special : undefined;
}

/** 能力板块上有没有特殊行动："4 能量"，过去与未来扩展的"每座行会 1 分 1 金币" */
export function competencyHasSpecial(c: CompetencyId): boolean {
    return COMPETENCIES[c].special !== undefined || COMPETENCIES[c].specialPerGuild !== undefined;
}

/** 这个来源有没有特殊行动 */
function hasSpecial(state: GameState, seat: Seat, source: string): boolean {
    if (factionSpecialOf(state, seat, source) !== undefined) return true;
    const tile = bonusTileOf(state, seat, source);
    if (tile !== null) return bonusTileDef(tile, state.options).special !== undefined;
    const competency = competencyOf(state, seat, source);
    if (competency !== null) return competencyHasSpecial(competency);
    if (palaceSpecialOf(state, seat, source) !== undefined) return true;
    return innovationSpecialOf(state, seat, source) !== undefined;
}

/**
 * 宫殿板块 3、4 对 hex 上的建筑做事，检查 hex：
 *  - 3（学校变回行会）：一定要填 hex，是自己的学校（不能是中立的），规划板上还有行会
 *  - 4（工坊免费升成行会）：可以不填（放弃升级），填了就是自己的工坊（不能是中立的），规划板上还有行会
 * 别的特殊行动不能填 hex
 */
function validateHex(state: GameState, seat: Seat, special: PalaceSpecial | undefined, hex: HexId | undefined): RuleError | null {
    const building = special?.building;
    if (building === undefined) return hex === undefined ? null : "bad-move";
    if (hex === undefined) return building === "downgradeSchool" ? "bad-move" : null;
    const s = state.hexes[hex]?.structure;
    if (s === undefined || s === null || s.owner !== seat) return "no-own-building";
    if (s.neutral || s.type !== (building === "downgradeSchool" ? "school" : "workshop")) return "cannot-upgrade";
    if (state.players[seat].buildingsLeft.guild === 0) return "limit-reached";
    return null;
}

export function validateSpecialAction(state: GameState, seat: Seat, source: string, hex?: HexId): RuleError | null {
    const error = checkMainAction(state, seat);
    if (error !== null) return error;
    // 不是自己手上的板块、这个板块没有特殊行动、写错格式
    if (!hasSpecial(state, seat, source)) return "bad-move";
    if (state.players[seat].specialsUsed.includes(source)) return "action-taken";
    return validateHex(state, seat, palaceSpecialOf(state, seat, source), hex);
}

/** 做特殊行动：记下本轮用过了，按种类排一个决策或者直接拿东西。调用前先用 validateSpecialAction 检查 */
export function applySpecialAction(state: GameState, seat: Seat, source: string, hex?: HexId): Applied {
    const pending: Decision[] = [...state.pending];
    const events: GameEvent[] = [];
    let player: PlayerState = { ...state.players[seat], specialsUsed: [...state.players[seat].specialsUsed, source] };
    let hexes = state.hexes;
    let builtHexes = state.turn!.builtHexes;
    const id = `special-${state.version}`;
    const gain = (bundle: Parameters<typeof gainResources>[1]) => {
        const gained = gainResources(player, bundle);
        player = gained.player;
        events.push({ type: "resources", seat, delta: bundle, reason: "specialAction" });
        if (gained.bookChoices > 0) pending.push({ id: `${id}-books`, seat, kind: "bookColor", count: gained.bookChoices });
    };
    /** hex 上自己的建筑换成行会：from 放回规划板，行会从规划板上拿走，算建了一座行会（邻居吸能） */
    const toGuild = (at: HexId): HexState => {
        const h = hexes[at];
        const from = h.structure!.type;
        const left = player.buildingsLeft;
        player = { ...player, buildingsLeft: { ...left, guild: left.guild - 1, [from]: left[from as keyof typeof left] + 1 } };
        builtHexes = [...builtHexes, at];
        return { ...h, structure: { ...h.structure!, type: "guild" } };
    };

    const tile = bonusTileOf(state, seat, source);
    const competency = competencyOf(state, seat, source);
    const palace = palaceSpecialOf(state, seat, source);
    const innovation = innovationSpecialOf(state, seat, source);
    const faction = factionSpecialOf(state, seat, source);
    if (faction !== undefined) {
        gain(faction.gain);
    } else if (tile !== null) {
        const special = bonusTileDef(tile, state.options).special;
        if (special === "spade") pending.push({ id, seat, kind: "spades", spades: 1, canBuild: true });
        if (special === "bridge") pending.push({ id, seat, kind: "bridge" });
        if (special === "level") pending.push({ id, seat, kind: "scienceLevels", levels: 1 });
        if (special === "chrono") pending.push(chronoDecision(id, seat)); // 过去与未来扩展：拿 1 个时间旅行板块并放下
    } else if (competency !== null) {
        const def = COMPETENCIES[competency];
        if (def.special !== undefined) gain(def.special);
        if (def.specialPerGuild !== undefined) {
            // 行会收入（过去与未来扩展）：自己每座行会（中立的也算）
            const guilds = Object.values(state.hexes).filter((h) => h.structure?.owner === seat && h.structure.type === "guild").length;
            if (guilds > 0) gain(scaleBundle(def.specialPerGuild, guilds));
        }
    } else if (palace !== undefined) {
        if (palace.gain !== undefined) gain(palace.gain);
        if (palace.spades !== undefined) pending.push({ id, seat, kind: "spades", spades: palace.spades, canBuild: true });
        if (palace.levels !== undefined) pending.push({ id, seat, kind: "scienceLevels", levels: palace.levels });
        if (palace.building === "downgradeSchool") {
            hexes = { ...hexes, [hex!]: toGuild(hex!) };
            events.push({ type: "downgraded", seat, hex: hex!, from: "school", to: "guild" });
            if (palace.buildingGain !== undefined) gain(palace.buildingGain); // 官方 3 分、1 工具；DIY 版没有
        }
        if (palace.building === "upgradeWorkshop" && hex !== undefined) {
            hexes = { ...hexes, [hex]: toGuild(hex) };
            events.push({ type: "upgraded", seat, hex, from: "workshop", to: "guild" });
        }
    } else if (innovation !== undefined) {
        if (innovation.gain !== undefined) gain(innovation.gain);
        if (innovation.spades !== undefined) pending.push({ id, seat, kind: "spades", spades: innovation.spades, canBuild: true });
    }
    return {
        state: {
            ...state,
            hexes,
            players: state.players.map((p) => (p.seat === seat ? player : p)),
            pending,
            // 通灵者的特殊行动不算主行动：做完还能做这回合的主行动
            turn: { ...state.turn!, mainActionDone: faction?.freeAction !== true, builtHexes },
        },
        events,
    };
}