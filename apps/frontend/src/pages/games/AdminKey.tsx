import { useState } from "react";
import { href } from "../../app/router.ts";
import { adminKey, setAdminKey } from "./api.ts";

/**
 * 没有管理密钥、或者密钥不对时显示的（列表页、回放页共用）：粘贴密钥，记在这个浏览器里，再试一次。
 * 密钥在你 Mac 上跑 ./tools/deploy/set-admin-key.sh 得到
 */
export function AdminKey({ onSaved }: { onSaved: () => void }) {
    const wrong = adminKey() !== "";
    const [value, setValue] = useState("");
    const save = () => {
        const key = value.trim();
        if (!key) return;
        setAdminKey(key);
        setValue("");   // 不对的话框里不留着上一次输的
        onSaved();
    };
    return (
        <section className="ui-panel empty-page">
            <h1>{wrong ? "管理密钥不对" : "需要管理密钥"}</h1>
            <p className="muted">
                {wrong
                    ? "这个浏览器记着的密钥服务器不认了（可能换过密钥）。粘贴新的密钥再试一次。"
                    : "这一页不对外开放。粘贴一次管理密钥，这个浏览器会记住，以后不用再输。"}
            </p>
            <form className="admin-key-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
                <input
                    className="field-input" type="password" autoComplete="off" spellCheck={false} autoFocus
                    placeholder="管理密钥" value={value} onChange={(e) => setValue(e.target.value)}
                />
                <button type="submit" className="ui-btn ui-btn-primary" disabled={!value.trim()}>进入</button>
            </form>
            <p className="muted admin-key-hint">密钥在你 Mac 上的项目文件夹里跑 <code>./tools/deploy/set-admin-key.sh</code> 得到（会自动复制到剪贴板）。</p>
            <a className="ui-btn ui-btn-quiet" href={href({ name: "home" })}>回首页</a>
        </section>
    );
}
