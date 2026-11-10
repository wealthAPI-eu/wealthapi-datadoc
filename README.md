# wealthapi-datadoc

MCP server for investigating TWROR (time-weighted rate of return) performance anomalies on the wealthAPI platform. Designed to be used with Claude Desktop -- describe a user's issue in plain language and the server will systematically investigate the root cause.

## Prerequisites

- **Node.js 20+** -- download from https://nodejs.org (LTS version), or `brew install node` on macOS

Verify your installation:

```bash
node --version   # should print v20.x.x or higher
```

## Setup

### 1. Clone and build

```bash
git clone <repo-url>
cd wealthapi-datadoc
pnpm install
pnpm build
```

### 2. Get your bearer token

Login with a user that has the `ROLE_IMPERSONATE` role and get a JWT. This token authenticates the server against the wealthAPI backend. You do **not** need a username or password. Note that the token expires and will need to be refreshed periodically.

**Alternative: static API token.** Instead of a JWT, you can set `API_TOKEN` to a long-lived API token. It is sent as a bearer token like the JWT, but it does not expire and it impersonates users via an `X-On-Behalf-Of-User` header rather than the `/impersonate` endpoint. When set, `API_TOKEN` takes precedence over `BEARER_TOKEN` and the service-account login (`SUPPORT_USER_EMAIL` / `SUPPORT_USER_PASSWORD`).

### 3. Add to Claude Desktop

Open your Claude Desktop configuration file:

- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

If the file doesn't exist, create it. Add the following (replace the placeholder values):

```json
{
  "mcpServers": {
    "wealthapi-datadoc": {
      "command": "node",
      "args": ["/absolute/path/to/wealthapi-datadoc/build/index.js"],
      "env": {
        "BEARER_TOKEN": "your-token-here"
      }
    }
  }
}
```

**Important:** Use the full absolute path to `build/index.js`. For example:
- macOS: `/Users/yourname/wealthapi-datadoc/build/index.js`
- Windows: `C:\\Users\\yourname\\wealthapi-datadoc\\build\\index.js`

**Tip:** If Claude Desktop can't find `node`, use the absolute path to the Node.js binary instead. Run `which node` (macOS/Linux) or `where node` (Windows) to find it, then replace `"command": "node"` with the full path, e.g. `"command": "/opt/homebrew/bin/node"`.

### 4. Restart Claude Desktop

Quit and reopen Claude Desktop. You should see a hammer icon in the chat input area -- click it to confirm the datadoc tools are listed.

## Packaging as a Claude Desktop extension (.mcpb)

Instead of editing `claude_desktop_config.json` by hand (steps 3-4 above), you can bundle the server into a single `.mcpb` file and install it with a couple of clicks. This is the easiest way to hand the server to teammates who don't want to touch JSON or run a build themselves -- the bundle embeds the compiled server and its dependencies, so the recipient only needs Claude Desktop.

The repo ships a `manifest.json` that describes the server and the configuration it needs (bearer token and API base URL).

### Build the bundle

```bash
pnpm build                       # compile TypeScript into build/
npx @anthropic-ai/mcpb pack      # bundle manifest.json + build/ + node_modules into a .mcpb
```

This writes `wealthapi-datadoc.mcpb` in the project root. The file is git-ignored (it embeds `node_modules` and is large) -- distribute it directly via Slack or a shared drive rather than committing it.

### Install in Claude Desktop

1. Open Claude Desktop and go to **Settings -> Extensions**.
2. Drag the `.mcpb` file onto the window, or click **Install extension** and pick the file.
3. Claude Desktop reads `manifest.json` and prompts for the configuration it declares:
   - **Bearer Token** -- your wealthAPI JWT (see step 2 above)
   - **API Base URL** -- e.g. `https://sandbox.wealthapi.eu/api`
4. Enable the extension. The datadoc tools appear under the hammer icon -- no manual config file or restart needed.

To ship an update, re-run `pnpm build && npx @anthropic-ai/mcpb pack` and install the new `.mcpb` the same way.

## Usage

Start a conversation with something like:

> User 12345 says their portfolio performance shows +500% since January. That can't be right. Can you investigate?

Claude will automatically follow the investigation playbook:

1. Impersonate the user
2. Pull their accounts, investments, and performance data
3. Check the four most common causes (missing splits, bad quotes, bond misclassification, manual input errors)
4. Explain the root cause with concrete numbers and dates

## Available tools

| Tool | Description |
|---|---|
| `impersonate_user` | Start an investigation by switching to a user's context |
| `list_accounts` | All accounts, plus bank connection, sync dates and history start |
| `get_account_balances` | Cash account balance history over a date range |
| `get_historic_valuations` | Portfolio valuation history at daily/weekly/monthly intervals |
| `get_investments` | All holdings with market value, gain/loss, and type |
| `get_gainers_and_losers` | Top/bottom performers at a glance |
| `get_portfolio_performance` | TWROR timeseries -- the core anomaly detection tool |
| `get_investment_performance` | Detailed TWROR/ROI/IRR for a single investment |
| `get_absolute_return` | Absolute EUR return including dividends |
| `get_realized_gains` | Realized gains per year (trading, dividends, interest) |
| `list_bookings` | Buy/sell/split/dividend bookings with data quality flags |
| `list_transactions` | Cash transactions (deposits, withdrawals, tax refunds) |
| `get_historic_quotes` | Price history for detecting gaps and jumps |
| `get_quotes_multi_provider` | Cross-check quotes across data providers |
| `get_exchange_rates` | Currency exchange rates for non-EUR investments |
| `get_dividends` | Dividend payment history |
| `get_fund_details` | Fund/ETF metadata by ISIN: currency, fund type, category |

## Updating

When a new version is available:

```bash
cd wealthapi-datadoc
git pull
pnpm install
pnpm build
```

Then restart Claude Desktop.

## Troubleshooting

**Tools don't appear in Claude Desktop**
- Check that the path in your config is correct and absolute
- Make sure you ran `pnpm build` successfully
- Restart Claude Desktop (fully quit, not just close the window)

**"Cannot find module" error**
- Run `pnpm build` again -- the `build/` directory may be missing

**Authentication errors**
- Verify your `BEARER_TOKEN` is set correctly in the Claude Desktop config
- Check with your team lead that the token hasn't been revoked

**Node.js not found**
- Use the full path to `node` in your config (see the tip in step 3)
