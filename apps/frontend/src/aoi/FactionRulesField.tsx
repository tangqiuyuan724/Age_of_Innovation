// 开局设置里的两个开关：派系强化包、DIY 平衡（都默认关）。本地试玩和联机房间的开局设置都用这一块
import type { SetupOptions } from "@aoi/engine/aoi";

/** 两个开关的值 */
export type FactionRules = Required<Pick<SetupOptions, "enhanced" | "diyBalance">>;

export const OFFICIAL_RULES: FactionRules = { enhanced: false, diyBalance: false };

const SWITCHES: { key: keyof FactionRules; name: string; text: string }[] = [
    {
        key: "enhanced",
        name: "派系强化包",
        text: "魔术师做能量行动 2、3 人局得 1 分，4、5 人局得 2 分；航海家在河边建工坊多 1 金币；鼹鼠挖隧道得 2 + 人数分",
    },
    {
        key: "diyBalance",
        name: "DIY 平衡",
        text: "照开局工具里的 DIY 派系板：除了发明家、哲学家，10 个派系都改了（开局资源、能力），派系板也换成 DIY 版的图；创新板块也用 DIY 版（11 块数值不同，不开时用基础版）。和强化包一起开时，两边都改了的以 DIY 为准",
    },
];

/** 两个按钮开关。点一下开、再点一下关 */
export function FactionRulesField({ value, onChange }: { value: FactionRules; onChange: (value: FactionRules) => void }) {
    return (
        <fieldset className="rules">
            <legend>派系规则（不开就是官方规则书和基础版创新板块）</legend>
            {SWITCHES.map((s) => (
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
            ))}
        </fieldset>
    );
}
