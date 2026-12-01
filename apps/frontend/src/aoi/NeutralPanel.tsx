import { LAST_ROUND, type GameState } from "@aoi/engine/aoi";

/**
 * 双人局区域计分板块上的数字：第 6 轮开始以后才看得到，之前（还背面朝上）是 null。
 * 联网时服务器在第 6 轮之前根本不发这个数字；本地试玩时浏览器里有，这里也不给看
 */
export function shownArea(state: GameState): number | null {
    const neutral = state.board.neutral;
    return neutral !== null && state.round >= LAST_ROUND ? neutral.area : null;
}

/**
 * 双人局的中立派系：第 6 轮开始、区域计分板块翻开以后，在学科板下面摆出这块板块（之前不显示）。
 * 它的学科标记和学者在学科板上看得到，这里不再写说明
 */
export function NeutralPanel({ state }: { state: GameState }) {
    const area = shownArea(state);
    if (area === null) return null;
    return (
        <section className="supply neutral" aria-label="中立派系（双人局）">
            <h3 className="supply-title">中立派系</h3>
            <div className="areatile" title={`中立派系的区域计分板块：最大区域算 ${area} 座，终局和你们一起排名（自己不得分）`}>
                <span>区域</span>
                <b className="num">{area}</b>
            </div>
        </section>
    );
}
