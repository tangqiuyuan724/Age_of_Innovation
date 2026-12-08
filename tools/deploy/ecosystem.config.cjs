// pm2 的配置：让游戏服务器在服务器上一直跑着，崩了自动重启，服务器重启以后也自动起来。
// deploy.sh 会用它：pm2 startOrReload /srv/aoi/current/tools/deploy/ecosystem.config.cjs
//
// （apps/backend/ecosystem.config.cjs 是 Colyseus 模板给 Colyseus Cloud 用的，我们不用它）
module.exports = {
    apps: [
        {
            name: "aoi",
            // current 总是指向最新上传的那个版本
            cwd: "/srv/aoi/current/apps/backend",
            script: "src/index.ts",
            // 和开发时一样用 tsx 直接跑 TypeScript，不用先编译
            interpreter: "node",
            interpreter_args: "--import tsx",
            env: {
                NODE_ENV: "production",
                PORT: "2567",
                // 派系工坊能不能保存（还有传图、收录、删除）。不写就是关着，派系工坊只能试玩；
                // 要打开就把下面这行前面的 // 去掉，再跑一次 deploy.sh
                // AOI_FACTION_WRITES: "1",
            },
            // 日志每行前面加上时间（服务器时区是北京时间）
            log_date_format: "YYYY-MM-DD HH:mm:ss",
            // 内存涨到 500MB 就重启一下（正常大约 150MB）
            max_memory_restart: "500M",
            // 重启时给它 5 秒把房间收尾
            kill_timeout: 5000,
        },
    ],
};
