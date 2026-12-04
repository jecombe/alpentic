import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_AGENDA, freeSlots, parisToUtc, validateAgenda } from "../../shop/domain/booking.ts";
import { formatEur, parseEur, split, withVat } from "../../shop/domain/money.ts";
import {
  amountDue,
  canTransition,
  normalizeDomain,
  orderNumber,
  previewHostFor,
  slugify,
  validateOrderRequest,
  workCanStartOn,
  type Order,
} from "../../shop/domain/order.ts";
import { normalizeProfile, assertEmail, assertPassword } from "../../shop/domain/user.ts";
import { validateSettings } from "../../shop/domain/settings.ts";
import { validateOffer } from "../../shop/domain/offer.ts";
import { launchState, priceNow } from "../../shop/domain/launch.ts";

const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c;

describe("argent", () => {
  it("ajoute la TVA et arrondit au centime", () => {
    assert.equal(withVat(99000, 20), 118800);
    assert.equal(withVat(99000, 0), 99000);
    assert.equal(withVat(333, 5.5), 351);
  });

  it("acompte + solde = total exact, quel que soit l'arrondi", () => {
    for (const [ht, vat, pct] of [[99000, 20, 30], [49000, 0, 20], [12345, 5.5, 33], [101, 20, 1], [99999, 20, 100]] as const) {
      const s = split(ht, vat, pct);
      assert.equal(s.deposit + s.balance, s.total);
      assert.ok(s.deposit > 0);
    }
    assert.deepEqual(split(99000, 0, 30), { total: 99000, deposit: 29700, balance: 69300 });
  });

  it("refuse un prix nul ou un acompte hors bornes", () => {
    assert.throws(() => split(0, 0, 30));
    assert.throws(() => split(1000, 0, 0));
    assert.throws(() => split(1000, 0, 101));
    assert.throws(() => split(10.5, 0, 30));
  });

  it("lit et affiche les euros", () => {
    assert.equal(parseEur("990"), 99000);
    assert.equal(parseEur("990,50"), 99050);
    assert.equal(parseEur("1 200 €"), 120000);
    assert.equal(parseEur("abc"), null);
    assert.equal(parseEur("-5"), null);
    assert.match(formatEur(99000), /990\s?€/);
    assert.equal(formatEur(99050, "en"), "€990.50");
  });
});

