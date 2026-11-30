# wealthAPI Datadoc

MCP server for investigating portfolio performance (TWROR) issues on the wealthAPI platform. Describe a user's issue in plain language in Claude, and the server looks up accounts, holdings, bookings, quotes and performance to find the root cause.

## Install (Claude Desktop)

1. Download the latest `.mcpb` file from [Releases](https://github.com/wealthAPI-eu/wealthapi-datadoc/releases/latest).
2. Open Claude Desktop → Settings → Extensions.
3. Drag the `.mcpb` file onto the window.
4. Fill in:
   - **API Token**: your wealthAPI API token (`wapi_key_...`) with the permissions `accounts:read`, `investments:read`, `transactions:read`. Each user you investigate needs an impersonation grant on this token.
   - **API Base URL**: `https://wealthapi.eu/api` (production) or `https://sandbox.wealthapi.eu/api` (sandbox).


## Tools

- Accounts, balances, bank connection and sync status
- Investments, quotes, historic quotes, exchange rates, fund details
- Portfolio and investment performance, absolute return, realized gains, dividends
- Bookings and transactions
- User settings

## License

MIT
