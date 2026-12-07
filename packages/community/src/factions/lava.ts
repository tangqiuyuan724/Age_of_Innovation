// 熔岩族（民间派系，出自《DIY种族》）。规则怎么读的见 docs/实现计划-M7-1-地基.md 第 2.3 节。
//  - 开局：银行 1 级、工程 1 级，手上 1 个学者
//  - 不放初始工坊；所有人的初始建筑都放完以后，放一座宫殿（不算建造：不吸能、不计分）
//  - 宫殿放下以后照"建好宫殿"办：固定组合开局马上选一块宫殿板块；轮抽开局抽到的那块马上生效。
//    板块上"建宫殿时"的一次性奖励照给，板块的收入第 1 轮就有
//  - 奖励里的铲子是开局的铲子：只能改造，不能顺带建工坊、不能另外买铲子（和规划板开局送的铲子、僧侣开局拿的能力板块给的铲子一样）
//  - 没有别的能力
import { palaceBonus, type Applied, type FactionModule, type GameState, type Seat } from "@aoi/engine/aoi";

/** 记在玩家的 ext 里：开局的宫殿已经按"建好宫殿"处理过了 */
const DONE = "lavaPalace";

/** 开局摆放一结束（熔岩族的宫殿是最后放的几件之一），接上宫殿板块的流程。只做一次 */
function startPalace(state: GameState, seat: Seat): Applied {
    const player = state.players[seat];
    if (state.phase === "setup" || player.ext?.[DONE] === true) return { state, events: [] };
    const marked: GameState = {
        ...state,
        players: state.players.map((p) => (p.seat === seat ? { ...p, ext: { ...p.ext, [DONE]: true } } : p)),
    };
    // 固定组合开局：还没有宫殿板块，排一个"选宫殿板块"的决策在最前面（和升级出宫殿时一样；选了以后引擎给建宫殿的奖励）
    if (player.palaceTile === null) {
        const options = marked.board.palaceTilesAvailable;
        if (options.length === 0) return { state: marked, events: [] };
        return {
            state: { ...marked, pending: [{ id: `palaceTile-${state.version}`, seat, kind: "palaceTile", options }, ...marked.pending] },
            events: [],
        };
    }
    // 轮抽开局：板块早就在手上，现在宫殿有了，马上给建宫殿的奖励
    return palaceBonus(marked, seat);
}

/**
 * 第 1 轮的行动阶段开始之前（开局摆放刚结束、收入还没发完的这一段）拿到的铲子，都算开局的铲子：
 * 把"能建工坊、能买铲子"关掉。引擎给宫殿板块的铲子时当它是行动阶段拿的，所以这里改过来
 */
function setupSpades(state: GameState, seat: Seat): GameState {
    if (state.round !== 1 || state.phase !== "income") return state;
    const mine = (d: GameState["pending"][number]) => d.seat === seat && d.kind === "spades" && d.canBuild;
    if (!state.pending.some(mine)) return state;
    return { ...state, pending: state.pending.map((d) => (mine(d) ? { ...d, canBuild: false } : d)) };
}

const lava: FactionModule = {
    def: {
        id: "c-lava",
        start: { scholars: 1 },
        startScience: { banking: 1, engineering: 1 },
        scienceChoices: 0,
        startAnnexes: 0,
    },
    text: {
        name: "熔岩族",
        lines: [
            "开局不放工坊。所有人的初始建筑放完以后，在一块空的家园地形上放你的宫殿",
            "宫殿一放下就按建好宫殿算：拿宫殿板块和它建宫殿时的奖励（奖励里的铲子只能改造，不能顺带建工坊）",
        ],
        avatar: { x: 0.56, y: 0.42 },
    },
    setup: { main: [], late: ["palace"] },
    afterMove(state, seat) {
        const started = startPalace(state, seat);
        return { state: setupSpades(started.state, seat), events: started.events };
    },
};

export default lava;
