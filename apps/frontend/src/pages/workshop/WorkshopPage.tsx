// 派系工坊（#/workshop，M7-2）：自己做派系。能进网站的人都能用，不另设密钥。
//
//   左边：表单（名字、派系板图、开局、能力）
//   右边：上面是预览（派系板图、头像、照数值生成的能力说明），下面是新建、从官方派系复制一个来改、
//         服务器上的派系名单、修改记录（谁、什么时候做了什么，能把以前的内容载回来）
//   按钮：保存（存到服务器）、试玩（不用保存，直接开一局本地试玩）、自检（后台打十几局随机对局，看会不会出错）、
//         导出（一个 .json 文件，图也在里面）、收录 / 取消收录、删除；右边"新的派系"里还能从文件导入
//
// 表单是照能力清单（packages/community 的 CATALOG）自动画的：清单里每一项写明自己有哪些参数、能填多大，
// 这里只管"整数、是否、一份资源、按人数填的数"这四种参数各画成什么样。以后清单加了项，这里自动多出来，不用改这个文件。
// 填得对不对由 validateRecord 说了算（服务器保存时用的是同一个函数），问题一条条列在表单上面。
//
// 派系板图：选一张图（浏览器打得开的都行），拖框裁出派系板那一块，浏览器存成 750 × 508 的 webp（存不了 webp 就存 jpg），
// 保存时才传到服务器（CropBox.tsx）。原图不上传
import "./workshop.css";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ALL_FACTION_IDS, DISCIPLINES, diyFactionIds, diyFactionsOf, factionDef, type FactionId, type FactionRules, type Json, type OfficialFactionId } from "@aoi/engine/aoi";
import {
    BUNDLE_KEYS, BUNDLE_LABEL, CATALOG, OPENING_LIMITS, RECORD_LIMITS, SETUP_VARIANTS, SETUP_VARIANT_LABEL, START_MAX,
    artKind, catalogItem, defToRecord, defaultParams, emptyRecord, normalizeRecord, recordId, sha256Bytes, validateRecord,
    type BundleLimits, type ByCountValue, type FactionRecord, type ParamSpec, type ParamValue, type RecordBundle, type SetupVariant,
} from "@aoi/community";
import { Shell } from "../../app/Shell.tsx";
import { askName, useProfile } from "../../app/profile.ts";
import { navigate } from "../../app/router.ts";
import {
    artToUpload, artUrl, deleteFaction, keptRegion, fetchLog, fetchLogEntry, keepLocalArt, loadCustomFactions, registerCustom, saveFaction, setAdopted, uploadArt,
    useCustomFactions,
    type FactionEntry, type FactionLogItem,
} from "../../aoi/customFactions.ts";
import { factionAbilityLines } from "../../aoi/describe.ts";
import { DISCIPLINE_NAME, factionName } from "../../aoi/labels.ts";
import { startLocalGame } from "../../aoi/localGame.ts";
import { FactionToken } from "../../aoi/pieces.tsx";
import { shortTime } from "../games/data.ts";
import { CropBox } from "./CropBox.tsx";
import { setWorkshopDraft, useWorkshopDraft, type Draft } from "./draft.ts";
import { exportFaction, importFaction } from "./exchange.ts";
import { clearSelfCheck, startSelfCheck, stopSelfCheck, useSelfCheck } from "./selfCheck.ts";

/** 选的原图最大多大：原图只在浏览器里裁，不上传，所以可以比较大；太大了手机上会卡 */
const SOURCE_MAX_BYTES = 30 * 1024 * 1024;
const VERSIONS: { id: string; name: string; rules: FactionRules }[] = [
    { id: "official", name: "官方版", rules: {} },
    { id: "enhanced", name: "派系强化包版", rules: { enhanced: true } },
    { id: "diy", name: "DIY@洛瑞 版", rules: { diyBalance: true, diyTiles: true } },
    // 只开 DIY@pyc 时的写法：pyc 改过的 12 个派系用 pyc 版
    { id: "pyc", name: "DIY@pyc 版", rules: { diyBalance: true, diyTiles: true, diyFactions: diyFactionsOf({ luorui: false, pyc: true }) } },
];
/** 能复制的官方派系（蜻蜓人、未来人的能力和自己的专属板块绑在一起，清单里没有，复制不了） */
const COPYABLE: OfficialFactionId[] = ALL_FACTION_IDS.filter((id) => defToRecord(factionDef(id), "x") !== null);

const ACTION_NAME: Record<FactionLogItem["action"], string> = { create: "新建", edit: "改了", adopt: "收录", unadopt: "取消收录", delete: "删除" };

// ---------- 表单里的小零件 ----------

/** 一份资源里每一样的短名字（表头、紧凑的一行用；完整的名字在鼠标说明里） */
const BUNDLE_SHORT: Record<(typeof BUNDLE_KEYS)[number], string> = {
    coins: "金币", tools: "工具", scholars: "学者", power: "能量", books: "书", vp: "分", unlocks: "解锁",
};

/** 一个整数输入框。空着当 0；填的数超出范围不在这里拦，由上面的问题列表说出来。能填的范围写在鼠标说明里 */
function NumInput({ value, min, max, label, onChange }: { value: number; min: number; max: number; label: string; onChange: (n: number) => void }) {
    return (
        <input
            className="field-input ws-int" type="number" inputMode="numeric" min={min} max={max} step={1} value={value}
            title={`${label}：${min}~${max}`} aria-label={label}
            onChange={(e) => onChange(e.target.value === "" ? 0 : Math.trunc(Number(e.target.value)) || 0)}
        />
    );
}

