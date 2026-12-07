// 只在开发时用的演示派系"试验族"（c-demo），不是真的民间派系，也不进正式的网页。
// 熔岩族、野牛族都没有专属行动和专属决策，界面上"派系行动"菜单、专属决策的按钮、玩家卡片上的那一行没有东西可以点。
// 这个派系把这几样都用上，方便在本地试玩里点一遍：
//   npm run dev:client 以后打开 http://localhost:3000/?demoFaction#/local ，开局设置里打开"民间派系"，开局方式选"全摆轮抽"，拿"试验族"。
// 网址里没有 ?demoFaction、或者是打包出来的正式网页，都不会登记它（见 src/community.ts）
import { gainResources, registerFaction, type FactionModule, type GameState, type PlayerState, type Seat } from "@aoi/engine/aoi";
import { setAssetUrl } from "../aoi/assets.ts";

/** 派系板的占位图（750 × 508，和别的派系板一样大）：没有美术图，现画一张 */
const BOARD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 750 508">
<rect y="80" width="750" height="428" rx="10" fill="#4a5a6a"/><rect width="340" height="80" rx="6" fill="#e8dcc0"/>
<text x="24" y="56" font-size="44" font-weight="700" fill="#222" font-family="sans-serif">试验族</text>
<circle cx="375" cy="270" r="110" fill="#8fb3c9"/><text x="375" y="290" font-size="64" text-anchor="middle" fill="#1d2a35" font-family="sans-serif">演示</text>
</svg>`;

const marksOf = (p: PlayerState): number => (typeof p.ext?.demoMarks === "number" ? p.ext.demoMarks : 0);

function withPlayer(state: GameState, seat: Seat, player: PlayerState): GameState {
    return { ...state, players: state.players.map((p, i) => (i === seat ? player : p)) };
}
const withMarks = (state: GameState, seat: Seat, marks: number): GameState =>
    withPlayer(state, seat, { ...state.players[seat], ext: { ...state.players[seat].ext, demoMarks: marks } });

const demo: FactionModule = {
    def: { id: "c-demo", start: {}, startScience: { law: 1 }, scienceChoices: 0, startAnnexes: 0 },
    text: {
        name: "试验族",
        lines: [
            "（开发用的演示派系）主行动“采集”：拿 1 个标记",
            "主行动“勘察”：选自己的一座建筑，再从两份奖励里挑一份",
            "自由行动“兑换”：花 1 个标记，换 3 金币或 1 工具",
        ],
        decisions: { reward: "勘察：挑一份奖励" },
    },
    actions(state, seat) {
        const own = Object.keys(state.hexes).filter((id) => state.hexes[id].structure?.owner === seat);
        return [
            { action: "gather", label: "采集：拿 1 个标记", main: true },
            ...(own.length === 0 ? [] : [{ action: "survey", label: "勘察：选自己的一座建筑", main: true, options: own.map((hex) => ({ args: hex, label: "", hex })) }]),
            ...(marksOf(state.players[seat]) === 0 ? [] : [{
                action: "trade", label: "兑换：花 1 个标记", main: false,
                options: [{ args: "coins", label: "换 3 金币" }, { args: "tool", label: "换 1 工具" }],
            }]),
        ];
    },
    applyAction(state, seat, action, args) {
        const marks = marksOf(state.players[seat]);
        if (action === "gather") {
            return { state: withMarks(state, seat, marks + 1), events: [{ type: "faction", seat, text: "采集：拿 1 个标记" }] };
        }
        if (action === "survey") {
            const decision = { id: `demo-reward-${state.version}`, seat, kind: "faction" as const, key: "reward", data: args };
            return { state: { ...state, pending: [decision, ...state.pending] }, events: [{ type: "faction", seat, text: "勘察自己的一座建筑" }] };
        }
        const spent = withMarks(state, seat, marks - 1);
        const player = gainResources(spent.players[seat], args === "coins" ? { coins: 3 } : { tools: 1 }).player;
        return { state: withPlayer(spent, seat, player), events: [{ type: "faction", seat, text: args === "coins" ? "花 1 个标记换 3 金币" : "花 1 个标记换 1 工具" }] };
    },
    choices: () => [{ value: "coins", label: "4 金币" }, { value: "power", label: "3 点能量" }],
    applyChoice(state, seat, _decision, value) {
        const player = gainResources(state.players[seat], value === "coins" ? { coins: 4 } : { power: 3 }).player;
        return { state: withPlayer(state, seat, player), events: [{ type: "faction", seat, text: value === "coins" ? "勘察的奖励：4 金币" : "勘察的奖励：3 点能量" }] };
    },
    status: (player) => [{ label: "标记", value: String(marksOf(player)) }],
};

export function registerDemoFaction(): void {
    registerFaction("c-demo", demo);
    setAssetUrl("factionCommunity", "c-demo", `data:image/svg+xml,${encodeURIComponent(BOARD)}`);
}
