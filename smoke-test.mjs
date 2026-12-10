import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const t = new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL("index.js", import.meta.url))] });
const c = new Client({ name: "test", version: "0" });
await c.connect(t);
const { tools } = await c.listTools();
console.log("TOOLS:", tools.map(x => x.name).join(", "));
const calls = [
  ["get_liquidation_zones", { symbol: "BTC" }],
  ["get_global_volume", { symbol: "eth" }],
  ["get_liquidity_flow", { timeframe: "4h", sort: "inflow", limit: 3 }],
  
  
  
  
  ["get_coin_flow", { symbol: "PEPE" }], ["get_liquidation_zones", { symbol: "pepe" }],
  ["list_supported_coins", {}],
  ["get_liquidation_zones", { symbol: "NOTACOIN" }],
];
for (const [n, a] of calls) {
  const r = await c.callTool({ name: n, arguments: a });
  console.log(`\n===== ${n} ${JSON.stringify(a)}${r.isError ? " [ERROR]" : ""}\n` + r.content[0].text);
}
await c.close();
