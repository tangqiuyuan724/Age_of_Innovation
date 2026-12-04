import type { GameState } from "@aoi/engine/aoi";
import { FINAL_ROUND_LABEL, PHASE_NAME, ROUND_SCORE_LABEL } from "./labels.ts";
import { boardBox } from "./mapView.ts";
import { Art } from "./pieces.tsx";

/**
 * 回合轨上 6 个格子在底图上的位置（底图像素），在图上量的：从上往下是第 6 轮到第 1 轮。
 * x、top 是第 6 轮那格的左上角，pitch 是上下相邻两格隔多少；终局回合计分板块盖住第 6 轮那格的右半边（从 finalX 开始）。
 * 小地图（版图另一面）的格子大一点、排得松一点
 */
const SLOTS: Record<string, { x: number; top: number; pitch: number; w: number; h: number; finalX: number; finalW: number }> = {
    "aoi-base": { x: 13.5, top: 297.5, pitch: 93.7, w: 157.5, h: 82.5, finalX: 92, finalW: 79 },
    "aoi-small": { x: 15.5, top: 301.5, pitch: 95.6, w: 159.5, h: 84, finalX: 95, finalW: 80 },
};

function slotBox(mapId: string, round: number, finalHalf = false) {
    const s = SLOTS[mapId] ?? SLOTS["aoi-base"];
    const top = s.top + (6 - round) * s.pitch;
    return finalHalf ? boardBox(s.finalX, top, s.finalW, s.h) : boardBox(s.x, top, s.w, s.h);
}

/**
 * 回合轨：底图左边那一条。最上面的终局计分说明是图上画好的；
 * 6 个格子里摆上这一局的回合计分板块（每局随机，盖住图上原来的），现在是第几轮就亮哪一格。
 * 整个叠在地图上（Table 里放在 .map-wrap 里面）
 */
export function RoundTrack({ state }: { state: GameState }) {
    const finalId = state.board.finalRoundScore;
    return (
        <div className="roundtrack" aria-label="回合轨">
            <p className="roundtrack-now" style={boardBox(6, 2, 172, 34)}>
                {state.round === 0 ? (
                    <span className="roundtrack-round">开局</span>
                ) : (
                    <>
                        <span className="roundtrack-round">第 {state.round} 轮</span>
                        <span>{PHASE_NAME[state.phase]}</span>
                    </>
                )}
            </p>
            {state.board.roundScores.map((id, i) => {
                const round = i + 1;
                const label = ROUND_SCORE_LABEL[id];
                const text = label ? `第 ${round} 轮：${label.action}；轮末 ${label.science}` : `第 ${round} 轮的回合计分板块`;
                const cls = "roundtile" + (round === state.round ? " roundtile-now" : round < state.round ? " roundtile-past" : "");
                return (
                    <div key={round} className={cls} style={slotBox(state.options.mapId, round)} title={text}>
                        <Art kind="roundScore" id={label ? id : "back"} alt={text} />
                    </div>
                );
            })}
            <div className="roundtile roundtile-final" style={slotBox(state.options.mapId, 6, true)} title={FINAL_ROUND_LABEL[finalId]}>
                <Art kind="finalRound" id={finalId} alt={FINAL_ROUND_LABEL[finalId]} />
            </div>
        </div>
    );
}
