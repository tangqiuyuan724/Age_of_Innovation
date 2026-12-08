// 开局设置里的开关：过去与未来扩展；派系强化包、DIY 平衡；自选官方派系；民间派系（都默认关）。本地试玩和联机房间的开局设置都用这一块
import { useEffect } from "react";
import {
    factionModule, factionPoolOf, factionsNeeded, registeredFactions,
    type FactionId, type OfficialFactionId, type SetupMode, type SetupOptions,
} from "@aoi/engine/aoi";
import { href } from "../app/router.ts";
import { customRecords, loadCustomFactions, useCustomFactions } from "./customFactions.ts";
import { factionAbilityLines } from "./describe.ts";
import { factionName } from "./labels.ts";

/** 能开能关的那几项 */
type SwitchKey = "enhanced" | "diyBalance" | "expansion" | "officialPick" | "community";

/** 几个开关的值 */
export type FactionRules = Required<Pick<SetupOptions, "enhanced" | "diyBalance" | "expansion">> & {
    /** 民间派系：开了，勾选名单里勾着的派系和官方派系一起洗进随机池 */
    community: boolean;
    /** 民间派系的勾选名单（内置的和收录的）里去掉了哪几个。记的是"去掉的"：以后新加进来的派系默认是勾上的 */
    communityOff: string[];
    /** "未收录"那一栏（存在服务器上、还没收录的自制派系）里勾了哪几个。记的是"勾上的"：默认都不勾 */
    customOn: string[];
    /** 自选官方派系：开了，官方派系的勾选名单里去掉的那几个这局不进随机池 */
    officialPick: boolean;
    /** 官方派系的勾选名单里去掉了哪几个（扩展的派系也记在这里；没开扩展时它们本来就不在池里） */
    officialOff: string[];
};

export const OFFICIAL_RULES: FactionRules = {
    enhanced: false, diyBalance: false, expansion: false, community: false, communityOff: [], customOn: [], officialPick: false, officialOff: [],
};

/** 内置的民间派系（写在 packages/community 里的，编号 c-…）。登记表里还有自制派系（u-…），那些看服务器的名单，不看登记表 */
function builtinFactions(): FactionId[] {
    return registeredFactions().filter((id) => id.startsWith("c-"));
}

/**
 * 民间派系的两栏：
 *   民间：内置的，加上服务器上收录了的自制派系。默认都勾着
 *   未收录：服务器上还没收录的自制派系。默认都不勾，要用哪个自己勾（这样没收录的也能拉朋友试一局）
 * 服务器的名单是 customFactions.ts 拿的；还没拿到、拿不到时只有内置的
 */
export function communityColumns(): { adopted: FactionId[]; unadopted: FactionId[] } {
    const { entries } = useCustomFactions.getState();
    return {
        adopted: [...builtinFactions(), ...entries.filter((f) => f.adopted).map((f) => f.id as FactionId)],
        unadopted: entries.filter((f) => !f.adopted).map((f) => f.id as FactionId),
    };
}

/** 这局随机池里本来有的官方派系：基础的 12 个，开了扩展再加 6 个 */
function officialFactions(expansion: boolean): OfficialFactionId[] {
    return factionPoolOf({ expansion }) as OfficialFactionId[];
}

/** 这局不进随机池的官方派系：开关开着时，名单里去掉的那几个；关着就是空的 */
export function excludedPicks(rules: Pick<FactionRules, "expansion" | "officialPick" | "officialOff">): OfficialFactionId[] {
    return rules.officialPick ? officialFactions(rules.expansion).filter((id) => rules.officialOff.includes(id)) : [];
}

/** 这局进随机池的民间派系：开关开着时，"民间"一栏里没被去掉的，加上"未收录"一栏里勾上的；关着就是空的 */
export function communityPicks(rules: Pick<FactionRules, "community" | "communityOff" | "customOn">): FactionId[] {
    if (!rules.community) return [];
    const { adopted, unadopted } = communityColumns();
    return [...adopted.filter((id) => !rules.communityOff.includes(id)), ...unadopted.filter((id) => rules.customOn.includes(id))];
}

/**
 * 几个开关写进开局设置。界面上"DIY 平衡"只有一个开关：开了就是派系、创新板块（diyBalance）
 * 和宫殿、回合奖励板块、书本行动等（diyTiles）都用 DIY 版。联机房间由服务器照这个规矩写（GameRoom.ts）。
 * 民间派系一个都没勾就不写 communityFactions、官方派系一个都没去掉就不写 excludedFactions，这样的局和以前的一模一样。
 * 勾了自制派系（u-…）：它们的记录抄进 customFactions（快照），本地试玩的存档靠它读档；联机时服务器自己从数据库抄，不用网页给的
 */
