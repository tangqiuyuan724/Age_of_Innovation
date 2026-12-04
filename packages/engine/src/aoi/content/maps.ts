// 地图数据。每个字符是一格：D 沙漠、P 平原、S 沼泽、L 湖泊、F 森林、M 山脉、W 荒地，~ 是河流，. 是版图外（不是格子）。
// 来源：aoi-base 是 tools/maps/aoi-base.json（M1-2 录入）；aoi-small 照版图 1~3 人那一面的截图录入。
// 搬进引擎后服务端和前端都从这里拿。
import type { MapDef } from "../types.js";

export const MAPS: Record<string, MapDef> = {
    "aoi-base": {
        id: "aoi-base",
        name: "大创造时代版图",
        rows: [
            "F~LSPWM~LSPD~",
            "M~~FLFD~FML~S",
            "WLS~MPS~~W~~W",
            "DMW~DW~S~~PMF",
            "PFPD~~~FMLWDP",
            "S~~~LM~DP~SLW",
            "L~PS~FP~~~~~~",
            "~DL~WSDWSLFS~",
            "FMW~DMPLFMWDP",
        ],
    },
    // 版图背面（1~3 人那一面）：59 个陆地格。左边 E、G 两行最外面一格是岸上，不是格子
    "aoi-small": {
        id: "aoi-small",
        name: "大创造时代小地图",
        rows: [
            "FMDP~LFMW~",
            "SLSW~SPL~F",
            "~PMF~~D~~D",
            "~WD~F~~MPS",
            ".~~~SPLDWM",
            "~LP~WM~FLD",
            ".~SM~~~~~~",
            "~DFWDFLSF~",
            "~WPMLSPDWM",
        ],
    },
};