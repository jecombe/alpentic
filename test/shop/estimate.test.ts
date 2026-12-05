import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BRICKS, PRICING, TOOLS, estimate } from "../../shop/domain/estimate.ts";
import { validateMilestones } from "../../shop/domain/milestone.ts";

const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c;
const conciergerie = ["arrival-message", "order-form", "online-payment", "guest-questions", "cleaning-dispatch", "review-request"];

describe("chiffrage des automatisations", () => {
  it("la bibliothèque est cohérente : identifiants uniques, outils connus, heures min ≤ max", () => {
    assert.equal(new Set(BRICKS.map((b) => b.id)).size, BRICKS.length);
    for (const b of BRICKS) {
      assert.ok(b.hours[0] > 0 && b.hours[0] <= b.hours[1], b.id);
      for (const t of b.tools) assert.ok(TOOLS[t], `${b.id} : outil ${t}`);
      if (b.kind === "workflow") assert.ok(b.trigger && b.steps?.length, `${b.id} : déclencheur et étapes`);
    }
  });

  it("conciergerie : fourchette, prix dans la fourchette, outils, maintenance et échéancier valide", () => {
    const e = estimate(conciergerie);
    // 3 workflows principaux (≥ 3 h) ; ménage et avis sont des compléments
    assert.deepEqual(e.workflows.filter((w) => !w.complement).map((w) => w.id), ["arrival-message", "order-form", "guest-questions"]);
    assert.equal(e.floorCents, 3 * 49000);
    // 2 h cadrage + 2 h tests + 0,5 h × 5 workflows + briques
    assert.deepEqual(e.hours, { min: 6.5 + 3 + 3 + 1.5 + 5 + 2 + 1.5, max: 6.5 + 4 + 4 + 2 + 6 + 3 + 2.5 });
    // 22,5 h à 28 h × 90 € = 2 025 € à 2 520 €, arrondis au 50 €
    assert.deepEqual(e.range, { low: 200000, high: 255000 });
    assert.match(e.milestones.at(-2)!.label, /demande d'avis Google/, "les noms propres gardent leur majuscule");
    assert.ok(e.priceCents >= e.range.low && e.priceCents <= e.range.high);
    assert.equal(e.maintenanceCents, 7900, "réponses par IA : maintenance suivie");
    assert.deepEqual(e.monthlyTools, { min: 14, max: 40 });
    assert.equal(e.tools.filter((t) => t.id === "make").length, 1, "un outil n'est compté qu'une fois");
    assert.deepEqual(validateMilestones(e.milestones, e.depositPct).length, 4, "3 lots + recette, et 100 % au total");
  });

  it("un petit workflow seul ne descend pas sous 490 €, et se paie moitié-moitié", () => {
    const e = estimate(["review-request"]);
    assert.ok(e.range.low >= PRICING.minPerWorkflowCents);
    // Même un workflow minuscule et l'offre de lancement : le plancher (−30 %) tient, sans arrondi qui le casse
    assert.equal(estimate(["lead-intake"], { launch: true }).range.low >= 34300, true);
    assert.equal(e.depositPct, 50);
    assert.equal(e.milestones.length, 1);
    assert.equal(e.maintenanceCents, 4900);
  });

  it("le même besoin donne toujours le même prix, dans n'importe quel ordre", () => {
    assert.deepEqual(estimate(conciergerie).range, estimate([...conciergerie].reverse()).range);
  });

  it("offre de lancement : −30 % sur la fourchette", () => {
    const normal = estimate(["quote-from-request", "quote-followup"]);
    const launch = estimate(["quote-from-request", "quote-followup"], { launch: true });
    assert.ok(launch.range.high <= normal.range.high * 0.7 + 5000);
    assert.ok(launch.launch);
  });

  it("refuse une brique inconnue ou un chiffrage sans workflow", () => {
    assert.throws(() => estimate(["inconnue"]), code("unknown_brick"));
    assert.throws(() => estimate(["online-payment"]), code("no_workflow"));
  });

  it("tous les échéanciers possibles font 100 %", () => {
    const wf = BRICKS.filter((b) => b.kind === "workflow").map((b) => b.id);
    for (let n = 1; n <= wf.length; n++) {
      const e = estimate(wf.slice(0, n));
      assert.doesNotThrow(() => validateMilestones(e.milestones, e.depositPct), `${n} workflows`);
    }
  });
});
