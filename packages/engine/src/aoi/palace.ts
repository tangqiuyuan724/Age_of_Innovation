// 宫殿板块的效果（M3-2）。数据在 content/palaceTiles.ts。
//  - 宫殿建好以后才生效：activePalace
//  - 建宫殿时的奖励：palaceBonus。固定组合开局是"升级宫殿 → 选宫殿板块"时给，轮抽开局是升级宫殿时给
//  - 两种新决策：placeBuilding（宫殿板块 16 放行会）、rewardOrder（宫殿板块 15 三份奖励的顺序）
// 特殊行动在 specialActions.ts，pass 在 pass.ts，行动得分在 roundScore.ts，组城条件在 city.ts。
import { occupiedError } from "./chrono.js";
import { ALL_CITY_TILE_IDS } from "./content/cityTiles.js";
import { PALACE_TILES } from "./content/palaceTiles.js";
import { competencyOptions } from "./competency.js";
import { factionCityRewards } from "./faction.js";
import { gainResources } from "./resources.js";
import { advanceTrackFree } from "./tracks.js";
import type { Applied } from "./turn.js";
import type {
    BuildingType, Decision, GameEvent, GameState, HexId, PalaceTileId, PlayerState, RewardPackage, RuleError, Seat,
} from "./types.js";

/** 宫殿已经建好的话，返回宫殿板块编号；还没建好、还没有宫殿板块返回 null */
export function activePalace(p: PlayerState): PalaceTileId | null {
    return p.palaceTile !== null && p.buildingsLeft.palace === 0 ? p.palaceTile : null;
}

/**
 * 建宫殿时的奖励。宫殿还没建好、还没有宫殿板块时什么都不做。
 * 资源马上加；要做选择的排成决策，插在队列最前面
 */
export function palaceBonus(state: GameState, seat: Seat): Applied {
    const tile = activePalace(state.players[seat]);
    if (tile === null) return { state, events: [] };
    const def = PALACE_TILES[tile];
    const id = `palace-${state.version}`;
    let player = state.players[seat];
    const events: GameEvent[] = [];
    const next: Decision[] = [];
    if (def.bonus !== undefined) {
        const gained = gainResources(player, def.bonus);
        player = gained.player;
        events.push({ type: "resources", seat, delta: def.bonus, reason: "palaceBonus" });
        if (gained.bookChoices > 0) next.push({ id: `${id}-books`, seat, kind: "bookColor", count: gained.bookChoices });
    }
    if (def.bonusExtra === "competency") {
        const options = competencyOptions(state, seat);
        if (options.length > 0) next.push({ id, seat, kind: "competency", options });
    }
    if (def.bonusExtra === "cityTile") {
        const options = ALL_CITY_TILE_IDS.filter((t) => (state.board.cityTilesLeft[t] ?? 0) > 0);
        if (options.length > 0) next.push({ id, seat, kind: "cityTile", cityId: -1, options });
    }
    // 宫殿板块 20（过去与未来扩展）：任选学科一共前进几级，一次 1 级分开选
    for (let i = 0; i < (def.bonusLevels ?? 0); i++) next.push({ id: `${id}-level-${i}`, seat, kind: "scienceLevels", levels: 1 });
    if (def.bonusExtra === "guildAnywhere") next.push({ id, seat, kind: "placeBuilding", structure: "guild" });
    if (def.bonusExtra === "spadesBridgesBooks") next.push({ id, seat, kind: "rewardOrder", rewards: ["spades", "bridges", "books"] });
    let after: GameState = {
        ...state, players: state.players.map((q) => (q.seat === seat ? player : q)), pending: [...next, ...state.pending],
    };
    if (def.bonusExtra === "cityTile") {
        // 宫殿板块 11 算组成了一座城市：猫人族、蜥蜴的派系能力也要给
        const city = factionCityRewards(after, seat, -1, `${id}-city`);
        after = city.state;
        events.push(...city.events);
    }
    if (def.freeSailing === undefined) return { state: after, events };
    // 宫殿板块 14：航行轨免费前进
    const sailed = advanceTrackFree(after, seat, "sailing", def.freeSailing, `${id}-sailing`);
    return { state: sailed.state, events: [...events, ...sailed.events] };
}

// ---------- 决策：从规划板上拿一座建筑，放到任意一个空的家园地形格上 ----------

export function validatePlaceBuilding(state: GameState, seat: Seat, hex: HexId): RuleError | null {
    const d = state.pending[0];
    if (d === undefined || d.kind !== "placeBuilding") return "wrong-phase";
    if (d.seat !== seat) return "not-your-decision";
    const p = state.players[seat];
    if (d.neutral !== true && p.buildingsLeft[d.structure as BuildingType] === 0) return "limit-reached";
    const h = state.hexes[hex];
    if (h === undefined) return "bad-move";
    const occupied = occupiedError(state, seat, hex); // 有建筑，或者有别人的时间旅行板块
    if (occupied !== null) return occupied;
    if (h.terrain !== p.homeTerrain) return "not-home-terrain"; // 不能改造
    return null; // 不用在可达范围内
}