describe("cycle de vie d'une commande", () => {
  it("n'autorise que les transitions prévues", () => {
    assert.ok(canTransition("quote_requested", "pending_deposit"));
    assert.ok(canTransition("pending_deposit", "in_progress"));
    assert.ok(canTransition("in_progress", "delivered"));
    assert.ok(canTransition("delivered", "completed"));
    assert.ok(canTransition("delivered", "in_progress"));
    assert.ok(!canTransition("pending_deposit", "delivered"));
    assert.ok(!canTransition("in_progress", "completed"));
    assert.ok(!canTransition("completed", "cancelled"));
    assert.ok(!canTransition("cancelled", "pending_deposit"));
  });

  const base = { priceCents: 99000, vatRate: 0, depositPct: 30 } as Order;
  it("demande l'acompte, puis le solde après livraison, et rien entre les deux", () => {
    assert.deepEqual(amountDue({ ...base, status: "pending_deposit" }), { kind: "deposit", cents: 29700 });
    assert.equal(amountDue({ ...base, status: "in_progress" }), null);
    assert.deepEqual(amountDue({ ...base, status: "delivered" }), { kind: "balance", cents: 69300 });
    assert.equal(amountDue({ ...base, status: "completed" }), null);
    assert.equal(amountDue({ ...base, status: "quote_requested", priceCents: null }), null);
  });

  it("un acompte de 100 % ne laisse aucun solde à payer", () => {
    assert.equal(amountDue({ ...base, depositPct: 100, status: "delivered" }), null);
  });

  it("numérote et nomme l'aperçu", () => {
    assert.equal(orderNumber(2026, 42), "AL-2026-0042");
    assert.equal(slugify("Chalet Les Cîmes & Spa !"), "chalet-les-cimes-spa");
    assert.equal(previewHostFor("Chalet Les Cîmes", 42, "apercu.alpentic.com"), "chalet-les-cimes-0042.apercu.alpentic.com");
    assert.equal(previewHostFor("!!!", 7, "apercu.alpentic.com"), "site-0007.apercu.alpentic.com");
  });

  it("nettoie les noms de domaine", () => {
    assert.equal(normalizeDomain("https://www.Chalet-Cimes.fr/contact"), "chalet-cimes.fr");
    assert.equal(normalizeDomain(""), null);
    assert.throws(() => normalizeDomain("pas un domaine"), code("invalid_domain"));
    assert.throws(() => normalizeDomain("-bad.fr"), code("invalid_domain"));
  });

  it("valide une demande de commande", () => {
    const ok = { projectName: " Chalet ", brief: "", domainMode: "own" as const, domain: "chalet.fr", acceptTerms: true, waiveWithdrawal: false };
    assert.equal(validateOrderRequest(ok).projectName, "Chalet");
    assert.throws(() => validateOrderRequest({ ...ok, acceptTerms: false }), code("terms_required"));
    assert.throws(() => validateOrderRequest({ ...ok, projectName: "a" }), code("project_name_required"));
    assert.throws(() => validateOrderRequest({ ...ok, domain: "" }), code("invalid_domain"));
    assert.equal(validateOrderRequest({ ...ok, domainMode: "later", domain: "ignoré" }).domain, null);
  });

  it("un particulier sans renonciation attend 14 jours avant le début des travaux", () => {
    const createdAt = new Date("2026-12-01T00:00:00Z");
    assert.equal(workCanStartOn({ createdAt, withdrawalWaiverAt: null }, "pro").getTime(), createdAt.getTime());
    assert.equal(workCanStartOn({ createdAt, withdrawalWaiverAt: createdAt }, "particulier").getTime(), createdAt.getTime());
    assert.equal(workCanStartOn({ createdAt, withdrawalWaiverAt: null }, "particulier").toISOString(), "2026-12-15T00:00:00.000Z");
  });
});

