import { DISCIPLINES, LAST_ROUND, type GameState } from "@aoi/engine/aoi";
import { DISCIPLINE_NAME } from "./labels.ts";

/**
 * 双人局区域计分板块上的数字：第 6 轮开始以后才看得到，之前（还背面朝上）是 null。
 * 联网时服务器在第 6 轮之前根本不发这个数字；本地试玩时浏览器里有，这里也不给看
 */
export function shownArea(state: GameState): number | null {
    const neutral = state.board.neutral;
    return neutral !== null && state.round >= LAST_ROUND ? neutral.area : null;
}

/**
 * 双人局的中立派系：一块区域计分板块（第 6 轮之前背面朝上）和它的学科等级。
 * 它的学科标记和学者也摆在学科板上（ScienceBoard），这里用文字再写一遍。3~5 人局什么都不显示
 */
export function NeutralPanel({ state }: { state: GameState }) {
    const neutral = state.board.neutral;
    if (neutral === null) return null;
    const area = shownArea(state);
    const levels = DISCIPLINES.map((d) => `${DISCIPLINE_NAME[d]} ${neutral.science[d]} 级`).join("，");
    return (
        <section className="supply neutral" aria-label="中立派系（双人局）">
            <h3 className="supply-title">中立派系</h3>
            <div className="neutral-body">
                <div className={area === null ? "areatile areatile-back" : "areatile"} title={area === null ? "区域计分板块，背面朝上" : `区域计分板块：${area}`}>
                    <span>区域</span>
                    <b className="num">{area ?? "?"}</b>
                </div>
                <p className="neutral-text">
                    终局时和你们一起排名区域和学科，自己不得分。
                    {area === null ? "区域计分板块第 6 轮开始时翻开。" : `它的最大区域算 ${area} 座。`}
                    学科：{levels}。
                </p>
            </div>
        </section>
    );
}
