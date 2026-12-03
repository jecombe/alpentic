-- Prospects : un établissement local (SIRET), ou une piste venue d'ailleurs
CREATE TABLE leads (
  id            serial PRIMARY KEY,
  siret         text UNIQUE,
  name          text NOT NULL,
  legal_name    text,
  naf           text,
  commune_code  text,
  commune       text,
  address       text,
  opened_on     date,
  source        text NOT NULL DEFAULT 'sirene',
  status        text NOT NULL DEFAULT 'new'
                CHECK (status IN ('new','qualified','discarded','draft_ready','contacted','replied','won','lost','do_not_contact')),
  score         int,
  offer         text,
  angle         text,
  website       text,
  email         text,
  phone         text,
  audit         jsonb NOT NULL DEFAULT '{}'::jsonb,
  pagespeed     int,
  research_error text,
  researched_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
-- Une société = un seul prospect, même si elle a plusieurs établissements (on n'écrit qu'une fois)
ALTER TABLE leads ADD COLUMN siren text GENERATED ALWAYS AS (left(siret, 9)) STORED;
CREATE UNIQUE INDEX leads_siren_key ON leads (siren) WHERE siren IS NOT NULL;
CREATE INDEX leads_status_idx ON leads (status);
CREATE INDEX leads_score_idx ON leads (score DESC NULLS LAST);

-- Brouillons d'e-mails : rien ne part sans passer par 'approved'
CREATE TABLE drafts (
  id          serial PRIMARY KEY,
  lead_id     int NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  kind        text NOT NULL DEFAULT 'first' CHECK (kind IN ('first','followup')),
  subject     text NOT NULL,
  body        text NOT NULL,
  status      text NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','approved','sent','rejected','failed')),
  telegram_message_id bigint,
  smtp_message_id text,
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz,
  sent_at     timestamptz
);
CREATE INDEX drafts_lead_idx ON drafts (lead_id);
CREATE INDEX drafts_status_idx ON drafts (status);

-- Appels d'offres et demandes publiées (BOAMP, plateformes freelance)
CREATE TABLE opportunities (
  id          serial PRIMARY KEY,
  source      text NOT NULL,
  external_id text NOT NULL,
  title       text NOT NULL,
  buyer       text,
  url         text,
  deadline    timestamptz,
  summary     text,
  relevance   int,
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new','notified','interested','dismissed')),
  raw         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, external_id)
);

-- Journal : tout ce que l'agent fait, affiché dans le tableau de bord
CREATE TABLE events (
  id          bigserial PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  kind        text NOT NULL,
  lead_id     int REFERENCES leads(id) ON DELETE SET NULL,
  opportunity_id int REFERENCES opportunities(id) ON DELETE SET NULL,
  message     text NOT NULL,
  data        jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX events_at_idx ON events (at DESC);
CREATE INDEX events_lead_idx ON events (lead_id);

-- Exécutions des tâches planifiées
CREATE TABLE runs (
  id          serial PRIMARY KEY,
  job         text NOT NULL,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  ok          boolean,
  stats       jsonb NOT NULL DEFAULT '{}'::jsonb,
  error       text
);
CREATE INDEX runs_started_idx ON runs (started_at DESC);

-- Personnes qui ne veulent plus être contactées (RGPD)
CREATE TABLE optouts (
  email  text PRIMARY KEY,
  at     timestamptz NOT NULL DEFAULT now(),
  reason text
);

CREATE TABLE settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);
