// 解释器（M7-2）：把一份派系记录翻译成引擎认识的派系模块。
// v0 的清单里都是引擎本来就会处理的能力，所以翻译就是把参数填进派系数值表（FactionDef）；
// 能力说明不用另写，界面照数值表自己生成。M7-3、M7-4 加的积木会在这里长出触发器、修正项这些真正的代码。
import { registerFaction, type Discipline, type FactionDef, type FactionId, type FactionModule } from "@aoi/engine/aoi";
import { CATALOG, catalogItem, fromEngineBundle, toEngineBundle, type SetupVariant } from "../catalog/index.js";
import { normalizeRecord, recordId, validateRecord, type FactionRecord, type RecordAbility } from "../record/index.js";

/** 一份合法的记录 → 派系模块。id 不传就按内容算 */
export function recordToModule(record: FactionRecord, id: FactionId = recordId(record)): FactionModule {
    const def: FactionDef = {
        id,
        start: toEngineBundle(record.start),
        startScience: { ...record.startScience },
        scienceChoices: record.scienceChoices,
        startAnnexes: record.startAnnexes,
        ...(record.setup === null ? {} : { setup: record.setup }),
    };
    const fields = def as unknown as Record<string, unknown>;
    for (const ability of record.abilities) {
        const item = catalogItem(ability.item);
        if (item === undefined) throw new Error(`清单里没有“${ability.item}”这一项`);
        fields[item.key] = item.toDef(ability.params);
    }
    return {
        def,
        // 能力说明由界面照 def 生成，这里不用另写
        text: { name: record.name, lines: [], ...(record.art === null ? {} : { avatar: { ...record.art.avatar } }) },
    };
}

/** 数值表里不归清单管的字段 */
const BASE_KEYS: readonly string[] = ["id", "start", "startScience", "scienceChoices", "startAnnexes", "setup"];

/**
 * 派系数值表 → 一份记录（"从官方派系复制"用）。
 * 数值表里有清单写不了的东西（蜻蜓人、未来人的专属板块；指定颜色的书）时返回 null：这个派系不能复制
 */
export function defToRecord(def: FactionDef, name: string): FactionRecord | null {
    const start = fromEngineBundle(def.start);
    if (start === null || "vp" in start) return null;
    const abilities: RecordAbility[] = [];
    for (const [key, value] of Object.entries(def)) {
        if (BASE_KEYS.includes(key) || value === undefined) continue;
        const item = catalogItem(key);
        if (item === undefined) return null;
        const params = item.fromDef(value);
        if (params === null) return null;
        abilities.push({ item: key, params });
    }
    const record: FactionRecord = {
        v: 1, name, art: null, start,
        startScience: { ...def.startScience } as Partial<Record<Discipline, number>>,
        scienceChoices: def.scienceChoices, startAnnexes: def.startAnnexes,
        setup: (def.setup ?? null) as SetupVariant | null,
        abilities, template: null,
    };
    return validateRecord(record).length === 0 ? normalizeRecord(record) : null;
}

/**
 * 校验一份记录，翻译成模块，登记进引擎；返回它的编号。不合法就抛错，错误信息是每一处问题的说明。
 * 同一份记录可以重复登记（编号由内容决定，登记的东西一模一样）
 */
export function registerRecord(input: unknown): FactionId {
    const errors = validateRecord(input);
    if (errors.length > 0) throw new Error(`派系记录不合法：${errors.join("；")}`);
    const record = normalizeRecord(input as FactionRecord);
    const id = recordId(record);
    registerFaction(id, recordToModule(record, id));
    return id;
}

/** 清单里一共有哪些项（给界面和测试用） */
export const CATALOG_KEYS: readonly string[] = CATALOG.map((item) => item.key);
