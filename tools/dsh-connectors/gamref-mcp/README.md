# GamRef hosted MCP bundle

Registers the official hosted GamRef MCP endpoint `https://gamref.com/api/mcp` with DSH's MCP manager using OAuth (dynamic registration, scope `mcp`, credential key `mcp-client/gamref`).

GamRef describes remote MCP as a Pro-plan feature. No API key is needed after sign-in, and connection requires browser OAuth approval by the account owner. The bundle's one-shot helper starts DSH's explicit authorization attempt and writes its current status / authorization URL to `C:\Users\33881\.dsh\mcp-servers\gamref-auth-state.json`. It never stores access tokens itself.