describe("utilisateurs, réglages, offres", () => {
  it("valide e-mail et mot de passe", () => {
    assert.equal(assertEmail("  Jo@Exemple.FR "), "jo@exemple.fr");
    assert.throws(() => assertEmail("jo@"), code("invalid_email"));
    assert.throws(() => assertPassword("court"), code("weak_password"));
  });

  it("un pro doit donner sa raison sociale ; un particulier n'a ni SIRET ni TVA", () => {
    assert.throws(() => normalizeProfile({ name: "Jo", kind: "pro", locale: "fr" }), code("company_required"));
    assert.throws(() => normalizeProfile({ name: "Jo", kind: "pro", company: "X", siret: "123", locale: "fr" }), code("invalid_siret"));
    const pro = normalizeProfile({ name: "Jo", kind: "pro", company: "Chalet SAS", siret: "123 456 789 00012", vatNumber: "fr 12 345", locale: "fr" });
    assert.equal(pro.siret, "12345678900012");
    assert.equal(pro.vatNumber, "FR12345");
    const part = normalizeProfile({ name: "Jo", kind: "particulier", company: "X", siret: "12345678900012", locale: "en" });
    assert.equal(part.company, null);
    assert.equal(part.siret, null);
  });

  it("borne les réglages", () => {
    assert.throws(() => validateSettings({ depositPct: 0, vatRate: 0, previewDomain: "a.b", ordersOpen: true, launchEndsOn: null, launchSlots: null, agenda: DEFAULT_AGENDA }), code("invalid_deposit"));
    assert.throws(() => validateSettings({ depositPct: 30, vatRate: -1, previewDomain: "a.b", ordersOpen: true, launchEndsOn: null, launchSlots: null, agenda: DEFAULT_AGENDA }), code("invalid_vat"));
    assert.throws(() => validateSettings({ depositPct: 30, vatRate: 20, previewDomain: "nope", ordersOpen: true, launchEndsOn: null, launchSlots: null, agenda: DEFAULT_AGENDA }), code("invalid_preview_domain"));
    assert.equal(validateSettings({ depositPct: 20, vatRate: 20, previewDomain: " Apercu.Alpentic.com ", ordersOpen: false, launchEndsOn: null, launchSlots: null, agenda: DEFAULT_AGENDA }).previewDomain, "apercu.alpentic.com");
  });

  it("valide une offre", () => {
    const o = { slug: "site-vitrine", category: "web" as const, nameFr: "Site", nameEn: "", pitchFr: "", pitchEn: "", includesFr: [" a ", ""], includesEn: [], optionsFr: [], optionsEn: [], optionsPriceCents: [], launchPriceCents: null, launchPerkFr: "", launchPerkEn: "", priceCents: 99000, quoteOnly: false, depositPct: null, hostingYearlyCents: 10000, active: true, position: 1 };
    const v = validateOffer(o);
    assert.equal(v.nameEn, "Site");
    assert.deepEqual(v.includesFr, ["a"]);
    assert.throws(() => validateOffer({ ...o, slug: "Pas Bon" }), code("invalid_slug"));
    // Options : paires FR / EN, la traduction manquante reprend le français
    const withOptions = validateOffer({ ...o, optionsFr: ["Automatisation IA", "", " Boutique "], optionsEn: ["AI automation"] });
    assert.deepEqual(withOptions.optionsFr, ["Automatisation IA", "Boutique"]);
    assert.deepEqual(withOptions.optionsEn, ["AI automation", "Boutique"]);
    // Les prix restent alignés sur les libellés, même quand une ligne vide est retirée ; sans prix = 0
    assert.deepEqual(validateOffer({ ...o, optionsFr: ["CRM", "", "Boutique"], optionsEn: [], optionsPriceCents: [19000, 5000] }).optionsPriceCents, [19000, 0]);
    assert.throws(() => validateOffer({ ...o, optionsFr: ["CRM"], optionsPriceCents: [-1] }), code("invalid_price"));
    assert.throws(() => validateOffer({ ...o, priceCents: 0 }), code("invalid_price"));
    assert.throws(() => validateOffer({ ...o, depositPct: 150 }), code("invalid_deposit"));
    // Hébergement : aucun, ou au moins 100 € par an
    assert.throws(() => validateOffer({ ...o, hostingYearlyCents: 2900 }), code("invalid_price"));
    assert.equal(validateOffer({ ...o, hostingYearlyCents: 0 }).hostingYearlyCents, 0);
    assert.equal(validateOffer({ ...o, hostingYearlyCents: 15000 }).hostingYearlyCents, 15000);
  });
});

describe("offre de lancement", () => {
  const s = { launchEndsOn: "2027-03-31", launchSlots: 10, agenda: DEFAULT_AGENDA };
  const winter = new Date("2027-03-31T22:30:00Z"); // 23 h 30 à Paris, dernier jour
  it("court jusqu'à la fin du dernier jour, heure de Paris, et tant qu'il reste des places", () => {
    assert.deepEqual(launchState(s, new Date("2026-12-04T10:00:00Z"), 3), { active: true, remaining: 7, endsOn: "2027-03-31" });
    assert.equal(launchState(s, winter, 0).active, true);
    assert.equal(launchState(s, new Date("2027-03-31T23:00:01Z"), 0).active, false, "terminée à minuit");
    assert.deepEqual(launchState(s, new Date("2026-12-04T10:00:00Z"), 10), { active: false, remaining: 0, endsOn: "2027-03-31" });
    assert.equal(launchState({ launchEndsOn: null, launchSlots: null }, winter, 0).active, false, "pas configurée : pas d'offre");
    assert.equal(launchState({ launchEndsOn: null, launchSlots: 2 }, winter, 1).active, true, "limite en places seulement");
  });
  it("applique le prix de lancement seulement s'il est plus bas et que l'offre est active", () => {
    const on = { active: true, remaining: 5, endsOn: null };
    const off = { active: false, remaining: 0, endsOn: null };
    assert.deepEqual(priceNow({ priceCents: 49000, launchPriceCents: 35000 }, on), { cents: 35000, launch: true });
    assert.deepEqual(priceNow({ priceCents: 49000, launchPriceCents: 35000 }, off), { cents: 49000, launch: false });
    assert.deepEqual(priceNow({ priceCents: 49000, launchPriceCents: null }, on), { cents: 49000, launch: false });
  });
  it("refuse un prix de lancement supérieur au prix normal et des réglages invalides", () => {
    const base = { slug: "x", category: "web" as const, nameFr: "X", nameEn: "", pitchFr: "", pitchEn: "", includesFr: [], includesEn: [], optionsFr: [], optionsEn: [], optionsPriceCents: [], launchPriceCents: 50000, launchPerkFr: "", launchPerkEn: "", priceCents: 49000, quoteOnly: false, depositPct: null, hostingYearlyCents: 0, active: true, position: 1 };
    assert.throws(() => validateOffer(base), code("invalid_launch"));
    const settings = { depositPct: 30, vatRate: 0, previewDomain: "a.b", ordersOpen: true, launchEndsOn: "31/03/2027", launchSlots: 10, agenda: DEFAULT_AGENDA };
    assert.throws(() => validateSettings(settings), code("invalid_launch"));
    assert.throws(() => validateSettings({ ...settings, launchEndsOn: "2027-03-31", launchSlots: -1, agenda: DEFAULT_AGENDA }), code("invalid_launch"));
    assert.equal(validateSettings({ ...settings, launchEndsOn: " " }).launchEndsOn, null);
  });
});

