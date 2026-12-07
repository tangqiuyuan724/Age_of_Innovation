// 民间派系（M7-1）：把 packages/community 里的派系登记进引擎。前端只有这一处引用那个包；
// 界面上要的名字、能力说明都从引擎的登记表里拿（registeredFactions、factionModule）。
// main.tsx 第一行就引用这里：本地试玩开局、读存档、画界面之前都已经登记好了
import { registerCommunity } from "@aoi/community";
import { registerDemoFaction } from "./dev/demoFaction.ts";

registerCommunity();

// 开发时，网址带 ?demoFaction（比如 http://localhost:3000/?demoFaction#/local）：再登记一个演示派系，用来点"派系行动"和专属决策的界面。
// 服务器不认识它，只能在本地试玩里用；打包出来的正式网页里 import.meta.env.DEV 是 false，这一段连同演示派系的代码都不会打进去
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("demoFaction")) registerDemoFaction();
