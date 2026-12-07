// 野牛族（民间派系，出自《DIY种族》）。规则怎么读的见 docs/实现计划-M7-1-地基.md 第 2.2 节。
//  - 开局：工程 1 级、医学 1 级
//  - 收入：每轮 4 能量
//  - 你的每座工坊算 2 点能量值（中立工坊也算；带附楼的是 3）：组城、吸能、按能量值算的创新板块都用这个数
//  - 3 座建筑就能组成城市（能量值的要求不变）
import type { FactionModule } from "@aoi/engine/aoi";

const bison: FactionModule = {
    def: {
        id: "c-bison",
        start: {},
        startScience: { engineering: 1, medicine: 1 },
        scienceChoices: 0,
        startAnnexes: 0,
        income: { power: 4 },
    },
    text: {
        name: "野牛族",
        lines: [
            "你的每座工坊算 2 点能量值：组城、吸能、按能量值算分的板块都算",
            "3 座建筑就能组成城市（能量值的要求不变）",
        ],
        avatar: { x: 0.57, y: 0.4 },
    },
    modify: {
        // 引擎给的 base 是工坊 1（带附楼 2）：再加 1
        structurePower: (base, { structure }) => (structure.type === "workshop" ? base + 1 : base),
        // 和别的"3 座就能组城"（宫殿板块 8 的 DIY 版）不叠加：取小的
        cityMinBuildings: (base) => Math.min(base, 3),
    },
};

export default bison;
