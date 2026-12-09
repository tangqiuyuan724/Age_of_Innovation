// 派系工坊的"自检"：开一个后台线程（selfCheck.worker.ts）跑准入测试，进度和结果放在这里。
// 放在页面外面（zustand 仓库）：点着自检去试玩、再回来，还在跑的接着跑，跑完的结果还在。刷新页面就没了。
import { create } from "zustand";
import type { AcceptReport } from "@aoi/community";
import type { SelfCheckMessage, SelfCheckRequest } from "./selfCheck.worker.ts";

export interface SelfCheckState {
    /** 查的是哪个派系（编号）。表单改过以后编号变了，页面上就说"这是改之前那一版的结果" */
    id: string | null;
    /** 查的时候派系叫什么（结果里写） */
    name: string;
    status: "idle" | "running" | "done" | "failed";
    done: number;
    total: number;
    report: AcceptReport | null;
    /** 线程自己出错了（不是派系的问题）时的原因 */
    message: string;
    /** 跑了多久（毫秒），跑完才有 */
    ms: number;
}

const IDLE: SelfCheckState = { id: null, name: "", status: "idle", done: 0, total: 0, report: null, message: "", ms: 0 };

export const useSelfCheck = create<SelfCheckState>(() => IDLE);

let worker: Worker | null = null;

/** 开始查一个派系。还在查别的就先停掉那一个 */
export function startSelfCheck(id: string, name: string, request: SelfCheckRequest): void {
    stopSelfCheck();
    const started = performance.now();
    const w = new Worker(new URL("./selfCheck.worker.ts", import.meta.url), { type: "module" });
    worker = w;
    useSelfCheck.setState({ ...IDLE, id, name, status: "running" });
    const finish = (patch: Partial<SelfCheckState>) => {
        if (worker !== w) return;
        w.terminate();
        worker = null;
        useSelfCheck.setState({ ...patch, ms: performance.now() - started });
    };
    w.onmessage = (event: MessageEvent<SelfCheckMessage>) => {
        if (worker !== w) return;
        const m = event.data;
        if (m.kind === "progress") useSelfCheck.setState({ done: m.done, total: m.total });
        else if (m.kind === "done") finish({ status: "done", report: m.report });
        else finish({ status: "failed", message: m.message });
    };
    w.onerror = (event) => finish({ status: "failed", message: event.message || "后台线程出错了" });
    w.postMessage(request);
}

/** 停下正在跑的自检（结果清空） */
export function stopSelfCheck(): void {
    if (worker !== null) {
        worker.terminate();
        worker = null;
    }
    if (useSelfCheck.getState().status === "running") useSelfCheck.setState(IDLE);
}

/** 收起结果 */
export function clearSelfCheck(): void {
    stopSelfCheck();
    useSelfCheck.setState(IDLE);
}