export function rulesToOptions(
    rules: FactionRules,
): Pick<SetupOptions, "enhanced" | "diyBalance" | "diyTiles" | "expansion" | "communityFactions" | "excludedFactions" | "customFactions"> {
    const community = communityPicks(rules);
    const excluded = excludedPicks(rules);
    const custom = customRecords(community.filter((id) => id.startsWith("u-")));
    return {
        enhanced: rules.enhanced, diyBalance: rules.diyBalance, diyTiles: rules.diyBalance, expansion: rules.expansion,
        ...(excluded.length > 0 ? { excludedFactions: excluded } : {}),
        ...(community.length > 0 ? { communityFactions: community } : {}),
        ...(custom.length > 0 ? { customFactions: custom } : {}),
    };
}

/** 派系不够摆：随机池里有几个、这种开局方式要几个 */
export interface FactionShortage { have: number; need: number }

/**
 * 去掉的官方派系太多时，剩下的不够这种开局方式摆（固定组合 7 个、轮抽人数 + 1 个、全摆轮抽人数个，勾上的民间派系也算数）。
 * 够就是 null。两个数都问引擎要，规矩只写在引擎一处（setup.ts）
 */
export function factionShortage(rules: FactionRules, playerCount: number, setupMode: SetupMode): FactionShortage | null {
    const have = factionPoolOf(rulesToOptions(rules)).length;
    const need = factionsNeeded({ playerCount, setupMode });
    return have < need ? { have, need } : null;
}

type Switch = { key: SwitchKey; name: string; text: string };

/** "开局设置说明"弹窗里的一组：标题、（可选）一句总的说明、每个选项的名字和说明（ui/GameSetupForm.tsx 的 SetupHelp 画） */
export interface HelpSection { title: string; note?: string; items: { name: string; text: string }[] }

const COMMUNITY: Switch = {
    key: "community",
    name: "民间派系",
    text: "玩家自己设计的派系。开了以后，下面勾着的派系和官方派系一起洗进随机池，能不能抽到看运气。规则以每个派系自己的说明为准。分两栏：“民间”是内置的和在派系工坊里收录了的，默认都勾着；“未收录”是派系工坊里存着、还没收录的，默认不勾，想试哪个自己勾",
};

const OFFICIAL_PICK: Switch = {
    key: "officialPick",
    name: "自选官方派系",
    text: "开了以后，下面名单里去掉勾的官方派系这局不进随机池（比如这局不想出现某个派系，或者用自己改过的版本顶替原版）。开了“过去与未来扩展”，扩展的 6 个派系也列在名单里。剩下的派系要够摆：固定组合 7 个，轮抽“人数 + 1”个，全摆轮抽和人数一样多（勾上的民间派系也算数），不够时开不了局。一个都不去掉，这局就和不开这个开关一样",
};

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

/** 这几个开关的说明（界面上开关旁边不写说明，都放在"开局设置说明"弹窗里）。民间派系一个都没登记时没有那一组 */
export function rulesHelp(): HelpSection[] {
    const { adopted, unadopted } = communityColumns();
    const community = [...adopted, ...unadopted];
    // 内置的派系自己写了说明；自制派系的说明是照它的数值算出来的
    const describe = (id: FactionId) => {
        const own = factionModule(id)?.text.lines ?? [];
        return (own.length > 0 ? own : factionAbilityLines(id, { playerCount: 4 })).join("；") || "没有特别的能力";
    };
    return [
        { title: "扩展", items: [EXPANSION] },
        { title: "派系规则", note: "两个都不开，就是官方规则书和基础版创新板块", items: SWITCHES },
        { title: "官方派系", items: [OFFICIAL_PICK] },
        ...(community.length === 0 ? [] : [{
            title: "民间派系",
            note: `${COMMUNITY.text}。一个都不勾，这局就和不开这个开关一样`,
            items: community.map((id) => ({ name: factionName(id) + (unadopted.includes(id) ? "（未收录）" : ""), text: describe(id) })),
        }]),
    ];
}

/**
 * 按钮开关：扩展、两个派系规则、自选官方派系、民间派系并排成一行（放不下就换行），点一下开、再点一下关。说明文字不写在这里，见 rulesHelp。
 * shortage：派系不够摆时（factionShortage），在官方派系的名单下面提示一句
 */
