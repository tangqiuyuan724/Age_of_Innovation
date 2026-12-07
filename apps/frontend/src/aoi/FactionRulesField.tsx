// 开局设置里的开关：过去与未来扩展；派系强化包、DIY 平衡（都默认关）。本地试玩和联机房间的开局设置都用这一块
import type { SetupOptions } from "@aoi/engine/aoi";

/** 几个开关的值 */
export type FactionRules = Required<Pick<SetupOptions, "enhanced" | "diyBalance" | "expansion">>;

export const OFFICIAL_RULES: FactionRules = { enhanced: false, diyBalance: false, expansion: false };

/**
 * 几个开关写进开局设置。界面上"DIY 平衡"只有一个开关：开了就是派系、创新板块（diyBalance）
 * 和宫殿、回合奖励板块、书本行动等（diyTiles）都用 DIY 版。联机房间由服务器照这个规矩写（GameRoom.ts）
 */
export function rulesToOptions(rules: FactionRules): Pick<SetupOptions, "enhanced" | "diyBalance" | "diyTiles" | "expansion"> {
    return { enhanced: rules.enhanced, diyBalance: rules.diyBalance, diyTiles: rules.diyBalance, expansion: rules.expansion };
}

type Switch = { key: keyof FactionRules; name: string; text: string };

/** 扩展：现在做好了哪些写在说明里，后面几课做完一样就加进去 */
const EXPANSION: Switch = {
    key: "expansion",
    name: "过去与未来扩展",
    text: "Future & Past。现在能用：解锁（主行动前花 1 个，拿掉一个行动格上的叉）；时间旅行（放一个板块占住格子、扩大可达范围，以后在上面建造拿回学者，终局每个扣 5 分）；新的回合奖励板块、书本行动、宫殿板块 18~20、城市板块、创新板块（老桥、大都会、宪法）；能力板块 17 种里随机拿掉 5 种；6 个新派系：贵族、机械人、城市规划师、河流守卫、蜻蜓人、未来人",
};

const SWITCHES: Switch[] = [
    {
        key: "enhanced",
        name: "派系强化包",
        text: "魔术师做能量行动 2、3 人局得 1 分，4、5 人局得 2 分；航海家在河边建工坊多 1 金币；鼹鼠挖隧道得 2 + 人数分",
    },
    {
        key: "diyBalance",
        name: "DIY 平衡",
        text: "照开局工具：除了发明家、哲学家，10 个派系都改了（开局资源、能力），派系板也换成 DIY 版的图；创新板块也用 DIY 版（11 块数值不同，不开时用基础版）；宫殿板块 1~9、11、12、15，能力板块「4 能量」（改成 6 能量、不算主行动），回合奖励板块「能量和金币」，书本行动「金币」「行会得分」也用 DIY 版（改过的换成 DIY 版的图）；过去与未来扩展的机械人（书本行动付几本书得几分、学科前进几级，派系特殊行动做有人做过的书本行动或能量行动）、城市规划师（开局多 1 本书，组城时也可以改成把学校降成行会并得 1 分）也用 DIY 版。和强化包一起开时，两边都改了的以 DIY 为准",
    },
];

/** 按钮开关：上面是扩展，下面是两个派系规则。点一下开、再点一下关 */
export function FactionRulesField({ value, onChange }: { value: FactionRules; onChange: (value: FactionRules) => void }) {
    const one = (s: Switch) => (
        <label key={s.key} className="switch">
            <input
                type="checkbox" role="switch" checked={value[s.key]}
                onChange={(e) => onChange({ ...value, [s.key]: e.target.checked })}
            />
            <span className="switch-track" aria-hidden />
            <span className="switch-text">
                <strong>{s.name}</strong>
                <small>{s.text}</small>
            </span>
        </label>
    );
    return (
        <>
            <fieldset className="rules">
                <legend>扩展</legend>
                {one(EXPANSION)}
            </fieldset>
            <fieldset className="rules">
                <legend>派系规则（不开就是官方规则书和基础版创新板块）</legend>
                {SWITCHES.map(one)}
            </fieldset>
        </>
    );
}
