// 电脑玩家：联机的人机对战、本地试玩的"随机走"都用它挑下一步。
// 能走哪些由 getLegalMoves 说了算，这里只负责"挑哪一条"。挑法和 random.test.ts 里的机器人一样。
import { LAST_ROUND } from "./constants.js";
import type { GameState, Move } from "./types.js";

/** 还没做主行动时：能升级的话多大机会去升级；建造和升级加起来多大机会 */
const UPGRADE_CHANCE = 0.6;
const BUILD_OR_UPGRADE_CHANCE = 0.8;

/** 只剩"小动作"（派学者、只改造不建造……）时，多大机会 pass */
const PASS_WHEN_ONLY_MINOR = 0.3;

/** 自由行动：电脑不做，免得来回转换 */
const FREE: Move["t"][] = ["convert", "sacrificePower"];

/**
 * 从能走的指令 moves（getLegalMoves 给的，不能是空的）里挑一条：
 *  - 在做决定：不放弃好处（吸能一定吸，学科前进、建桥、铲子等不选"放弃"），在剩下的里随便挑；
 *    铲子能顺手建工坊就建
 *  - 主行动做完了：结束回合
 *  - 还没做主行动：能建造、升级时多半去建造、升级（地图上东西多，城市、吸能都会出现）。
 *    能升级时 60% 去升级（原来升级和建造混在一起随便挑，只有一半左右），剩下的到 80% 为止去建造
 *    （不能升级时建造占 80%，不能建造时升级占 80%）；
 *    否则看要不要 pass：
 *      - 第 6 轮：pass 拿不到回合奖励板块，提早 pass 没好处，只要还有主行动能做就不 pass
 *      - 别的轮：还有"有意义的行动"（建造、升级、推轨道、能量行动、书本行动、研发、特殊行动）时不主动 pass；
 *        只剩派学者、只改造不建造这类小动作时 30% pass
 *      - 一个主行动都做不了：只能 pass
 *    不 pass 就从主行动里随便挑
 * random 是 [0, 1) 的随机数，不传就用 Math.random；测试里传一个带种子的，每次挑的都一样
 */
export function pickRandomMove(state: GameState, moves: Move[], random: () => number = Math.random): Move {
    const any = (list: Move[]) => list[Math.floor(random() * list.length)];
    if (state.pending.length > 0) {
        const useful = moves.filter((m) => !isDecline(m));
        const pool = useful.length > 0 ? useful : moves;
        const withBuild = pool.filter((m) => m.t === "decide" && m.choice.kind === "spades" && "build" in m.choice && m.choice.build);
        return any(withBuild.length > 0 ? withBuild : pool);
    }
    const end = moves.find((m) => m.t === "endTurn");
    if (end) return end;
    const passes = moves.filter((m) => m.t === "pass");
    // "免费升行会"有不升级的写法：能升的时候不选不升
    const main = moves.filter((m) => m.t !== "pass" && m.t !== "endTurn" && !FREE.includes(m.t))
        .filter((m) => !(m.t === "bookAction" && m.id === "freeGuild" && m.hex === undefined
            && moves.some((x) => x.t === "bookAction" && x.id === "freeGuild" && x.hex !== undefined)));
    const upgrades = main.filter((m) => m.t === "upgrade");
    const builds = main.filter((m) => m.t === "terraformAndBuild" && m.build);
    const r = random();
    if (upgrades.length > 0 && r < UPGRADE_CHANCE) return any(upgrades);
    if (builds.length > 0 && r < BUILD_OR_UPGRADE_CHANCE) return any(builds);
    if (upgrades.length > 0 && r < BUILD_OR_UPGRADE_CHANCE) return any(upgrades);
    if (main.length === 0) return any(passes.length > 0 ? passes : moves);
    if (passes.length > 0 && state.round !== LAST_ROUND && !main.some(isMeaningful) && random() < PASS_WHEN_ONLY_MINOR) return any(passes);
    return any(main);
}

/** 有意义的主行动：有这些可做时电脑不主动 pass。派学者、只改造不建造算"小动作"，不在这里 */
function isMeaningful(m: Move): boolean {
    switch (m.t) {
        case "terraformAndBuild": return m.build;
        case "upgrade":
        case "advanceTrack":
        case "powerAction":
        case "bookAction":
        case "developInnovation":
        case "specialAction":
            return true;
        default:
            return false;
    }
}

/**
 * 放弃好处的选项：吸能选"不要"；学科前进、建桥、用铲子、放中立建筑等选"放弃"（skip）。
 * 电脑有别的可选时不选这些
 */
function isDecline(m: Move): boolean {
    if (m.t !== "decide") return false;
    const c = m.choice;
    if (c.kind === "leech") return !c.accept;
    return "skip" in c && c.skip === true;
}

/**
 * 现在的决定是不是开局摆放：放初始工坊，还有放完工坊以后奥马尔的中立塔、僧侣的大学。
 * 人机对战里，电脑的这几个决定由人替它做（摆在哪儿对整局影响太大，随机放没法玩），别的都由电脑随机走
 */
export function isSetupPlacement(state: GameState): boolean {
    const d = state.pending[0];
    return state.phase === "setup" && d !== undefined && (d.kind === "initialWorkshop" || d.kind === "placeBuilding");
}