/** 名字和输入框排在一行 */
function Num({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
    return (
        <label className="ws-num">
            <span>{label}</span>
            <NumInput label={label} value={value} min={min} max={max} onChange={onChange} />
        </label>
    );
}

/** 一份资源：上限里有的每一样一个小输入框，排成一行。0 的不写进记录 */
function Bundle({ value, max, onChange }: { value: RecordBundle; max: BundleLimits; onChange: (b: RecordBundle) => void }) {
    return (
        <div className="ws-nums">
            {BUNDLE_KEYS.filter((key) => max[key] !== undefined).map((key) => (
                <label key={key} className="ws-num" title={BUNDLE_LABEL[key]}>
                    <span>{BUNDLE_SHORT[key]}</span>
                    <NumInput label={BUNDLE_LABEL[key]} value={value[key] ?? 0} min={0} max={max[key]!} onChange={(n) => onChange(setBundle(value, key, n))} />
                </label>
            ))}
        </div>
    );
}

function setBundle(value: RecordBundle, key: (typeof BUNDLE_KEYS)[number], n: number): RecordBundle {
    const { [key]: _old, ...rest } = value;
    return n === 0 ? rest : { ...rest, [key]: n };
}

/** 一行：左边是名字，右边是要填的东西 */
function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="ws-row">
            <span className="ws-param-label">{label}</span>
            {children}
        </div>
    );
}

