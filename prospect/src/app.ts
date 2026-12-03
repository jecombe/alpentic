import type { z } from "zod";
import type { Config } from "./config.ts";
import type { Sql } from "./db/index.ts";
import type { ClaudeUsage } from "./ai/claude.ts";

// Les dépendances de toutes les tâches, regroupées pour pouvoir les remplacer dans les tests.

export type Ai = <S extends z.ZodType>(req: {
  system: string;
  prompt: string;
  schema: S;
  tools?: string[];
  model?: string;
}) => Promise<{ data: z.infer<S>; usage: ClaudeUsage }>;

export type Mailer = {
  ready: boolean;
  send(msg: { to: string; subject: string; text: string }): Promise<{ messageId: string }>;
};

// Ce que les tâches peuvent pousser vers Telegram
export type Notifier = {
  text(html: string): Promise<void>;
  draftCard(draftId: number): Promise<void>;
  opportunity(opportunityId: number): Promise<void>;
};

export type App = {
  sql: Sql;
  config: Config;
  ai: Ai;
  mailer: Mailer;
  notify: Notifier;
};

export type LeadRow = {
  id: number;
  siret: string | null;
  name: string;
  legal_name: string | null;
  naf: string | null;
  commune_code: string | null;
  commune: string | null;
  address: string | null;
  opened_on: Date | null;
  source: string;
  status: string;
  score: number | null;
  offer: string | null;
  angle: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  audit: { observations?: string[]; found?: boolean; discard_reason?: string | null };
  triage: number | null;
  triage_reason: string | null;
  triaged_at: Date | null;
  pagespeed: number | null;
  research_error: string | null;
  researched_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

export type DraftRow = {
  id: number;
  lead_id: number;
  kind: "first" | "followup";
  subject: string;
  body: string;
  status: "pending" | "approved" | "sent" | "rejected" | "failed";
  telegram_message_id: number | null;
  smtp_message_id: string | null;
  error: string | null;
  created_at: Date;
  decided_at: Date | null;
  sent_at: Date | null;
};
