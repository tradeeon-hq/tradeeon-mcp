# Tradeeon MCP: live crypto liquidation levels for AI assistants

[![npm](https://img.shields.io/npm/v/tradeeon-mcp)](https://www.npmjs.com/package/tradeeon-mcp)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Tradeeon MCP server on Glama](https://glama.ai/mcp/servers/tradeeon-hq/tradeeon-mcp/badges/score.svg)](https://glama.ai/mcp/servers/tradeeon-hq/tradeeon-mcp)

An [MCP](https://modelcontextprotocol.io) server that gives Claude, ChatGPT, Cursor and other AI assistants live crypto market data from [Tradeeon](https://www.tradeeon.com):

- **Liquidation zones:** where leveraged longs and shorts would be liquidated, from Binance, Bybit and OKX futures
- **Global volume:** 24h and 1h volume across six exchanges, and who is in control (buyers or sellers) on spot and perpetuals
- **Liquidity flow:** where money is moving across about 80 futures markets, with open interest change and a plain-English read per coin

Free. No account, no API key. Read-only.

## Ask things like

- "Where are BTC's nearest liquidation levels?"
- "Is there more long or short liquidity below ETH right now?"
- "Is this SOL pump backed by real volume?"
- "Which coins are seeing the biggest inflows today?"
- "Where are new positions opening in meme coins on the 4h?"

## Install

Needs [Node.js](https://nodejs.org) 18 or newer.

### Claude Desktop

Add this to `claude_desktop_config.json` (Settings → Developer → Edit Config), then restart Claude:

```json
{
  "mcpServers": {
    "tradeeon": {
      "command": "npx",
      "args": ["-y", "tradeeon-mcp"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add tradeeon -- npx -y tradeeon-mcp
```

### Cursor

Add to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "tradeeon": {
      "command": "npx",
      "args": ["-y", "tradeeon-mcp"]
    }
  }
}
```

### VS Code (Copilot)

Add to `.vscode/mcp.json`:

```json
{
  "servers": {
    "tradeeon": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "tradeeon-mcp"]
    }
  }
}
```

Any other MCP client works the same way: run `npx -y tradeeon-mcp` over stdio.

## Try it on Glama

The server is listed on [Glama](https://glama.ai/mcp/servers/tradeeon-hq/tradeeon-mcp). There you can browse its tools, check its quality score, and try it online with the [MCP Inspector](https://glama.ai/mcp/inspector) before installing anything.

## Tools

| Tool | What it returns | Inputs |
|---|---|---|
| `get_liquidation_zones` | Nearest long and short liquidation zones (size and distance from price), which side holds more liquidation value within 5%, and recently swept liquidity | `symbol` |
| `get_global_volume` | 24h and 1h volume by exchange, spot and perp buy vs sell share, who is in control, whether the move has broad volume behind it | `symbol` |
| `get_liquidity_flow` | Top coins by net inflow, net outflow or open interest change, optionally one sector | `timeframe` (4h, 1d), `sort`, `sector`, `limit` |
| `get_coin_flow` | One coin's net taker flow, buy share vs usual, open interest change and read | `symbol`, `timeframe` (4h, 1d) |
| `list_supported_coins` | Coins covered by the liquidation tool | none |

### Example output

```text
BTC liquidation map: binance, bybit, okx futures, 1h candles over 7d. Price $47,632, updated just now.

Nearest long liquidation zone (below price): $85.0M of longs about 3.7% below price.
Nearest short liquidation zone (above price): $34.8M of shorts about 8.1% above price.
Within 5% of price: $131.5M of liquidations below vs $20.6M above, so 86.5% of the nearby value sits below price.

Liquidity recently swept (already taken out):
- $169.2M of short liquidations taken out between $48,495 and $51,104, about 23h ago
```

## Data and limits

- Data comes from Tradeeon's public API (`api.tradeeon.com`), refreshed about every minute. The server caches each answer for 60 seconds.
- Liquidation zones show size and distance. Exact zone prices, faster timeframes (5m to 2h) and the full interactive heatmap are free with a Tradeeon account on the [liquidation heatmap](https://www.tradeeon.com/liquidation-heatmap).
- Liquidation levels are estimates built from open interest and typical leverage. Nothing here is financial advice.

## Privacy

The server sends only the coin and timeframe you ask about to `api.tradeeon.com`. It needs no keys, reads no files and stores nothing.

## Also from Tradeeon

- [Live liquidation heatmap](https://www.tradeeon.com/liquidation-heatmap) for 80+ coins
- [Free embeddable widgets](https://www.tradeeon.com/embed) for your website
- [Tradeeon](https://www.tradeeon.com): backtest, paper trade and automate DCA, grid and signal bots on Binance.com

## Development

```bash
npm install
npm test     # runs every tool against the live API
```

Set `TRADEEON_API_URL` to point the server at another API base.

## License

[MIT](LICENSE)
