// 派系工坊表单里正在做的派系（草稿）。
// 放在页面外面（一个 zustand 仓库）而不是页面自己的 useState 里：点"试玩"会离开派系工坊，
// 页面被拆掉，useState 里的东西就没了；放在这里，从试玩回来时填到一半的内容还在。
// 只留在这一次打开的网页里，刷新就没了（刷新以后从试玩回来，照那一局存档里的快照载回来，见 backToWorkshop）。
import { create } from "zustand";
import { emptyRecord, normalizeRecord, recordId, validateRecord, type FactionRecord } from "@aoi/community";
import { navigate } from "../../app/router.ts";
import { useLocalGame } from "../../aoi/localGame.ts";

/** 表单里正在做的派系 */
export interface Draft {
    /** 现在填的内容（没规整过：0 也留着、能力按添加的先后排） */
    record: FactionRecord;
    /** 它是从服务器上哪一份改出来的；新建的、从官方复制的、从修改记录载回来而原来那个已经不在了的，是 null */
    base: string | null;
}

export const useWorkshopDraft = create<{ draft: Draft }>(() => ({ draft: { record: emptyRecord(), base: null } }));

/** 换掉草稿，或者照现在的改（和 useState 的 set 一样的用法） */
export function setWorkshopDraft(next: Draft | ((d: Draft) => Draft)): void {
    useWorkshopDraft.setState((s) => ({ draft: typeof next === "function" ? next(s.draft) : next }));
}

/** 一份记录的编号；不合法的是 null */
function idOf(record: unknown): string | null {
    return validateRecord(record).length > 0 ? null : recordId(normalizeRecord(record as FactionRecord));
}

/**
 * 从试玩回派系工坊，接着改刚才试玩的那个派系。
 * 表单里还是它（没刷新过页面）：原样回去。不是它了（刷新过，草稿没了）：照这一局存档里的快照载回来。
 * 试玩的那一局不动，之后还能从"本地试玩"回去接着打
 */
export function backToWorkshop(): void {
    const start = useLocalGame.getState().start;
    if (start?.kind === "new" && start.workshop !== undefined) {
        const played = start.options.customFactions?.[0];
        const playedId = idOf(played);
        if (playedId !== null && playedId !== idOf(useWorkshopDraft.getState().draft.record)) {
            setWorkshopDraft({ record: played as unknown as FactionRecord, base: start.workshop.base });
        }
    }
    navigate({ name: "workshop" });
}
