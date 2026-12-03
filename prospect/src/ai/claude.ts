import { spawn } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

// Appelle Claude Code en mode non interactif, sur l'abonnement (jeton CLAUDE_CODE_OAUTH_TOKEN).
// Le contexte est réduit au strict nécessaire : notre propre prompt système, aucun serveur MCP,
// aucun réglage ni plugin chargé, aucun outil sauf ceux demandés. Sans ça, chaque appel
// emporterait des centaines de milliers de tokens et viderait les limites de l'abonnement.

export type ClaudeOptions = {
  bin: string;
  model: string;
  timeoutMs: number;
};

export type ClaudeUsage = { inputTokens: number; outputTokens: number; webSearches: number };

export class ClaudeError extends Error {}

let workdir: Promise<{ dir: string; mcp: string }> | null = null;
function sandbox() {
  workdir ??= (async () => {
    const dir = await mkdtemp(join(tmpdir(), "alpentic-claude-"));
    const mcp = join(dir, "mcp.json");
    await writeFile(mcp, JSON.stringify({ mcpServers: {} }));
    return { dir, mcp };
  })();
  return workdir;
}

export async function askClaude<S extends z.ZodType>(
  opts: ClaudeOptions,
  req: { system: string; prompt: string; schema: S; tools?: string[]; model?: string },
): Promise<{ data: z.infer<S>; usage: ClaudeUsage }> {
  const { dir, mcp } = await sandbox();
  const tools = req.tools ?? [];
  const args = [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify(jsonSchema(req.schema)),
    "--model", req.model ?? opts.model,
    "--system-prompt", req.system,
    "--tools", tools.join(","),
    "--permission-mode", "dontAsk",
    "--strict-mcp-config", "--mcp-config", mcp,
    "--setting-sources", "",
    "--disable-slash-commands",
    "--no-session-persistence",
  ];
  if (tools.length) args.push("--allowedTools", tools.join(","));

  const stdout = await run(opts.bin, args, req.prompt, dir, opts.timeoutMs);

  let out: {
    is_error?: boolean;
    subtype?: string;
    result?: string;
    structured_output?: unknown;
    usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number; server_tool_use?: { web_search_requests?: number } };
    modelUsage?: Record<string, { webSearchRequests?: number }>;
  };
  try {
    out = JSON.parse(stdout);
  } catch {
    throw new ClaudeError(`Réponse illisible de Claude : ${stdout.slice(0, 300)}`);
  }
  if (out.is_error) throw new ClaudeError(`Claude a renvoyé une erreur (${out.subtype ?? "inconnue"}) : ${String(out.result ?? "").slice(0, 300)}`);

  const parsed = req.schema.safeParse(out.structured_output ?? safeJson(out.result));
  if (!parsed.success) throw new ClaudeError(`Réponse hors format : ${parsed.error.message.slice(0, 300)}`);

  const u = out.usage ?? {};
  return {
    data: parsed.data,
    usage: {
      inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      outputTokens: u.output_tokens ?? 0,
      // Le total par modèle compte toutes les recherches de la session ; usage ne voit que le dernier tour
      webSearches: Math.max(
        u.server_tool_use?.web_search_requests ?? 0,
        Object.values(out.modelUsage ?? {}).reduce((n, m) => n + (m.webSearchRequests ?? 0), 0),
      ),
    },
  };
}

// Claude Code valide le schéma en draft-07 et refuse l'en-tête $schema de la 2020-12
export function jsonSchema(schema: z.ZodType) {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  return rest;
}

function safeJson(s: unknown) {
  if (typeof s !== "string") return undefined;
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

function run(bin: string, args: string[], input: string, cwd: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, env: process.env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new ClaudeError(`Claude n'a pas répondu en ${Math.round(timeoutMs / 1000)} s`));
    }, timeoutMs);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new ClaudeError(`Impossible de lancer Claude Code (${bin}) : ${e.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      // En mode json, une erreur métier sort aussi sur stdout avec is_error : on la laisse remonter
      if (code !== 0 && !out.trim()) reject(new ClaudeError(`Claude Code s'est arrêté (code ${code}) : ${err.slice(0, 300)}`));
      else resolve(out);
    });
    child.stdin.end(input);
  });
}
