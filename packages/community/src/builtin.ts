// 野牛族、熔岩族的派系记录（M7-3）。
// M7-1 时还没有派系工坊，这两个写成了代码（src/factions/bison.ts、lava.ts），用来试引擎留的口子。
// M7-3 起它们能用清单拼出来；服务器第一次启动时把这两份记录存进存档（标成收录，作者"内置"），以后和别的自制派系一样在工坊里改。
// 写成代码的版本留着，只给带 c-bison、c-lava 的老对局重放用。两边一模一样由 test/builtin.test.ts 的对照测试守着。
import type { FactionId } from "@aoi/engine/aoi";
import type { FactionRecord } from "./record/index.js";

export interface BuiltinRecord {
    /** 原来写成代码的那个派系的编号：派系板图在素材文件夹 factionCommunity 里就叫这个名字（c-bison.webp） */
    from: FactionId;
    /** 记录。派系板图（art）要等服务器读到图、按图的内容起了文件名才能填，这里先空着 */
    record: FactionRecord;
    /** 人物在派系板图上的位置，和代码版一样 */
    avatar: { x: number; y: number };
}

export const BUILTIN_RECORDS: readonly BuiltinRecord[] = [
    {
        from: "c-bison",
        avatar: { x: 0.57, y: 0.4 },
        record: {
            v: 1, name: "野牛族", art: null,
            start: {}, startScience: { engineering: 1, medicine: 1 }, scienceChoices: 0, startAnnexes: 0, setup: null,
            abilities: [
                { item: "income", params: { gain: { power: 4 } } },
                { item: "buildingPower", params: { workshop: 2, guild: 2, school: 2, university: 3, palace: 3 } },
                { item: "cityMin", params: { n: 3 } },
            ],
            template: null,
        },
    },
    {
        from: "c-lava",
        avatar: { x: 0.56, y: 0.42 },
        record: {
            v: 1, name: "熔岩族", art: null,
            start: { scholars: 1 }, startScience: { banking: 1, engineering: 1 }, scienceChoices: 0, startAnnexes: 0, setup: "palace",
            abilities: [],
            template: null,
        },
    },
];
