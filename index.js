#!/usr/bin/env node
// Tradeeon MCP server: live crypto liquidation zones, global volume and
// liquidity flow for AI assistants. Read-only, no account or API key.
// Data: https://www.tradeeon.com

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createRequire } from "node:module";

const { version: VERSION } = createRequire(import.meta.url)("./package.json");
const API = (process.env.TRADEEON_API_URL || "https://api.tradeeon.com/api").replace(/\/$/, "");
const SITE = "https://www.tradeeon.com";
const CACHE_MS = 60_000;
const FLOW_TIMEFRAMES = ["4h", "1d"];

// ---------- helpers ----------

const cache = new Map();

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function get(path) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  let res;
  try {
    res = await fetch(API + path, {
      headers: { "User-Agent": `tradeeon-mcp/${VERSION}`, Accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw new ApiError(0, `Could not reach Tradeeon (${err.message}). Try again in a moment.`);
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) throw new ApiError(res.status, body?.detail || `Tradeeon returned HTTP ${res.status}`);
  const data = body?.data ?? body;
  cache.set(path, { at: Date.now(), data });
  return data;
}

const link = (path, content) =>
  `${SITE}${path}?utm_source=mcp&utm_medium=ai_assistant&utm_content=${content}`;

const coinOf = (symbol) =>
  String(symbol || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/USDT$/, "");

function usd(n) {
  if (typeof n !== "number" || !isFinite(n)) return "n/a";
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1)}K`;
  return `${s}$${a.toFixed(2)}`;
}

function price(n) {
  if (typeof n !== "number" || !isFinite(n)) return "n/a";
  const digits = n >= 100 ? 0 : n >= 1 ? 2 : n >= 0.01 ? 4 : 8;
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

const pct = (n, d = 1) => (typeof n === "number" && isFinite(n) ? `${n > 0 ? "+" : ""}${n.toFixed(d)}%` : "n/a");
const share = (n) => (typeof n === "number" && isFinite(n) ? `${(n * 100).toFixed(1)}%` : "n/a");
const ago = (ms) => {
  if (!ms) return "";
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  return m < 1 ? "just now" : m < 120 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

// "PEPE" trades as 1000PEPEUSDT: look the ticker up in the coin list first.
async function futuresSymbol(coin) {
  try {
    const d = await get("/liq-map/symbols");
    const hit = (d.symbols || []).find((s) => s.name?.toUpperCase() === coin || s.symbol === `${coin}USDT`);
    if (hit) return hit.symbol;
  } catch {
    /* fall through */
  }
  return `${coin}USDT`;
}

// Binance lists some small-price coins per 1000 units (1000PEPEUSDT).
const per1000 = (sym, coin) =>
  /^1000/.test(sym) ? `Prices are per 1,000 ${coin} (Binance's ${sym} contract).` : null;

// bars_ago on 1h candles -> "23h ago"
const barsAgo = (n, interval) => {
  const m = /^(\d+)([mhd])$/.exec(interval || "");
  return m ? `about ${n * Number(m[1])}${m[2]} ago` : `${n} candles ago`;
};

const text = (lines) => ({ content: [{ type: "text", text: lines.filter((l) => l != null).join("\n") }] });

function fail(err, coin) {
  let msg = err.message;
  if (err.status === 404 && coin) {
    msg = `${coin} is not covered right now. Call list_supported_coins to see which coins are.`;
  } else if (err.status === 401) {
    msg = `${err.message}. Faster timeframes are free with a Tradeeon account: ${SITE}`;
  }
  return { isError: true, content: [{ type: "text", text: msg }] };
}

const symbolArg = z
  .string()
  .min(1)
  .max(24)
  .describe('Coin ticker, e.g. "BTC", "ETH", "SOL" (a "USDT" suffix is fine too)');

// ---------- server ----------

const server = new McpServer({ name: "tradeeon", version: VERSION });

server.registerTool(
  "get_liquidation_zones",
  {
    title: "Liquidation zones",
    description:
      "Where leveraged traders would be liquidated for a crypto coin: the nearest long liquidation zone below " +
      "price and short liquidation zone above it (size in USD and distance from price), which side holds more " +
      "liquidation value nearby, and liquidity that was recently swept. Built from Binance, Bybit and OKX " +
      "futures data on 1h candles over the last 7 days. Use it for questions like \"where are BTC's liquidation " +
      'levels?" or "is there more long or short liquidity below ETH?".',
    inputSchema: { symbol: symbolArg },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ symbol }) => {
    const coin = coinOf(symbol);
    try {
      const sym = await futuresSymbol(coin);
      const d = await get(`/liq-map/summary?symbol=${sym}`);
      const below = d.nearest?.below;
      const above = d.nearest?.above;
      const pull = d.pull || {};
      const zone = (z, side) =>
        z && typeof z.usd === "number"
          ? `${usd(z.usd)} of ${side} about ${Math.abs(z.distance_pct ?? 0).toFixed(1)}% ${z.distance_pct < 0 ? "below" : "above"} price` +
            (typeof z.price === "number" ? ` (around ${price(z.price)})` : "")
          : "none found nearby";
      const sweeps = [...(d.sweeps?.below || []).map((s) => ({ ...s, side: "below" })), ...(d.sweeps?.above || []).map((s) => ({ ...s, side: "above" }))]
        .sort((a, b) => (a.bars_ago ?? 0) - (b.bars_ago ?? 0))
        .slice(0, 4);
      const page = link(`/liquidation-heatmap/${coin.toLowerCase()}`, "liquidation_zones");
      return text([
        `${coin} liquidation map: ${(d.venues || []).join(", ")} futures, ${d.interval} candles over ${d.range}. Price ${price(d.price)}, updated ${ago(d.updated_ms)}.`,
        per1000(sym, coin),
        "",
        `Nearest long liquidation zone (below price): ${zone(below, "longs")}.`,
        `Nearest short liquidation zone (above price): ${zone(above, "shorts")}.`,
        typeof pull.down_share === "number"
          ? `Within ${d.near_pct ?? 5}% of price: ${usd(pull.down_usd)} of liquidations below vs ${usd(pull.up_usd)} above, so ${share(pull.down_share)} of the nearby value sits below price.`
          : null,
        sweeps.length ? "" : null,
        sweeps.length ? "Liquidity recently swept (already taken out):" : null,
        ...sweeps.map(
          (s) =>
            `- ${usd(s.usd)} of ${s.side === "below" ? "long" : "short"} liquidations taken out between ${price(s.low)} and ${price(s.high)}, ${barsAgo(s.bars_ago, d.interval)}`,
        ),
        "",
        d.prices_locked ? `Exact zone prices and the full heatmap (free account): ${page}` : `Full heatmap: ${page}`,
        "Source: Tradeeon liquidation heatmap. Estimates from open interest and leverage, not financial advice.",
      ]);
    } catch (err) {
      return fail(err, coin);
    }
  },
);

server.registerTool(
  "get_global_volume",
  {
    title: "Global volume and order flow",
    description:
      "Live trading volume for a coin across Binance, Bybit, OKX, Coinbase, Kraken and Gate (24h and 1h, by " +
      "exchange), plus Binance spot and perpetual buy vs sell pressure (who is in control) and whether the " +
      "current move is backed by broad volume. Use it for \"is BTC buying real?\" or \"where is ETH volume coming from?\".",
    inputSchema: { symbol: symbolArg },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ symbol }) => {
    const coin = coinOf(symbol);
    try {
      const d = await get(`/volume/global/${coin}`);
      const w = d.windows || {};
      const venues24 = Object.entries(w["24h"]?.by_venue || {}).sort((a, b) => b[1] - a[1]);
      const total24 = w["24h"]?.cex_total_quote_usd;
      const lane = (name, l) => {
        if (!l?.available) return null;
        const h = l.windows?.["1h"] || {};
        const m15 = l.windows?.["15m"] || {};
        return `- ${name}: last 1h ${usd(h.buy_usd)} bought vs ${usd(h.sell_usd)} sold (${share(h.buy_share)} buys), last 15m ${share(m15.buy_share)} buys. Control: ${l.control || "n/a"}. ${l.read || ""}`.trim();
      };
      const of = d.order_flow || {};
      const sig = d.signals || {};
      return text([
        `${coin} global volume, ${d.venues_reporting}/${d.venues_total} exchanges reporting, updated ${ago(d.as_of_ms)}.`,
        "",
        `24h volume: ${usd(total24)}` +
          (venues24.length
            ? ` (${venues24.map(([v, n]) => `${v} ${usd(n)}${total24 ? ` ${share(n / total24)}` : ""}`).join(", ")})`
            : ""),
        `1h volume: ${usd(w["1h"]?.cex_total_quote_usd)}`,
        "",
        `Buy vs sell pressure (${of.source || "binance"}):`,
        lane("Spot", of.spot),
        lane("Perpetuals", of.perp),
        "",
        `Participation: ${sig.participation || "n/a"}. ${sig.reason || ""}${sig.fake_move_risk ? " Warning: the move may not be backed by broad volume." : ""}`.trim(),
        "",
        `Live chart: ${link(`/global-volume/${coin.toLowerCase()}`, "global_volume")}`,
        "Source: Tradeeon Global Volume. Not financial advice.",
      ]);
    } catch (err) {
      return fail(err, coin);
    }
  },
);