describe("agenda", () => {
  const vendredi = new Date("2026-12-04T10:00:00Z");
  it("convertit l'heure de Paris, été comme hiver, y compris les jours de changement d'heure", () => {
    assert.equal(parisToUtc("2026-12-08", "14:30").toISOString(), "2026-12-08T13:30:00.000Z");
    assert.equal(parisToUtc("2027-07-08", "14:30").toISOString(), "2027-07-08T12:30:00.000Z");
    assert.equal(parisToUtc("2027-03-28", "09:00").toISOString(), "2027-03-28T07:00:00.000Z");
    assert.equal(parisToUtc("2026-10-25", "09:00").toISOString(), "2026-10-25T08:00:00.000Z");
  });
  it("propose les créneaux des plages, après le délai minimum, hors jours fermés et créneaux pris", () => {
    const agenda = { ...DEFAULT_AGENDA, closedDays: ["2026-12-08"] };
    const taken = [parisToUtc("2026-12-07", "09:00")];
    const slots = freeSlots(agenda, vendredi, taken);
    // Délai de 24 h : rien avant samedi 10 h ; samedi et dimanche fermés ; lundi 9 h pris
    assert.equal(slots[0]!.day, "2026-12-07");
    assert.equal(slots[0]!.time, "09:30");
    assert.ok(!slots.some((s) => s.day === "2026-12-08"), "jour fermé");
    assert.ok(!slots.some((s) => s.day === "2026-12-12" || s.day === "2026-12-13"), "week-end");
    assert.ok(slots.every((s) => s.time < "18:00"));
    // Vendredi : le matin seulement
    assert.ok(slots.filter((s) => s.day === "2026-12-11").every((s) => s.time < "12:00"));
  });
  it("valide les disponibilités saisies dans l'admin", () => {
    assert.throws(() => validateAgenda({ ...DEFAULT_AGENDA, weekly: { "1": ["9h-12h"] } }), code("invalid_agenda"));
    assert.throws(() => validateAgenda({ ...DEFAULT_AGENDA, weekly: { "1": ["14:00-12:00"] } }), code("invalid_agenda"));
    assert.throws(() => validateAgenda({ ...DEFAULT_AGENDA, slotMinutes: 7 }), code("invalid_agenda"));
    assert.throws(() => validateAgenda({ ...DEFAULT_AGENDA, closedDays: ["25/12"] }), code("invalid_agenda"));
    const ok = validateAgenda({ ...DEFAULT_AGENDA, weekly: { "1": [" 09:00 - 12:00 ", ""], "6": [] }, closedDays: ["2026-12-25", "", "2026-12-25"] });
    assert.deepEqual(ok.weekly, { "1": ["09:00-12:00"] });
    assert.deepEqual(ok.closedDays, ["2026-12-25"]);
  });
});