export function FactionRulesField({ value, onChange, shortage = null }: {
    value: FactionRules; onChange: (value: FactionRules) => void; shortage?: FactionShortage | null;
}) {
    const one = (s: Switch) => (
        <label key={s.key} className="switch">
            <input
                type="checkbox" role="switch" checked={value[s.key]}
                onChange={(e) => onChange({ ...value, [s.key]: e.target.checked })}
            />
            <span className="switch-track" aria-hidden />
            <strong className="switch-text">{s.name}</strong>
        </label>
    );
    // 服务器上的自制派系：这一块一出现就去要一次名单（拿不到也没关系，只是两栏里没有它们）
    useEffect(() => { void loadCustomFactions(); }, []);
    useCustomFactions((s) => s.entries);   // 名单到了、变了，这里重画
    // 民间派系的两栏（见 communityColumns）。一个派系都没有时这一组不显示
    const { adopted: community, unadopted } = communityColumns();
    const picked = community.filter((id) => !value.communityOff.includes(id));
    const setOff = (off: string[]) => onChange({ ...value, communityOff: off });
    const toggle = (id: string, on: boolean) => setOff(on ? value.communityOff.filter((x) => x !== id) : [...value.communityOff, id]);
    const customPicked = unadopted.filter((id) => value.customOn.includes(id));
    // 只留名单里还有的（改过、删掉的派系编号就不在了）
    const setCustomOn = (on: string[]) => onChange({ ...value, customOn: on.filter((id) => unadopted.includes(id as FactionId)) });
    // 官方派系的勾选名单：这局池子里本来有的（开了扩展才列扩展的 6 个）
    const official = officialFactions(value.expansion);
    const officialIn = official.filter((id) => !value.officialOff.includes(id));
    const setOfficialOff = (off: string[]) => onChange({ ...value, officialOff: off });
    const toggleOfficial = (id: string, on: boolean) => setOfficialOff(on ? value.officialOff.filter((x) => x !== id) : [...value.officialOff, id]);
    return (
        <fieldset className="rules">
            <legend>扩展和派系规则</legend>
            <div className="switch-row">
                {one(EXPANSION)}
                {SWITCHES.map(one)}
                {one(OFFICIAL_PICK)}
                {community.length + unadopted.length > 0 && one(COMMUNITY)}
            </div>
            {value.officialPick && (
                <div className="community-picks">
                    <p className="community-picks-head">
                        <span>进随机池的官方派系：{officialIn.length} / {official.length}</span>
                        <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" disabled={officialIn.length === official.length} onClick={() => setOfficialOff(value.officialOff.filter((id) => !official.includes(id as OfficialFactionId)))}>全选</button>
                        <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" disabled={officialIn.length === 0} onClick={() => setOfficialOff([...new Set([...value.officialOff, ...official])])}>全不选</button>
                    </p>
                    <ul>
                        {official.map((id) => (
                            <li key={id}>
                                <label className="community-pick">
                                    <input type="checkbox" checked={!value.officialOff.includes(id)} onChange={(e) => toggleOfficial(id, e.target.checked)} />
                                    <b>{factionName(id)}</b>
                                </label>
                            </li>
                        ))}
                    </ul>
                    {shortage !== null && (
                        <p className="picks-short" role="alert">
                            随机池里只有 {shortage.have} 个派系，这种开局方式要 {shortage.need} 个。多勾几个，或者换一种开局方式
                        </p>
                    )}
                </div>
            )}
            {community.length > 0 && value.community && (
                <div className="community-picks">
                    <p className="community-picks-head">
                        <span>进随机池的民间派系：{picked.length} / {community.length}</span>
                        <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" disabled={picked.length === community.length} onClick={() => setOff(value.communityOff.filter((id) => !community.includes(id as FactionId)))}>全选</button>
                        <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" disabled={picked.length === 0} onClick={() => setOff([...new Set([...value.communityOff, ...community])])}>全不选</button>
                    </p>
                    <ul>
                        {community.map((id) => (
                            <li key={id}>
                                <label className="community-pick">
                                    <input type="checkbox" checked={!value.communityOff.includes(id)} onChange={(e) => toggle(id, e.target.checked)} />
                                    <b>{factionName(id)}</b>
                                </label>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {unadopted.length > 0 && value.community && (
                <div className="community-picks">
                    <p className="community-picks-head">
                        <span>未收录的派系（<a href={href({ name: "workshop" })}>派系工坊</a>里存着的，默认不进池）：勾了 {customPicked.length} / {unadopted.length}</span>
                        <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" disabled={customPicked.length === unadopted.length} onClick={() => setCustomOn([...unadopted])}>全选</button>
                        <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" disabled={customPicked.length === 0} onClick={() => setCustomOn([])}>全不选</button>
                    </p>
                    <ul>
                        {unadopted.map((id) => (
                            <li key={id}>
                                <label className="community-pick">
                                    <input
                                        type="checkbox" checked={value.customOn.includes(id)}
                                        onChange={(e) => setCustomOn(e.target.checked ? [...value.customOn, id] : value.customOn.filter((x) => x !== id))}
                                    />
                                    <b>{factionName(id)}</b>
                                </label>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </fieldset>
    );
}