/** 清单里一项能力的一个参数（bundle 在表格里画的不走这里） */
function Param({ spec, value, onChange }: { spec: ParamSpec; value: ParamValue | undefined; onChange: (v: ParamValue) => void }) {
    switch (spec.kind) {
        case "int":
            return <Num label={spec.label} value={typeof value === "number" ? value : spec.default} min={spec.min} max={spec.max} onChange={onChange} />;
        case "bool":
            return (
                <label className="ws-check">
                    <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
                    <span>{spec.label}</span>
                </label>
            );
        case "bundle":
            return (
                <Row label={spec.label}>
                    <Bundle value={(typeof value === "object" && !Array.isArray(value) ? value : {}) as RecordBundle} max={spec.max} onChange={onChange} />
                </Row>
            );
        case "byCount": {
            const list = (Array.isArray(value) ? value : [spec.default, spec.default, spec.default, spec.default]) as ByCountValue;
            return (
                <Row label={`${spec.label}（按人数）`}>
                    <div className="ws-nums">
                        {[2, 3, 4, 5].map((n, i) => (
                            <Num key={n} label={`${n} 人`} value={list[i]} min={spec.min} max={spec.max} onChange={(v) => onChange(list.map((x, k) => (k === i ? v : x)) as ByCountValue)} />
                        ))}
                    </div>
                </Row>
            );
        }
        // 从几个里选一个（M7-3）：下拉框
        case "pick":
            return (
                <Row label={spec.label}>
                    <select className="field-input ws-select" value={typeof value === "string" ? value : spec.default} onChange={(e) => onChange(e.target.value)}>
                        {spec.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                </Row>
            );
    }
}

/**
 * 一项能力的参数怎么排：连着的几份资源（上限一样的）画成一张表，一份一行、每样一列
 * （"收入看桥两头"七种建筑、"中立建筑二选一"两样）；资源后面紧跟着"同名 + Levels"的整数（每种建筑任选学科几次）当表里的最后一列。
 * 别的参数：整数排在一行里，勾选框、单独一份资源、按人数的各占一行
 */
type Layout =
    | { kind: "table"; rows: { spec: Extract<ParamSpec, { kind: "bundle" }>; levels?: Extract<ParamSpec, { kind: "int" }> }[] }
    | { kind: "ints"; specs: ParamSpec[] }
    | { kind: "one"; spec: ParamSpec };

function layoutOf(params: readonly ParamSpec[]): Layout[] {
    const out: Layout[] = [];
    const used = new Set<string>();
    for (let i = 0; i < params.length; i++) {
        const spec = params[i];
        if (used.has(spec.key)) continue;
        if (spec.kind === "bundle") {
            const rows: Extract<Layout, { kind: "table" }>["rows"] = [];
            for (let j = i; j < params.length; j++) {
                const s = params[j];
                if (used.has(s.key)) continue;
                if (s.kind !== "bundle" || JSON.stringify(s.max) !== JSON.stringify(spec.max)) break;
                const levels = params.find((x) => x.key === `${s.key}Levels` && x.kind === "int") as Extract<ParamSpec, { kind: "int" }> | undefined;
                rows.push({ spec: s, ...(levels !== undefined ? { levels } : {}) });
                used.add(s.key);
                if (levels !== undefined) used.add(levels.key);
            }
            if (rows.length >= 2) out.push({ kind: "table", rows });
            else {
                out.push({ kind: "one", spec });
                if (rows[0]?.levels !== undefined) out.push({ kind: "ints", specs: [rows[0].levels] });
            }
            continue;
        }
        if (spec.kind === "int") {
            const last = out[out.length - 1];
            if (last?.kind === "ints") last.specs.push(spec);
            else out.push({ kind: "ints", specs: [spec] });
        } else {
            out.push({ kind: "one", spec });
        }
        used.add(spec.key);
    }
    return out;
}

/** 几份资源画成一张表：一份一行、每样一列（加上"任选学科几次"那一列） */
function BundleTable({ rows, params, onChange }: {
    rows: Extract<Layout, { kind: "table" }>["rows"]; params: Record<string, ParamValue | undefined>; onChange: (key: string, v: ParamValue) => void;
}) {
    const max = rows[0].spec.max;
    const keys = BUNDLE_KEYS.filter((k) => max[k] !== undefined);
    const withLevels = rows.some((r) => r.levels !== undefined);
    return (
        <div className="ws-table-wrap">
            <table className="ws-table">
                <thead>
                    <tr>
                        <th />
                        {keys.map((k) => <th key={k} title={BUNDLE_LABEL[k]}>{BUNDLE_SHORT[k]}</th>)}
                        {withLevels && <th title="任选学科前进几次（每次 1 级）">学科</th>}
                    </tr>
                </thead>
                <tbody>
                    {rows.map(({ spec, levels }) => {
                        const value = (params[spec.key] ?? {}) as RecordBundle;
                        const name = spec.label.replace(/：得到$/, "");
                        return (
                            <tr key={spec.key}>
                                <th scope="row">{name}</th>
                                {keys.map((k) => (
                                    <td key={k}>
                                        <NumInput label={`${name}：${BUNDLE_LABEL[k]}`} value={value[k] ?? 0} min={0} max={max[k]!} onChange={(n) => onChange(spec.key, setBundle(value, k, n))} />
                                    </td>
                                ))}
                                {withLevels && (
                                    <td>
                                        {levels !== undefined && (
                                            <NumInput
                                                label={levels.label} min={levels.min} max={levels.max}
                                                value={typeof params[levels.key] === "number" ? params[levels.key] as number : levels.default}
                                                onChange={(n) => onChange(levels.key, n)}
                                            />
                                        )}
                                    </td>
                                )}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

// ---------- 自检的结果 ----------

/** 自检的进度和结果。stale：表单改过了，结果是改之前那一版的 */
function SelfCheckPanel({ stale }: { stale: boolean }) {
    const c = useSelfCheck();
    const seconds = (c.ms / 1000).toFixed(1);
    if (c.status === "running") {
        return (
            <div className="ui-notice ws-check" role="status">
                <div>
                    <b>正在自检“{c.name}”</b>：{c.total === 0 ? "准备中…" : `打完 ${c.done} / ${c.total}`}
                    <progress max={Math.max(c.total, 1)} value={c.done} />
                </div>
                <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" onClick={stopSelfCheck}>停下</button>
            </div>
        );
    }
    if (c.status === "failed") {
        return (
            <div className="ui-notice ui-notice-error ws-check" role="alert">
                <div>自检自己出错了（不一定是派系的问题）：{c.message}</div>
                <button type="button" onClick={clearSelfCheck} aria-label="关闭">×</button>
            </div>
        );
    }
    const r = c.report!;
    const untested = Object.entries(r.used).filter(([, n]) => n === 0).map(([k]) => k);
    return (
        <div className={r.ok ? "ui-notice ws-check" : "ui-notice ui-notice-error ws-check"} role={r.ok ? "status" : "alert"}>
            <div>
                {stale && <p className="ws-check-stale">这是改之前那一版的结果，表单改过了，要再点一次“自检”。</p>}
                {r.ok ? (
                    <b>“{c.name}”自检通过</b>
                ) : (
                    <b>“{c.name}”自检有 {r.errors.length} 处出错</b>
                )}
                <span>：打完 {r.games.length} 局随机对局（2~5 人 × 固定组合、轮抽、全摆轮抽），和 {r.openings} 个别的派系各打了开局，用了 {seconds} 秒。</span>
                {!r.ok && (
                    <ul>
                        {r.errors.slice(0, 12).map((e) => <li key={e}>{e}</li>)}
                        {r.errors.length > 12 && <li>……还有 {r.errors.length - 12} 处</li>}
                    </ul>
                )}
                {untested.length > 0 && <p className="muted">这几样一次都没用到，没测到：{untested.join("、")}</p>}
                {!r.ok && <p className="muted">出错多半是能力的组合引擎没料到。把出错的内容（或者导出的文件）发给开发的人看看。</p>}
            </div>
            <button type="button" onClick={clearSelfCheck} aria-label="关闭">×</button>
        </div>
    );
}

// ---------- 页面 ----------

export function WorkshopPage() {
    const nickname = useProfile((s) => s.nickname);
    const { entries, loaded, error: listError, writable } = useCustomFactions();
    /** 服务器关掉了保存（部署的版本现在是这样）：只能试玩 */
    const tryOnly = loaded && listError === null && !writable;
    const TRY_ONLY_TITLE = "现在只能试玩：服务器上暂时关掉了保存、收录、删除";
    // 草稿放在页面外面（draft.ts）：去试玩再回来，填到一半的内容还在
    const draft = useWorkshopDraft((s) => s.draft);
    const setDraft = setWorkshopDraft;
    const [log, setLog] = useState<FactionLogItem[]>([]);
    const [notice, setNotice] = useState<{ text: string; problems?: string[]; bad?: boolean } | null>(null);
    const [busy, setBusy] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [copyFrom, setCopyFrom] = useState<OfficialFactionId>(COPYABLE[0]);
    const [copyVersion, setCopyVersion] = useState("diy");
    /** 正在裁的原图（浏览器里的临时地址）；没在裁是 null */
    const [cropSrc, setCropSrc] = useState<string | null>(null);
    const check = useSelfCheck();

    /** 重新拿名单和修改记录 */
    const reload = async () => {
        await loadCustomFactions();
        const reply = await fetchLog();
        if (reply.ok) setLog(reply.data.entries);
    };
    useEffect(() => { void reload(); }, []);

    const { record } = draft;
    const problems = useMemo(() => validateRecord(record), [record]);
    /** 规整过的记录和它的编号；填得不对时是 null */
    const ready = useMemo(() => {
        if (problems.length > 0) return null;
        const normalized = normalizeRecord(record);
        return { record: normalized, id: recordId(normalized) };
    }, [record, problems]);
    /** 预览：把现在填的登记进引擎（编号是内容算出来的，登记多少次都一样），照它的数值生成能力说明 */
    const preview = useMemo(() => {
        if (ready === null) return null;
        try {
            const id = registerCustom(ready.record);
            return { id, lines: factionAbilityLines(id, { playerCount: 4 }) };
        } catch (e) {
            console.error(e);
            return null;
        }
    }, [ready]);

    const saved: FactionEntry | undefined = entries.find((f) => f.id === draft.base);
    /** 和服务器上那一份比，有没有改过 */
    const changed = draft.base === null || ready === null || ready.id !== draft.base;
    /** 刚选的图（还没保存）用浏览器里那一份，别的从服务器拿 */
    const boardUrl = record.art === null ? null : artUrl(record.art.board);
    /** 预览里那张图的原始尺寸（加载完才知道），用来算玩家板上留下哪一块 */
    const [boardSize, setBoardSize] = useState<{ url: string; w: number; h: number } | null>(null);
    const kept = boardUrl !== null && boardSize?.url === boardUrl ? keptRegion(boardSize.w, boardSize.h) : null;
    /** 长宽比和派系板差得多（两边或上下也要裁）时多提醒一句 */
    const sidesCut = kept !== null && (kept.x0 > 0.01 || kept.y1 < 0.99);

    const edit = (patch: Partial<FactionRecord>) => {
        setDraft((d) => ({ ...d, record: { ...d.record, ...patch } }));
        setConfirmDelete(false);
    };
    const open = (next: Draft, text?: string) => {
        setDraft(next);
        setConfirmDelete(false);
        setNotice(text === undefined ? null : { text });
    };

    // ---------- 图 ----------

    /** 选了一张原图：先拖框裁 */
    const pickImage = (file: File | undefined) => {
        if (file === undefined) return;
        if (file.size > SOURCE_MAX_BYTES) return setNotice({ text: `这张图 ${Math.round(file.size / 1024 / 1024)} MB，太大了，最多 ${SOURCE_MAX_BYTES / 1024 / 1024} MB`, bad: true });
        closeCrop();
        setCropSrc(URL.createObjectURL(file));
        setNotice(null);
    };
    const closeCrop = () => {
        setCropSrc((src) => {
            if (src !== null) URL.revokeObjectURL(src);
            return null;
        });
    };
    /** 裁好了：这一张就是派系板图。先留在浏览器里（预览、试玩都用这一份），保存时才传到服务器 */
    const takeCropped = async (image: Blob) => {
        const bytes = new Uint8Array(await image.arrayBuffer());
        const ext = artKind(bytes);
        if (ext === null) return setNotice({ text: "浏览器存出来的图格式不对，换一个浏览器试试", bad: true });
        const name = `${sha256Bytes(bytes)}.${ext}`;
        keepLocalArt(name, image);
        // 头像位置：换了图，原来点的那一点多半不对了，放回正中间，再在右边的图上点一下
        setDraft((d) => ({ ...d, record: { ...d.record, art: { board: name, avatar: { x: 0.5, y: 0.5 } } } }));
        closeCrop();
        setNotice({ text: `图裁好了（${Math.round(bytes.length / 1024)} KB）。在右边预览的图上点一下人物的脸，头像就裁那一块` });
    };
    useEffect(() => () => { if (cropSrc !== null) URL.revokeObjectURL(cropSrc); }, [cropSrc]);
    /** 在图上点一下：头像把这一点放在圆心 */
    const pickAvatar = (e: React.MouseEvent<HTMLImageElement>) => {
        if (record.art === null) return;
        const box = e.currentTarget.getBoundingClientRect();
        const clamp = (n: number) => Math.round(Math.min(Math.max(n, 0), 1) * 1000) / 1000;
        edit({ art: { ...record.art, avatar: { x: clamp((e.clientX - box.left) / box.width), y: clamp((e.clientY - box.top) / box.height) } } });
    };

    // ---------- 按钮 ----------

    const copyOfficial = () => {
        const version = VERSIONS.find((v) => v.id === copyVersion)!;
        // DIY@pyc 没改的派系（鼹鼠、发明家……），"pyc 版"就是官方版：说一声，免得以为复制到了另一个版本
        if (version.id === "pyc" && !diyFactionIds("pyc").includes(copyFrom)) {
            return setNotice({ text: `DIY@pyc 没改过${factionName(copyFrom)}，它在 pyc 局里用的就是官方版。要复制请选“官方版”`, bad: true });
        }
        const copied = defToRecord(factionDef(copyFrom, version.rules), `${factionName(copyFrom)}改`.slice(0, RECORD_LIMITS.name));
        if (copied === null) return setNotice({ text: `${factionName(copyFrom)}的${version.name}有清单里写不了的能力，复制不了`, bad: true });
        open({ record: copied, base: null }, `复制了${factionName(copyFrom)}（${version.name}）。改好以后点保存，它是一个新的派系，原版不会变`);
    };

    const save = async () => {
        if (ready === null || !writable) return;
        if (nickname === "") return askName();
        setBusy(true);
        let toSave = ready.record;
        // 图是刚选的、还没传过：先传上去
        const image = toSave.art === null ? null : artToUpload(toSave.art.board);
        if (image !== null && toSave.art !== null) {
            const up = await uploadArt(image);
            if (!up.ok) {
                setBusy(false);
                return setNotice({ text: `图没传上去：${up.message}`, bad: true });
            }
            toSave = { ...toSave, art: { ...toSave.art, board: up.data.file } };
        }
        const reply = await saveFaction(toSave, nickname, draft.base ?? undefined);
        setBusy(false);
        if (!reply.ok) return setNotice({ text: `没存上：${reply.message}`, problems: reply.problems, bad: true });
        open({ record: reply.data.record, base: reply.data.id }, `存好了：${reply.data.record.name}。${reply.data.adopted ? "它是收录的，开局设置的“民间”一栏里有它" : "它还没收录：开局设置里打开“民间派系”，在“未收录”一栏勾上就能用"}`);
        void reload();
    };

    /** 派系用到"解锁"（扩展的东西）：试玩、自检都要开扩展 */
    const needsExpansion = ready !== null && JSON.stringify(ready.record).includes('"unlocks"');

    /** 不用保存，直接用现在填的开一局本地试玩：2 人、全摆轮抽，所有派系都摆出来，这个派系一定在里面 */
    const tryOut = () => {
        if (ready === null || preview === null) return;
        startLocalGame({
            kind: "new", seed: `工坊试玩-${Math.floor(Math.random() * 100000)}`,
            options: {
                playerCount: 2, mapId: "aoi-base", setupMode: { kind: "draft", order: "snake", all: true },
                ...(needsExpansion ? { expansion: true } : {}),
                communityFactions: [preview.id], customFactions: [ready.record as unknown as Json],
            },
            // 记下这局是从派系工坊开的：试玩的桌面上多一个"回到派系工坊"按钮
            workshop: { base: draft.base },
        }, ["玩家1", "玩家2"]);
        navigate({ name: "local" });
    };

    /** 自检：后台打 12 局随机对局（2~5 人 × 三种开局）和每个别的派系各打一个开局，看会不会出错 */
    const selfCheck = () => {
        if (ready === null || preview === null) return;
        startSelfCheck(preview.id, ready.record.name, { record: ready.record, options: needsExpansion ? { expansion: true } : {} });
    };

    const exportIt = async () => {
        if (ready === null) return;
        const warning = await exportFaction(ready.record);
        setNotice(warning === null ? { text: `导出了“${ready.record.name}”：下载的 .json 文件里有记录和派系板图。右下“新的派系”里点“从文件导入”能载回来` } : { text: warning, bad: true });
    };
    const importIt = async (file: File | undefined) => {
        if (file === undefined) return;
        const result = await importFaction(file);
        if (!result.ok) return setNotice({ text: `没导入：${result.message}`, bad: true });
        // 服务器上已经有一模一样的（编号一样）：当作打开它
        const ok = validateRecord(result.record).length === 0;
        const id = ok ? recordId(normalizeRecord(result.record)) : null;
        const same = entries.find((f) => f.id === id);
        open({ record: result.record, base: same?.id ?? null }, `导入了“${result.record.name}”${same !== undefined ? "（服务器上已经有一模一样的）" : ""}。${result.note}`);
    };

    const adopt = async () => {
        if (saved === undefined) return;
        setBusy(true);
        const reply = await setAdopted(saved.id, !saved.adopted, nickname);
        setBusy(false);
        setNotice(reply.ok ? { text: reply.data.adopted ? "收录了：开局设置的“民间”一栏里默认勾着它" : "取消收录了：它回到“未收录”一栏，默认不勾" } : { text: `没成功：${reply.message}`, bad: true });
        void reload();
    };

    const remove = async () => {
        if (saved === undefined) return;
        setBusy(true);
        const reply = await deleteFaction(saved.id, nickname);
        setBusy(false);
        if (!reply.ok) return setNotice({ text: `没删掉：${reply.message}`, bad: true });
        open({ record: emptyRecord(), base: null }, `删掉了“${factionName(saved.id as FactionId)}”（连以前的各版一共 ${reply.data.records} 份）。想找回来：右下修改记录里那条“删除”，点“载入”再保存`);
        void reload();
    };

    /** 从修改记录里把当时的内容载回表单。保存时它换下的是这个派系现在最新的那一份（顺着"改了"的记录往后找）；那个派系已经不在了就算新建 */
    const loadFromLog = async (item: FactionLogItem) => {
        const reply = await fetchLogEntry(item.seq);
        if (!reply.ok || reply.data.record === undefined) return setNotice({ text: `读不到这一条：${reply.ok ? "它没有带内容" : reply.message}`, bad: true });
        let current: string | null = item.action === "edit" || item.action === "create" ? item.factionId : null;
        for (let i = 0; i < 100 && current !== null && !entries.some((f) => f.id === current); i++) {
            current = log.find((e) => e.action === "edit" && e.previous === current)?.factionId ?? null;
        }
        const when = `${shortTime(item.at)} ${item.by || "有人"}${ACTION_NAME[item.action]}的“${item.name}”`;
        open(
            { record: reply.data.record, base: current },
            current === null ? `载入了 ${when}。这个派系现在不在名单里，点保存就把它存回来` : `载入了 ${when}。点保存，就用这一版换下现在的`,
        );
    };

    const usedItems = record.abilities.map((a) => a.item);
    const setAbility = (index: number, key: string, value: ParamValue) =>
        edit({ abilities: record.abilities.map((a, i) => (i === index ? { ...a, params: { ...a.params, [key]: value } } : a)) });

    return (
        <Shell wide>
            <header className="page-head">
                <span className="ui-kicker">自己做派系</span>
                <h1>派系工坊</h1>
                <p className="muted">
                    把官方派系用过的能力拼成一个新派系，或者复制一个官方派系来改数值。
                    {tryOnly ? "做好了点“试玩”开一局看看效果。" : (
                        <>做好的存在服务器上，开局设置里打开“民间派系”就能用。能进这个网站的人都能在这里新建、修改、删除，每一次改动都记在右下的修改记录里。</>
                    )}
                </p>
            </header>
            {tryOnly && (
                <p className="ui-notice" role="status">
                    现在只能试玩：保存、收录、删除先关掉了。填好以后点“试玩”，开一局本地试玩看看效果。
                    这里填的内容不会存到服务器上，只留在这个网页里，刷新页面就没了。
                </p>
            )}
            {loaded && listError !== null && (
                <p className="ui-notice ui-notice-error" role="alert">
                    连不上游戏服务器（{listError}）：现在存不了、也看不到名单。表单、预览、试玩照常能用
                </p>
            )}

            <div className="ws-main">
                <section className="ui-panel ui-pad ws-bar">
                    <div className="ws-bar-title">
                        <h2 className="panel-heading">{saved !== undefined ? (changed ? `在改：${saved.record.name}` : saved.record.name) : tryOnly ? "新的派系" : "新的派系（还没保存）"}</h2>
                        <small className="muted">{saved !== undefined && !changed ? `${saved.adopted ? "收录" : "未收录"} · ${saved.author || "没留名字"}存的` : saved !== undefined ? "有改动还没保存；保存以后换下原来那一份" : tryOnly ? "只能试玩，不会存到服务器上" : "保存以后出现在右下的名单里"}</small>
                    </div>
                    <div className="ws-bar-buttons">
                        <button type="button" className="ui-btn ui-btn-primary" disabled={ready === null || busy || !changed || !writable} title={tryOnly ? TRY_ONLY_TITLE : undefined} onClick={() => void save()}>{changed ? "保存" : "已保存"}</button>
                        <button type="button" className="ui-btn" disabled={ready === null} title="不用保存，直接用现在填的开一局 2 人的本地试玩（会盖掉上一局本地试玩的存档）" onClick={tryOut}>试玩</button>
                        <button type="button" className="ui-btn" disabled={ready === null || check.status === "running"} title="在后台打十几局随机对局，看这个派系会不会把游戏弄坏（要十几秒）" onClick={selfCheck}>自检</button>
                        <button type="button" className="ui-btn" disabled={ready === null} title="下载一个 .json 文件，记录和派系板图都在里面" onClick={() => void exportIt()}>导出</button>
                        {saved !== undefined && (
                            <button type="button" className="ui-btn" disabled={busy || !writable} title={tryOnly ? TRY_ONLY_TITLE : saved.adopted ? "放回“未收录”一栏" : "放进开局设置的“民间”一栏，默认勾着"} onClick={() => void adopt()}>
                                {saved.adopted ? "取消收录" : "收录"}
                            </button>
                        )}
                        {saved !== undefined && (confirmDelete ? (
                            <>
                                <button type="button" className="ui-btn ws-danger" disabled={busy} onClick={() => void remove()}>确定删除</button>
                                <button type="button" className="ui-btn ui-btn-quiet" onClick={() => setConfirmDelete(false)}>不删了</button>
                            </>
                        ) : (
                            <button type="button" className="ui-btn ui-btn-quiet" disabled={busy || !writable} title={tryOnly ? TRY_ONLY_TITLE : undefined} onClick={() => setConfirmDelete(true)}>删除</button>
                        ))}
                    </div>
                    {confirmDelete && <p className="ws-warn">删除会把“{saved?.record.name}”和它以前的各版都从服务器上拿掉，没有别的派系在用的图也一起拿掉。带它的老对局不受影响。修改记录里会留着它的内容。</p>}
                </section>

                {notice !== null && (
                    <div className={notice.bad === true ? "ui-notice ui-notice-error ws-notice" : "ui-notice ws-notice"} role={notice.bad === true ? "alert" : "status"}>
                        <div>
                            {notice.text}
                            {notice.problems !== undefined && <ul>{notice.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
                        </div>
                        <button type="button" onClick={() => setNotice(null)} aria-label="关闭提示">×</button>
                    </div>
                )}
                {problems.length > 0 && (
                    <div className="ws-problems" role="alert">
                        <b>还有 {problems.length} 处要改，改好才能保存、试玩：</b>
                        <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
                    </div>
                )}
                {check.status !== "idle" && <SelfCheckPanel stale={preview === null || check.id !== preview.id} />}

                <div className="ws-cols">
                    <div className="ws-form">
                        <section className="ui-panel ui-pad">
                            <h3 className="ui-kicker">名字和派系板图</h3>
                            <Row label={`名字（最多 ${RECORD_LIMITS.name} 个字）`}>
                                <input className="field-input ws-name" value={record.name} maxLength={RECORD_LIMITS.name * 2} onChange={(e) => edit({ name: e.target.value })} />
                            </Row>
                            <div className="ws-art-row">
                                <label className="ui-btn ws-file">
                                    {record.art === null ? "选一张图" : "换一张图"}
                                    <input type="file" accept="image/*" onChange={(e) => { pickImage(e.target.files?.[0]); e.target.value = ""; }} />
                                </label>
                                {record.art !== null && cropSrc === null && <button type="button" className="ui-btn ui-btn-quiet" onClick={() => edit({ art: null })}>不要图</button>}
                                {cropSrc === null && <small className="muted">照片、截图都行，选好以后框出派系板那一块。不传也行，会用一张写着名字的占位图</small>}
                            </div>
                            {cropSrc !== null && (
                                <CropBox
                                    src={cropSrc} onDone={(image) => void takeCropped(image)} onCancel={closeCrop}
                                    onFail={() => { closeCrop(); setNotice({ text: "浏览器打不开这张图（格式不认识，或者文件坏了）。换成 jpg、png 再试", bad: true }); }}
                                />
                            )}
                            {record.art !== null && cropSrc === null && <p className="muted ws-hint">在右边预览的图上点一下人物的脸，头像就裁那一块。</p>}
                        </section>

                        <section className="ui-panel ui-pad">
                            <h3 className="ui-kicker">开局</h3>
                            <Row label="另外多拿">
                                <Bundle value={record.start} max={START_MAX} onChange={(start) => edit({ start })} />
                            </Row>
                            <Row label="学科等级">
                                <div className="ws-nums">
                                    {DISCIPLINES.map((d) => (
                                        <Num
                                            key={d} label={DISCIPLINE_NAME[d]} value={record.startScience[d] ?? 0} min={0} max={OPENING_LIMITS.science}
                                            onChange={(n) => {
                                                const { [d]: _old, ...rest } = record.startScience;
                                                edit({ startScience: n === 0 ? rest : { ...rest, [d]: n } });
                                            }}
                                        />
                                    ))}
                                </div>
                            </Row>
                            <div className="ws-nums">
                                <Num label="任选学科前进几次" value={record.scienceChoices} min={0} max={OPENING_LIMITS.scienceChoices} onChange={(scienceChoices) => edit({ scienceChoices })} />
                                <Num label="手上有几个附楼" value={record.startAnnexes} min={0} max={OPENING_LIMITS.annexes} onChange={(startAnnexes) => edit({ startAnnexes })} />
                            </div>
                            <Row label="开局变体">
                                <select className="field-input ws-select" value={record.setup ?? ""} onChange={(e) => edit({ setup: e.target.value === "" ? null : e.target.value as SetupVariant })}>
                                    <option value="">没有（照常放两座工坊）</option>
                                    {SETUP_VARIANTS.map((v) => <option key={v} value={v}>{SETUP_VARIANT_LABEL[v]}</option>)}
                                </select>
                            </Row>
                        </section>

                        <section className="ui-panel ui-pad">
                            <h3 className="ui-kicker">能力（{record.abilities.length}）</h3>
                            {record.abilities.map((ability, index) => {
                                const item = catalogItem(ability.item);
                                return (
                                    <div key={ability.item} className="ws-ability">
                                        <header>
                                            <b>{item?.label ?? `清单里没有的一项：${ability.item}`}</b>
                                            {item !== undefined && <small className="muted">出自{item.from}</small>}
                                            <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" onClick={() => edit({ abilities: record.abilities.filter((_, i) => i !== index) })}>去掉</button>
                                        </header>
                                        {item !== undefined && layoutOf(item.params).map((part, k) => {
                                            if (part.kind === "table") {
                                                return <BundleTable key={k} rows={part.rows} params={ability.params} onChange={(key, v) => setAbility(index, key, v)} />;
                                            }
                                            if (part.kind === "ints") {
                                                return (
                                                    <div key={k} className="ws-nums">
                                                        {part.specs.map((spec) => <Param key={spec.key} spec={spec} value={ability.params[spec.key]} onChange={(v) => setAbility(index, spec.key, v)} />)}
                                                    </div>
                                                );
                                            }
                                            return <Param key={k} spec={part.spec} value={ability.params[part.spec.key]} onChange={(v) => setAbility(index, part.spec.key, v)} />;
                                        })}
                                    </div>
                                );
                            })}
                            <label className="field">
                                <span>添加一项能力</span>
                                <select
                                    className="field-input ws-fill" value=""
                                    onChange={(e) => {
                                        const item = catalogItem(e.target.value);
                                        if (item !== undefined) edit({ abilities: [...record.abilities, { item: item.key, params: defaultParams(item) }] });
                                    }}
                                >
                                    <option value="">选一项…</option>
                                    {CATALOG.filter((item) => !usedItems.includes(item.key)).map((item) => (
                                        <option key={item.key} value={item.key}>{item.group === "opening" ? "开局：" : ""}{item.label}（{item.from}）</option>
                                    ))}
                                </select>
                            </label>
                        </section>
                    </div>

                    {/* 右边一栏：上面预览，下面新建 / 复制、服务器上的名单、修改记录 */}
                    <div className="ws-right">
                        <aside className="ws-preview">
                            <section className="ui-panel ui-pad">
                                <h3 className="ui-kicker">预览</h3>
                                {preview === null ? <p className="muted">把上面列的问题改好，这里就能看到派系板和能力说明</p> : (
                                    <>
                                        <div className="ws-preview-head">
                                            <FactionToken faction={preview.id} name={record.name} color="#F5C451" size={56} />
                                            <div>
                                                <b>{record.name}</b>
                                                <small className="muted">编号 {preview.id}</small>
                                            </div>
                                        </div>
                                        {boardUrl !== null ? (
                                            <>
                                                <div className="ws-board">
                                                    <img
                                                        src={boardUrl} alt={`${record.name}的派系板`} onClick={pickAvatar} title="点一下人物的脸，头像就裁那一块"
                                                        onLoad={(e) => setBoardSize({ url: boardUrl, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                                                    />
                                                    {/* 玩家板上留下的那一块：框外面压暗 */}
                                                    {kept !== null && (
                                                        <b className="ws-kept" aria-hidden style={{
                                                            left: `${kept.x0 * 100}%`, top: `${kept.y0 * 100}%`, width: `${(kept.x1 - kept.x0) * 100}%`, height: `${(kept.y1 - kept.y0) * 100}%`,
                                                        }} />
                                                    )}
                                                    <i style={{ left: `${record.art!.avatar.x * 100}%`, top: `${record.art!.avatar.y * 100}%` }} aria-hidden />
                                                </div>
                                                {kept !== null && boardSize !== null && (
                                                    <>
                                                        <p className="muted ws-hint">
                                                            压暗的部分在玩家板上看不到：最上面一条要露出印着的初始资源
                                                            {sidesCut && "；这张图的长宽比和派系板（约 3 : 2）不一样，多出来的" + (kept.x0 > 0.01 ? "两边" : "上下") + "也裁掉了"}。
                                                            头像不受影响，从整张图上取。
                                                        </p>
                                                        <h4>玩家板上的样子</h4>
                                                        <div className="ws-cropped" style={{ aspectRatio: `${(kept.x1 - kept.x0) * boardSize.w} / ${(kept.y1 - kept.y0) * boardSize.h}` }}>
                                                            <img src={boardUrl} alt="" draggable={false} style={{
                                                                width: `${100 / (kept.x1 - kept.x0)}%`, height: `${100 / (kept.y1 - kept.y0)}%`,
                                                                left: `${(-kept.x0 / (kept.x1 - kept.x0)) * 100}%`, top: `${(-kept.y0 / (kept.y1 - kept.y0)) * 100}%`,
                                                            }} />
                                                        </div>
                                                    </>
                                                )}
                                            </>
                                        ) : <p className="muted ws-hint">没有派系板图，桌面上会用一张写着名字的占位图。</p>}
                                        <h4>能力说明（照数值自动生成，按 4 人局写）</h4>
                                        {preview.lines.length === 0 ? <p className="muted">没有特别的能力：开局和官方的白板一样</p> : (
                                            <ul className="ws-lines">{preview.lines.map((line) => <li key={line}>{line}</li>)}</ul>
                                        )}
                                    </>
                                )}
                            </section>
                        </aside>
                        <aside className="ws-side">
                            <section className="ui-panel ui-pad">
                                <h2 className="panel-heading">新的派系</h2>
                                <button type="button" className="ui-btn ws-wide" onClick={() => open({ record: emptyRecord(), base: null })}>从空白开始</button>
                                <div className="ws-copy">
                                    <span className="ws-param-label">从官方派系复制一个来改</span>
                                    <select className="field-input" aria-label="复制哪个派系" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value as OfficialFactionId)}>
                                        {COPYABLE.map((id) => <option key={id} value={id}>{factionName(id)}</option>)}
                                    </select>
                                    <select className="field-input" aria-label="哪个版本" value={copyVersion} onChange={(e) => setCopyVersion(e.target.value)}>
                                        {VERSIONS.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                                    </select>
                                    <button type="button" className="ui-btn" onClick={copyOfficial}>复制过来</button>
                                </div>
                                <label className="ui-btn ws-wide ws-file" title="载入一个导出的 .json 文件（记录和派系板图）">
                                    从文件导入
                                    <input type="file" accept=".json,application/json" onChange={(e) => { void importIt(e.target.files?.[0]); e.target.value = ""; }} />
                                </label>
                            </section>

                            {/* 只能试玩、服务器上也没有存过的派系和记录时，这两栏是空的，不显示 */}
                            {!(tryOnly && entries.length === 0 && log.length === 0) && (<>
                            <section className="ui-panel ui-pad">
                                <h2 className="panel-heading">服务器上的派系（{entries.length}）</h2>
                                {entries.length === 0 ? <p className="muted">{loaded ? "还没有人存过派系" : "正在拿名单…"}</p> : (
                                    <ul className="ws-list">
                                        {entries.map((f) => (
                                            <li key={f.id}>
                                                <button type="button" className={f.id === draft.base ? "ws-entry on" : "ws-entry"} onClick={() => open({ record: f.record, base: f.id })}>
                                                    <FactionToken faction={f.id} name={f.record.name} color="#8fb3c9" size={30} />
                                                    <span className="ws-entry-name">
                                                        <b>{f.record.name}</b>
                                                        <small>{f.author || "没留名字"} · {shortTime(f.createdAt)}</small>
                                                    </span>
                                                    <span className={f.adopted ? "ui-tag ui-tag-gold" : "ui-tag"}>{f.adopted ? "收录" : "未收录"}</span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>

                            <section className="ui-panel ui-pad">
                                <h2 className="panel-heading">修改记录</h2>
                                {log.length === 0 ? <p className="muted">还没有记录</p> : (
                                    <ol className="ws-log">
                                        {log.map((e) => (
                                            <li key={e.seq}>
                                                <span className="ws-log-text">
                                                    <small>{shortTime(e.at)}</small>
                                                    <span><b>{e.by || "有人"}</b> {ACTION_NAME[e.action]} <b>{e.name}</b></span>
                                                </span>
                                                {(e.action === "create" || e.action === "edit" || e.action === "delete") && (
                                                    <button type="button" className="ui-btn ui-btn-sm ui-btn-quiet" title="把当时的内容载回左边的表单，再点保存就恢复成这一版" onClick={() => void loadFromLog(e)}>载入</button>
                                                )}
                                            </li>
                                        ))}
                                    </ol>
                                )}
                                <p className="muted ws-hint">“谁”是他在这个网站上起的名字，没有账户，只能当参考。</p>
                            </section>
                            </>)}
                        </aside>
                    </div>
                </div>
            </div>
        </Shell>
    );
}
