// The bundled BB provider ships its host entry as JavaScript.
declare module "*/bb-app/server/dist/builtin-plugins/provider-codex/dist/host.js" {
  const provider: {
    handlers: {
      "codex.ai.complete": (
        input: { prompt: string; model: string; timeoutMs: number },
        context: { signal: AbortSignal },
      ) => Promise<{ ok: true; text: string } | { ok: false; code: string }>;
    };
  };
  export default provider;
}
