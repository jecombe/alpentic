import type { z } from "zod";
import type { Config } from "./config.ts";
import type { Repo } from "./db/repo.ts";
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
  // Message privé à une personne (un commercial), hors du groupe
  direct(telegramId: number, html: string): Promise<void>;
};

export type App = {
  repo: Repo;
  config: Config;
  ai: Ai;
  mailer: Mailer;
  notify: Notifier;
};

// Lignes de la base, typées par le schéma Drizzle
export type { DraftRow, LeadRow, SellerRow } from "./db/schema.ts";
