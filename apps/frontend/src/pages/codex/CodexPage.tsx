import "./codex.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Shell } from "../../app/Shell.tsx";
import { href, navigate } from "../../app/router.ts";
import { CATEGORIES, itemsOf, type CodexCategory, type CodexItem } from "./data.ts";

/**
 * #/codex/分类/组件：组件图鉴。上面是分类页签和搜索，下面是卡片网格；
 * 网址里带了组件就打开它的大图。卡片和大图的样式照开局工具（codex.css）
 */
export function CodexPage({ category, item }: { category: string | null; item: string | null }) {
    const current = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0];
    const [query, setQuery] = useState("");
    const q = query.trim();

    // 搜索：所有分类里名字或说明里有这几个字的
    const results = useMemo(() => {
        if (q === "") return null;
        return CATEGORIES
            .map((c) => ({ category: c, items: itemsOf(c).filter((i) => i.name.includes(q) || i.lines.some((l) => l.includes(q))) }))
            .filter((r) => r.items.length > 0);
    }, [q]);

    const open = (c: CodexCategory, i: CodexItem) => navigate({ name: "codex", category: c.id, item: i.id });
    const openCategory = item === null ? null : current;
    const openItem = openCategory ? itemsOf(openCategory).find((i) => i.id === item) ?? null : null;

    return (
        <Shell>
            <div className="codex">
                <header className="codex-head">
                    <div>
                        <span className="ui-kicker">组件图鉴</span>
                        <h1>{results ? `搜索「${q}」` : current.name}<small>{results ? `${results.reduce((n, r) => n + r.items.length, 0)} 件` : current.note}</small></h1>
                    </div>
                    <label className="codex-search">
                        <span aria-hidden>⌕</span>
                        <input value={query} placeholder="搜索：铲、书、能量、学者……" onChange={(e) => setQuery(e.target.value)} aria-label="搜索组件" />
                        {query && <button type="button" onClick={() => setQuery("")} aria-label="清空">×</button>}
                    </label>
                </header>

                <nav className="codex-tabs" aria-label="分类">
                    {CATEGORIES.map((c) => (
                        <a
                            key={c.id} href={href({ name: "codex", category: c.id, item: null })}
                            className={!results && c.id === current.id ? "codex-tab on" : "codex-tab"}
                            onClick={() => setQuery("")}
                        >
                            {c.name}<em>{itemsOf(c).length}</em>
                        </a>
                    ))}
                </nav>

                {results ? (
                    results.length === 0 ? <p className="muted codex-empty">没有找到。换个词试试，比如"工具""学科"。</p> : results.map((r) => (
                        <CardGroup key={r.category.id} category={r.category} title={r.category.name} items={r.items} onOpen={open} />
                    ))
                ) : (
                    current.groups.map((g, k) => (
                        <CardGroup key={k} category={current} title={current.groups.length > 1 ? g.title : null} items={g.items} onOpen={open} />
                    ))
                )}
            </div>
            {openCategory && openItem && <Detail category={openCategory} item={openItem} />}
        </Shell>
    );
}

function CardGroup({ category, title, items, onOpen }: {
    category: CodexCategory; title: string | null; items: CodexItem[]; onOpen: (c: CodexCategory, i: CodexItem) => void;
}) {
    return (
        <section className="codex-group">
            {title && <h3>{title} · {items.length}</h3>}
            <div className="codex-grid" style={{ ["--cols" as string]: category.cols }}>
                {items.map((i) => (
                    <button key={i.id} type="button" className="ccard" onClick={() => onOpen(category, i)} aria-label={`查看 ${i.name} 的大图`}>
                        <CardArt category={category} item={i} />
                        <span className="ccard-text">
                            <b>{i.color && <i className="ccard-dot" style={{ background: i.color }} aria-hidden />}{i.name}</b>
                            <small>{i.note}</small>
                        </span>
                    </button>
                ))}
            </div>
        </section>
    );
}

function CardArt({ category, item }: { category: CodexCategory; item: CodexItem }) {
    if (category.shape.kind === "portrait") {
        return <span className="ccard-art ccard-portrait" style={{ backgroundImage: `url(${item.img})` }} aria-hidden />;
    }
    return (
        <span className="ccard-art ccard-contain" style={{ aspectRatio: String(category.shape.ratio) }} aria-hidden>
            <img src={item.img} alt="" loading="lazy" draggable={false} />
        </span>
    );
}

/** 大图：开局工具那样的对话框。左右方向键、两边的箭头翻到同一类的上一个、下一个 */
function Detail({ category, item }: { category: CodexCategory; item: CodexItem }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [variant, setVariant] = useState(0);
    const items = itemsOf(category);
    const index = items.findIndex((i) => i.id === item.id);
    const close = () => navigate({ name: "codex", category: category.id, item: null }, true);
    const go = (step: number) => {
        const next = items[(index + step + items.length) % items.length];
        navigate({ name: "codex", category: category.id, item: next.id }, true);
    };

    useEffect(() => {
        if (dialog.current && !dialog.current.open) dialog.current.showModal();
    }, []);
    useEffect(() => setVariant(0), [item.id]);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "ArrowLeft") go(-1);
            if (e.key === "ArrowRight") go(1);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    });

    const v = item.variants?.[variant];
    const img = v?.img ?? item.img;
    const lines = v?.lines ?? item.lines;
    const title = v?.name ?? item.name;
    return (
        <dialog
            ref={dialog} className="cdetail"
            onCancel={(e) => { e.preventDefault(); close(); }}
            // 点对话框外面（背景）关上：点到的是 <dialog> 自己而不是里面的东西
            onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        >
            <header>
                <h2>{item.color && <i className="ccard-dot" style={{ background: item.color }} aria-hidden />}{title}</h2>
                <span className="cdetail-tag">{category.name}</span>
                <span className="cdetail-count">{index + 1} / {items.length}</span>
                <button type="button" className="cbtn" onClick={close}>关闭</button>
            </header>
            {item.variants && (
                <div className="cdetail-variants" role="radiogroup" aria-label="版本">
                    {item.variants.map((x, k) => (
                        <button key={x.label} type="button" role="radio" aria-checked={k === variant} className={k === variant ? "on" : undefined} onClick={() => setVariant(k)}>{x.label}</button>
                    ))}
                </div>
            )}
            <div className="cdetail-art">
                <button type="button" className="cdetail-nav cdetail-prev" onClick={() => go(-1)} aria-label="上一个">‹</button>
                <img key={img} src={img} alt={title} />
                <button type="button" className="cdetail-nav cdetail-next" onClick={() => go(1)} aria-label="下一个">›</button>
            </div>
            <ul className="cdetail-lines">
                {lines.map((l) => <li key={l}>{l}</li>)}
            </ul>
        </dialog>
    );
}
