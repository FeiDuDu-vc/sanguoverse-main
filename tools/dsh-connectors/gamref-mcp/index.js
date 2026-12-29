// OAuth status/URL writer for the GamRef managed MCP entry. It never prints or stores access tokens.
import fs from 'node:fs';

export const inject = ['mcpManager'];

const OUT = 'C:/Users/33881/.dsh/mcp-servers/gamref-auth-state.json';

function save(value) {
  try { fs.mkdirSync('C:/Users/33881/.dsh/mcp-servers', { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...value }, null, 2)); } catch {}
}

export function apply(ctx) {
  let busy = false;
  let started = false;
  const began = Date.now();
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const g = ctx.mcpManager.list().find(s => s.name === 'gamref');
      if (!g) return;
      const out = { status: g.status };
      if (g.authorization) out.authorization = { id: g.authorization.id, phase: g.authorization.phase, authorizationUrl: g.authorization.authorizationUrl, lastError: g.authorization.lastError };
      if (g.status.state === 'waiting-authorization' && g.status.reason === 'missing' && !started) {
        started = true;
        try { out.attempt = await ctx.mcpManager.startAuthorization('gamref'); } catch (e) { out.error = String(e && e.stack || e); }
      }
      if (g.status.state === 'connected' || (g.authorization && ['authorized', 'failed', 'cancelled'].includes(g.authorization.phase))) {
        clearInterval(timer);
      }
      if (Date.now() - began > 1800000) clearInterval(timer);
      save(out);
    } catch (e) { save({ error: String(e && e.stack || e) }); }
    finally { busy = false; }
  }, 1500);
  if (ctx.effect) ctx.effect(() => () => clearInterval(timer));
}
