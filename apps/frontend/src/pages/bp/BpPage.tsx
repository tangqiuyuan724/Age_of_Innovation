import "./bp.css";
import { useState } from "react";
import { Shell } from "../../app/Shell.tsx";

// #/bp：BP 模拟器。@月海 做的单文件网页，原样放在 iframe 里，网站这边只加一条标题栏写明出处。
// 文件由 tools/assets/make_bp_simulator.py 从 素材/大创造时代BP模拟器.html 生成到 public/game-assets/
// （里面有官方美术，和别的贴图一样不提交，部署时跟着网页上去）。
const SRC = `${import.meta.env.BASE_URL}game-assets/bp-simulator.html`;

export function BpPage() {
    const [missing, setMissing] = useState(false);

    // 文件不在时服务器（Caddy 的 try_files、Vite）会把网站首页塞进 iframe：认出来，换成提示
    const onLoad = (e: React.SyntheticEvent<HTMLIFrameElement>) => {
        try {
            const doc = e.currentTarget.contentDocument;
            if (doc?.getElementById("root")) setMissing(true);
        } catch {
            // 跨域读不到就当它正常
        }
    };

    return (
        <Shell wide>
            <div className="bp-page">
                <div className="bp-head">
                    <h1>BP 模拟器</h1>
                    <span className="bp-credit">来自 @月海</span>
                    <span className="muted bp-sub">摆池设置、BP 顺序建议、逐步走选秀</span>
                    <a className="ui-btn ui-btn-quiet bp-open" href={SRC} target="_blank" rel="noreferrer">新窗口打开 ↗</a>
                </div>
                {missing ? (
                    <section className="ui-panel bp-missing">
                        <h2>缺少 BP 模拟器文件</h2>
                        <p className="muted">
                            把月海的 <code>大创造时代BP模拟器.html</code> 放进 <code>素材/</code>，在仓库根目录运行
                            <code>python3 tools/assets/make_bp_simulator.py</code>，再刷新这一页。
                        </p>
                    </section>
                ) : (
                    <iframe className="bp-frame" src={SRC} title="BP 模拟器（来自 @月海）" onLoad={onLoad} />
                )}
            </div>
        </Shell>
    );
}
