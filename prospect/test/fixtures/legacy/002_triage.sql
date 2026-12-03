-- Tri rapide avant l'analyse complète : une note sur le seul nom et l'activité
ALTER TABLE leads ADD COLUMN triage int;
ALTER TABLE leads ADD COLUMN triage_reason text;
ALTER TABLE leads ADD COLUMN triaged_at timestamptz;
CREATE INDEX leads_new_triage_idx ON leads (triage DESC NULLS LAST) WHERE status = 'new';
