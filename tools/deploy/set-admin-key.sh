#!/usr/bin/env bash
# 在你的 Mac 上运行：管理页（#/games：历史对局、回放）的密钥。
#   ./tools/deploy/set-admin-key.sh          还没有就生成一个；有了就显示出来（顺便确认服务器上是这一个）
#   ./tools/deploy/set-admin-key.sh --new    换一个新的，旧的马上作废（比如觉得密钥泄露了）
#
# 密钥存在 server.env 的 ADMIN_KEY（不会提交到 git），服务器上的 Caddy 拿它核对管理页的请求。
# 改完马上更新服务器，不用重新部署，正在玩的人不受影响。
# 用法：打开管理页，第一次会让你粘贴密钥，浏览器记住以后就不用再输了。换浏览器、清了浏览器数据要再粘一次。
source "$(dirname "$0")/common.sh"

ENV_FILE="$DEPLOY_DIR/server.env"
CURRENT="$(grep '^ADMIN_KEY=' "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '"' || true)"

if [ -n "$CURRENT" ] && [ "${1:-}" != "--new" ]; then
    KEY="$CURRENT"
else
    # 24 个随机字节写成 48 位十六进制
    KEY="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
    TMP_FILE="$ENV_FILE.tmp"
    if grep -q '^ADMIN_KEY=' "$ENV_FILE"; then
        awk -v line="ADMIN_KEY=$KEY" '/^ADMIN_KEY=/ { print line; next } { print }' "$ENV_FILE" > "$TMP_FILE"
    else
        { cat "$ENV_FILE"; printf '\n# 管理页的密钥（set-admin-key.sh 生成的，换密钥：set-admin-key.sh --new）\nADMIN_KEY=%s\n' "$KEY"; } > "$TMP_FILE"
    fi
    mv "$TMP_FILE" "$ENV_FILE"
    if [ -n "$CURRENT" ]; then echo "换了新密钥，旧的已经作废"; else echo "生成了管理密钥"; fi
fi

ADMIN_KEY="$KEY"
render_caddy

echo
echo "管理密钥：$KEY"
if command -v pbcopy >/dev/null 2>&1; then
    printf '%s' "$KEY" | pbcopy
    echo "（已经复制到剪贴板）"
fi
echo "管理页：$SITE_URL/#/games  第一次打开时把密钥粘进去"