const flowLine = (c) =>
  `${c.name}: price ${pct(c.change_pct)}, net taker flow ${usd(c.net_usd)} (${share(c.buy_share)} buys vs ${share(c.normal_buy_share)} usual), open interest ${pct(c.oi_change_pct)} (${usd(c.oi_change_usd)}). Read: ${c.read_label || c.read || "n/a"}`;

server.registerTool(
  "get_liquidity_flow",
  {
    title: "Liquidity flow board",
    description:
      "Where money is moving across about 80 liquid crypto futures markets: net taker buying or selling, " +
      "open interest change (new positions opening or closing) and a plain-English read per coin. Sort by " +
      "biggest net inflow, biggest net outflow or biggest open interest change, and optionally filter by sector. " +
      'Use it for "which coins are seeing inflows today?" or "where are new longs opening?".',
    inputSchema: {
      timeframe: z.enum(FLOW_TIMEFRAMES).default("1d").describe("Window: 4h or 1d"),
      sort: z
        .enum(["inflow", "outflow", "oi_change"])
        .default("inflow")
        .describe("inflow = most net buying, outflow = most net selling, oi_change = most positions opened"),
      sector: z
        .enum(["l1", "l2", "defi", "ai", "meme", "gaming", "rwa", "infra", "pay", "pow", "other"])
        .optional()
        .describe("Optional sector filter"),
      limit: z.number().int().min(1).max(25).default(10).describe("How many coins to return"),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ timeframe, sort, sector, limit }) => {
    try {
      const d = await get(`/money-map/board?tf=${timeframe}`);
      let coins = d.coins || [];
      if (sector) coins = coins.filter((c) => c.theme === sector);
      const key = { inflow: (c) => -(c.net_usd ?? 0), outflow: (c) => c.net_usd ?? 0, oi_change: (c) => -(c.oi_change_usd ?? 0) }[sort];
      coins = [...coins].sort((a, b) => key(a) - key(b)).slice(0, limit);
      const sectorName = sector ? d.themes?.[sector] || sector : null;
      return text([
        `Liquidity flow, ${timeframe} window, ${d.kept} coins tracked${sectorName ? `, ${sectorName} only` : ""}, sorted by ${sort.replace("_", " ")}. Updated ${ago(d.updated_ms)}.`,
        "",
        ...(coins.length ? coins.map((c, i) => `${i + 1}. ${flowLine(c)}`) : ["No coins match."]),
        "",
        `Full board: ${link("/liquidity-flow", "liquidity_flow")}`,
        `Flow: ${d.sources?.flow || "Binance futures taker buys and sells"}. Not financial advice.`,
      ]);
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "get_coin_flow",
  {
    title: "One coin's liquidity flow",
    description:
      "Liquidity flow for one coin: net taker buying or selling, buy share against its usual level, open " +
      "interest change, 24h turnover and Tradeeon's plain-English read (e.g. new longs, short covering, no new positions).",
    inputSchema: {
      symbol: symbolArg,
      timeframe: z.enum(FLOW_TIMEFRAMES).default("1d").describe("Window: 4h or 1d"),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ symbol, timeframe }) => {
    const coin = coinOf(symbol);
    try {
      const sym = await futuresSymbol(coin);
      const c = await get(`/money-map/coin/${sym}?tf=${timeframe}`);
      return text([
        `${c.name} liquidity flow, ${timeframe} window. Price ${price(c.price)} (${pct(c.change_pct)}).`,
        per1000(sym, coin),
        "",
        `Taker flow: ${usd(c.buy_usd)} bought vs ${usd(c.sell_usd)} sold, net ${usd(c.net_usd)}. Buy share ${share(c.buy_share)} vs ${share(c.normal_buy_share)} usual.`,
        `Open interest: ${usd(c.oi_usd)} total, ${pct(c.oi_change_pct)} (${usd(c.oi_change_usd)}) in the window.`,
        `24h futures turnover: ${usd(c.turnover_24h)}.`,
        `Read: ${c.read_label || c.read || "n/a"}${c.agree === false ? " (the other timeframe disagrees)" : ""}.`,
        "",
        `Full board: ${link("/liquidity-flow", "coin_flow")}`,
        "Source: Tradeeon Liquidity Flow. Not financial advice.",
      ]);
    } catch (err) {
      return fail(err, coin);
    }
  },
);

server.registerTool(
  "list_supported_coins",
  {
    title: "Supported coins",
    description: "Coins covered by the liquidation zones tool, largest open interest first.",
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async () => {
    try {
      const d = await get("/liq-map/symbols");
      const list = (d.symbols || []).map((s) => s.name || s.symbol);
      return text([
        `Liquidation zones cover ${list.length} coins: ${list.join(", ")}.`,
        "Global volume and liquidity flow also cover most large and mid-cap coins; just ask for one.",
      ]);
    } catch (err) {
      return fail(err);
    }
  },
);

await server.connect(new StdioServerTransport());
