// 收入时，按数量：每轮开始发收入之前，版图上自己的每座大学得到奖励（第 1 轮也给；金币、工具、学者、能量、书、学科等级、附楼、解锁、分数都能在表单里改，默认每座 1 学者 1 工具）
export default function ability(kit) {
    return {
        key: "myUniversitysIncome",
        label: "收入时，按数量：版图上自己的每个大学得到学者和工具",
        from: "纳西妲",
        category: "income",
        // 可调的数值：每座大学给什么（默认学者、工具各 1，和原版一样；其余默认 0 不给）
        params: [
            { key: "coins", label: "每座大学给几个金币", kind: "int", min: 0, max: 10, default: 0 },
            { key: "tools", label: "每座大学给几个工具", kind: "int", min: 0, max: 5, default: 1 },
            { key: "scholars", label: "每座大学给几个学者", kind: "int", min: 0, max: 5, default: 1 },
            { key: "power", label: "每座大学给几点能量", kind: "int", min: 0, max: 10, default: 0 },
            { key: "books", label: "每座大学给几本任选颜色的书", kind: "int", min: 0, max: 3, default: 0 },
            { key: "science", label: "每座大学选一门学科前进几级", kind: "int", min: 0, max: 6, default: 0 },
            { key: "annexes", label: "每座大学给几个附楼", kind: "int", min: 0, max: 3, default: 0 },
            { key: "unlocks", label: "每座大学给几个解锁（要开扩展）", kind: "int", min: 0, max: 2, default: 0 },
            { key: "vp", label: "每座大学给几分", kind: "int", min: 0, max: 10, default: 0 },
        ],
        check: (p) => (
            ["coins", "tools", "scholars", "power", "books", "science", "annexes", "unlocks", "vp"]
                .some((k) => Number(p[k] ?? 0) > 0)
                ? null
                : "九样奖励（金币、工具、学者、能量、书、学科等级、附楼、解锁、分数）至少填 1 样"
        ),
        brick(params) {
            // 参数没写（旧记录、旧存档里的参数还是空的）时按默认值算：每座 1 工具 1 学者，其余不给；写了的照写的算（写 0 就是不给）
            const num = (value, fallback) => {
                const n = Number(value);
                return Number.isFinite(n) && value !== undefined && value !== null && value !== "" ? n : fallback;
            };
            const COINS = num(params.coins, 0);
            const TOOLS = num(params.tools, 1);
            const SCHOLARS = num(params.scholars, 1);
            const POWER = num(params.power, 0);
            const BOOKS = num(params.books, 0);
            const SCIENCE = num(params.science, 0);
            const ANNEXES = num(params.annexes, 0);
            const UNLOCKS = num(params.unlocks, 0);
            const VP = num(params.vp, 0);

            // 每座大学的奖励按座数 n 拼成一份效果：资源、附楼、一门学科前进几级（全填 0 时是空效果，give 什么都不做）
            const rewardEffect = (n) => {
                const gain = {};
                if (COINS > 0) gain.coins = COINS * n;
                if (TOOLS > 0) gain.tools = TOOLS * n;
                if (SCHOLARS > 0) gain.scholars = SCHOLARS * n;
                if (POWER > 0) gain.power = POWER * n;
                if (BOOKS > 0) gain.books = BOOKS * n;
                if (VP > 0) gain.vp = VP * n;
                if (UNLOCKS > 0) gain.unlocks = UNLOCKS * n;
                return { gain, annexes: ANNEXES * n, levels: 0, oneLevels: SCIENCE * n, spades: 0, competency: "none" };
            };
            // 奖励写成一句话（按座数 n，只列填了大于 0 的）
            const rewardText = (n) => {
                const parts = [];
                if (COINS > 0) parts.push(`${COINS * n} 金币`);
                if (TOOLS > 0) parts.push(`${TOOLS * n} 工具`);
                if (SCHOLARS > 0) parts.push(`${SCHOLARS * n} 学者`);
                if (POWER > 0) parts.push(`${POWER * n} 能量`);
                if (BOOKS > 0) parts.push(`${BOOKS * n} 本任选颜色的书`);
                if (VP > 0) parts.push(`${VP * n} 分`);
                if (UNLOCKS > 0) parts.push(`${UNLOCKS * n} 个解锁`);
                if (SCIENCE > 0) parts.push(`选一门学科前进 ${SCIENCE * n} 级`);
                if (ANNEXES > 0) parts.push(`${ANNEXES * n} 个附楼`);
                return parts.join("、");
            };

            // 版图上自己的大学有几座（拆过的格子两座挤一格时两座都算；中立建筑算放它的人的，所以自己放的中立大学也算）
            const universitiesOf = (state, seat) => Object.values(state.hexes)
                .flatMap((h) => kit.engine.structuresOn(h))
                .filter((s) => s.owner === seat && s.type === "university").length;

            // 玩家卡片上要显示“现在有几座大学、下一轮收入拿多少”：status 只拿得到玩家本人、看不到地图，
            // 所以把数好的座数记在玩家身上（每一步走完、每轮发收入时顺手更新），给卡片上的“大学收入”那一行用
            const COUNT = "myUniversityIncomeCount";
            const countOf = (player) => Number(kit.ext.get(player, COUNT) ?? 0);
            const syncCount = (state, seat, n) => (countOf(state.players[seat]) === n ? state : kit.ext.set(state, seat, COUNT, n));

            return {
                lines: [
                    `每轮收入时：版图上自己的每座大学得到 ${rewardText(1)}（有几座给几份；自己放的中立大学也算，别人的不算；第 1 轮也给）。`,
                    "玩家卡片上会多一行「大学收入」显示现在有几座、下轮收入拿多少；面板上那个「收入」合计是引擎按规划板算的预览，没算这一项，实际发收入时会加上。",
                ],
                // 玩家卡片上的“派系状态”那一行：现在有几座大学、下一轮收入时能拿多少
                status(player) {
                    const n = countOf(player);
                    if (n <= 0) return [];
                    return [{ label: "大学收入", value: `${rewardText(n)}（${n} 座大学，下轮收入时发）` }];
                },
                // 任何人走完一步：把现在有几座大学记下来（只改显示用的数，不给东西）
                afterMove(state, seat) {
                    const n = universitiesOf(state, seat);
                    return { state: syncCount(state, seat, n), events: [] };
                },
                roundStart(state, seat) {
                    const n = universitiesOf(state, seat);
                    if (n === 0) return { state: syncCount(state, seat, 0), events: [] };
                    // 编号带上轮数和座位，免得一桌有好几个人有这项能力时编号撞上
                    const given = kit.effect.give(state, seat, rewardEffect(n), `brick-${state.version}-r${state.round}-myUniversityIncome-${seat}`);
                    return {
                        state: syncCount(given.state, seat, n),
                        events: [
                            ...given.events,
                            { type: "faction", seat, text: `大学收入：版图上有 ${n} 座大学，得 ${rewardText(n)}` },
                        ],
                    };
                },
            };
        },
    };
}