/**
 * 放下建筑：算建造（邻居吸能、行动得分、组成城市）。中立建筑（奥马尔开局的塔）不从规划板上拿。
 * 调用前先用 validatePlaceBuilding 检查
 */
export function applyPlaceBuilding(state: GameState, seat: Seat, hex: HexId): Applied {
    const d = state.pending[0];
    if (d.kind !== "placeBuilding") throw new Error("队列第一个不是放建筑");
    const neutral = d.neutral === true;
    const turn = state.turn !== null && state.turn.seat === seat
        ? { ...state.turn, builtHexes: [...state.turn.builtHexes, hex] }
        : state.turn;
    return {
        state: {
            ...state,
            hexes: {
                ...state.hexes,
                [hex]: { ...state.hexes[hex], structure: { owner: seat, type: d.structure, neutral, annex: false, city: null } },
            },
            players: state.players.map((p) => (p.seat === seat && !neutral
                ? { ...p, buildingsLeft: { ...p.buildingsLeft, [d.structure]: p.buildingsLeft[d.structure as BuildingType] - 1 } }
                : p)),
            turn,
            pending: state.pending.slice(1),
        },
        events: [{ type: "built", seat, hex, structure: d.structure }],
    };
}

// ---------- 决策：几份奖励按什么顺序拿 ----------

/** 一份奖励：要排的决策；书直接拿，颜色另外选 */
function rewardPackage(player: PlayerState, seat: Seat, id: string, reward: RewardPackage) {
    if (reward === "spades") {
        return { player, decisions: [{ id, seat, kind: "spades", spades: 2, canBuild: true }] as Decision[], events: [] as GameEvent[] };
    }
    if (reward === "bridges") {
        return { player, decisions: [{ id: `${id}-1`, seat, kind: "bridge" }, { id: `${id}-2`, seat, kind: "bridge" }] as Decision[], events: [] as GameEvent[] };
    }
    const books = { books: { gray: 2 } };
    return {
        player: gainResources(player, books).player,
        decisions: [{ id, seat, kind: "bookColor", count: 2 }] as Decision[],
        events: [{ type: "resources", seat, delta: books, reason: "palaceBonus" }] as GameEvent[],
    };
}

export function validateRewardOrder(state: GameState, seat: Seat, next: RewardPackage): RuleError | null {
    const d = state.pending[0];
    if (d === undefined || d.kind !== "rewardOrder") return "wrong-phase";
    if (d.seat !== seat) return "not-your-decision";
    if (!d.rewards.includes(next)) return "invalid-choice";
    return null;
}

/**
 * 选下一份奖励：这一份的决策排在最前面，做完以后再选下一份（规则：一份做完才能开始下一份）。
 * 只剩一份时不用再选，直接排上。调用前先用 validateRewardOrder 检查
 */
export function applyRewardOrder(state: GameState, seat: Seat, next: RewardPackage): Applied {
    const d = state.pending[0];
    if (d.kind !== "rewardOrder") throw new Error("队列第一个不是选奖励顺序");
    const rest = d.rewards.filter((r) => r !== next);
    const first = rewardPackage(state.players[seat], seat, `${d.id}-${next}`, next);
    let { player } = first;
    const decisions = [...first.decisions];
    const events = [...first.events];
    if (rest.length === 1) {
        const last = rewardPackage(player, seat, `${d.id}-${rest[0]}`, rest[0]);
        player = last.player;
        decisions.push(...last.decisions);
        events.push(...last.events);
    } else if (rest.length > 1) {
        decisions.push({ id: `${d.id}-rest`, seat, kind: "rewardOrder", rewards: rest });
    }
    return {
        state: {
            ...state,
            players: state.players.map((q) => (q.seat === seat ? player : q)),
            pending: [...decisions, ...state.pending.slice(1)],
        },
        events,
    };
}

// ---------- pass ----------

/** 宫殿板块的 pass 奖励：自己地图上每座某种建筑得几分 */
export function palacePassVp(state: GameState, seat: Seat): number {
    const tile = activePalace(state.players[seat]);
    if (tile === null) return 0;
    const def = PALACE_TILES[tile];
    // 宫殿板块 19（过去与未来扩展）：每个城市板块几分
    const cityVp = (def.passCityTileVp ?? 0) * state.players[seat].cityTiles.length;
    const pass = def.pass;
    if (pass === undefined) return cityVp;
    const count = Object.values(state.hexes).filter((h) => h.structure?.owner === seat && h.structure.type === pass.building).length;
    return cityVp + count * pass.vp;
}