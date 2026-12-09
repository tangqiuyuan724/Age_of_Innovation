// 熔岩族（民间派系，出自《DIY种族》）。规则怎么读的见 docs/实现计划-M7-1-地基.md 第 2.3 节。
//  - 开局：银行 1 级、工程 1 级，手上 1 个学者
//  - 不放初始工坊；所有人的初始建筑都放完以后，放一座宫殿，放下就按"建好宫殿"算
//  - 没有别的能力
// M7-3 起这个开局变体是清单里的一项（src/bricks/palaceStart.ts），这里和派系工坊拼出来的熔岩族用同一段代码；
// 两边一模一样由 test/builtin.test.ts 的对照测试守着。
import type { FactionModule } from "@aoi/engine/aoi";
import { PALACE_START_LINES, startPalace } from "../bricks/palaceStart.js";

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
        lines: [...PALACE_START_LINES],
        avatar: { x: 0.56, y: 0.42 },
    },
    setup: { main: [], late: ["palace"] },
    afterMove: (state, seat) => startPalace(state, seat),
};

export default lava;
