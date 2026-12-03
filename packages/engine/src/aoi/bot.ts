// 电脑玩家：联机的人机对战、本地试玩的"随机走"都用它挑下一步。
// 能走哪些由 getLegalMoves 说了算，这里只负责"挑哪一条"。挑法和 random.test.ts 里的机器人一样。
import type { GameState, Move } from "./types.js";

/** 还没做主行动时：能升级的话多大机会去升级；建造和升级加起来多大机会 */
const UPGRADE_CHANCE = 0.6;
const BUILD_OR_UPGRADE_CHANCE = 0.8;

/** 自由行动：电脑不做，免得来回转换 */
const FREE: Move["t"][] = ["convert", "sacrificePower"];

/**
 * 从能走的指令 moves（getLegalMoves 给的，不能是空的）里挑一条：
 *  - 在做决定：随便挑
 *  - 主行动做完了：结束回合
 *  - 还没做主行动：能建造、升级时多半去建造、升级（地图上东西多，城市、吸能都会出现）。
 *    能升级时 60% 去升级（原来升级和建造混在一起随便挑，只有一半左右），剩下的到 80% 为止去建造
 *    （不能升级时建造占 80%，不能建造时升级占 80%）；
 *    否则偶尔 pass，别的时候从主行动里随便挑
 * random 是 [0, 1) 的随机数，不传就用 Math.random；测试里传一个带种子的，每次挑的都一样
 */
export function pickRandomMove(state: GameState, moves: Move[], random: () => number = Math.random): Move {
    const any = (list: Move[]) => list[Math.floor(random() * list.length)];
    if (state.pending.length > 0) return any(moves);
    const end = moves.find((m) => m.t === "endTurn");
    if (end) return end;
    const passes = moves.filter((m) => m.t === "pass");
    const main = moves.filter((m) => m.t !== "pass" && m.t !== "endTurn" && !FREE.includes(m.t));
    const upgrades = main.filter((m) => m.t === "upgrade");
    const builds = main.filter((m) => m.t === "terraformAndBuild" && m.build);
    const r = random();
    if (upgrades.length > 0 && r < UPGRADE_CHANCE) return any(upgrades);
    if (builds.length > 0 && r < BUILD_OR_UPGRADE_CHANCE) return any(builds);
    if (upgrades.length > 0 && r < BUILD_OR_UPGRADE_CHANCE) return any(upgrades);
    if (main.length === 0 || (passes.length > 0 && random() < 0.15)) return any(passes.length > 0 ? passes : moves);
    return any(main);
}

/**
 * 现在的决定是不是开局摆放：放初始工坊，还有放完工坊以后奥马尔的中立塔、僧侣的大学。
 * 人机对战里，电脑的这几个决定由人替它做（摆在哪儿对整局影响太大，随机放没法玩），别的都由电脑随机走
 */
export function isSetupPlacement(state: GameState): boolean {
    const d = state.pending[0];
    return state.phase === "setup" && d !== undefined && (d.kind === "initialWorkshop" || d.kind === "placeBuilding");
}