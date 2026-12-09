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
                // 派系工坊能不能保存（还有传图、删除；收录另外看下面那一项）。不写就是关着，派系工坊只能试玩。
                // 12-10 打开了。要再关上：改成 "0"（不要只在前面加 //：pm2 会记着上一次的环境变量，不一定关得掉），再跑一次 deploy.sh
                AOI_FACTION_WRITES: "1",
                // 派系工坊能不能收录、取消收录（12-10 起和保存分开管）。不写就是关着：大家能存、能改、能删，不能收录。
                // 要打开就改成 "1"，再跑一次 deploy.sh。保存关着时收录一定关着
                AOI_FACTION_ADOPT: "0",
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
