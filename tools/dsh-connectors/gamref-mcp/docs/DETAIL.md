# GamRef game UI reference MCP

Connects the official hosted **GamRef** game-UI reference MCP to DeepSeek Harness so an agent can search shipped-game UI screens and engineering specs instead of guessing layouts.

- Endpoint: `https://gamref.com/api/mcp`
- Transport: Streamable HTTP, OAuth (dynamic client registration), scope `mcp`, credential key `mcp-client/gamref`
- Server name: `gamref`; tools are on demand (`mcp__gamref__*`)
- No API key is used.

## Access requirement

GamRef's own MCP page says the remote MCP is available on its **Pro** plan, and that the user finishes OAuth in a browser. This bundle registers the server and starts DSH's explicit authorization attempt; the account owner must complete the browser sign-in/approval. If there is no paid plan or approval, the server remains disconnected in `waiting-authorization` and no GamRef tools appear. This state was not bypassed.

The helper writes only status and the authorization URL/phase to `C:\Users\33881\.dsh\mcp-servers\gamref-auth-state.json`; it never writes access tokens. After authorization DSH's credential provider stores the grant.

## Tools

Once authorized, GamRef exposes its reference search/pattern/spec tools such as `get_pattern_summary` (see the live `mcp__gamref__load_tools` catalog after OAuth). The connector adds no claim about GamRef content until a successful OAuth connection.
