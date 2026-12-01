import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * 顶栏最右边的「⋯」：不常用的按钮（随机走、结束试玩、离开房间……）收在这里。
 * 点「⋯」打开，点菜单外面或者按 Esc 关上
 */
export function MoreMenu({ children }: { children: ReactNode }) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: PointerEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(false);
        };
        document.addEventListener("pointerdown", onDown);
        document.addEventListener("keydown", onKey);
        // 返回的函数在菜单关上（或组件消失）时执行：把上面加的监听拿掉
        return () => {
            document.removeEventListener("pointerdown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    return (
        <div className="more" ref={ref}>
            <button type="button" className="btn btn-icon" aria-haspopup="menu" aria-expanded={open} title="更多" onClick={() => setOpen(!open)}>⋯</button>
            {open && (
                // 点了菜单里的一个按钮就关上；"随机走…"这种还要再选一步的（带 aria-expanded）不关
                <div
                    className="more-panel popover" role="menu"
                    onClick={(e) => {
                        const item = (e.target as HTMLElement).closest("button, a");
                        if (item && !item.hasAttribute("aria-expanded")) setOpen(false);
                    }}
                >
                    {children}
                </div>
            )}
        </div>
    );
}
