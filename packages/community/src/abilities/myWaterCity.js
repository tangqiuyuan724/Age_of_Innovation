// 水上之城（芙宁娜）：在海边（挨着河流格）建造或升级自己的建筑时，得 1 金币和 1 个纯水之源（无上限）
export default function ability(kit) {
    return {
        key: "myWaterCity",
        label: "在水边（挨着河流格）建造或升级时，得 1 金币和 1 个纯水之源（无上限）",
        from: "芙宁娜",
        category: "build",
        params: [],
        brick() {
            // 纯水之源：引擎里没有这个资源，记在玩家身上（歌剧演出的文件里用同一个名字读、扣它）
            const WATER = "myWaterCityWater";
            const waterOf = (player) => Number(kit.ext.get(player, WATER) ?? 0);

            // 格子挨着河流格吗（只按地图相邻算，不算桥）
            const isRiverside = (state, hex) => {
                const geo = kit.engine.geometryOf(state);
                const around = kit.engine.neighbors(geo, hex);
                for (let i = 0; i < around.length; i += 1) {
                    const info = geo.byId[around[i]];
                    if (info && info.river === true) return true;
                }
                return false;
            };

            return {
                lines: [
                    "在水边（挨着河流格的陆地格）建造或升级自己的建筑时，每建/升 1 次得 1 金币和 1 个纯水之源。",
                    "纯水之源没有上限，记在你的玩家信息里，每轮结束不消失；开局摆放的工坊不算。",
                ],
                status(player) {
                    return [{ label: "纯水之源", value: `${waterOf(player)} 个` }];
                },
                afterMove(state, seat, step) {
                    // 开局摆放的工坊不算
                    const move = step.move;
                    if (move && move.t === "decide") {
                        const id = String(move.id ?? "");
                        if (id.startsWith("initialWorkshop-") || id.startsWith("setup-")) return { state, events: [] };
                    }
                    // 这一步里，自己在水边建造、升级了几次
                    let times = 0;
                    for (let i = 0; i < step.events.length; i += 1) {
                        const e = step.events[i];
                        if (e.seat !== seat) continue;
                        if (e.type !== "built" && e.type !== "upgraded") continue;
                        if (isRiverside(state, e.hex)) times += 1;
                    }
                    if (times === 0) return { state, events: [] };
                    const given = kit.give(state, seat, { coins: times }, `brick-${state.version}-myWaterCity`);
                    const water = waterOf(given.state.players[seat]) + times;
                    const next = kit.ext.set(given.state, seat, WATER, water);
                    return {
                        state: next,
                        events: [
                            ...given.events,
                            { type: "faction", seat, text: `水上之城：在水边建造/升级 ${times} 次，得 ${times} 金币和 ${times} 个纯水之源（现在 ${water} 个）` },
                        ],
                    };
                },
            };
        },
    };
}
