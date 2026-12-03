import Link from "next/link";
import { listOrders } from "@/shop/application/admin";
import { formatEur } from "@/shop/domain/money";
import { amounts, type OrderStatus } from "@/shop/domain/order";
import { StatusPill } from "@/components/shop/order-bits";
import { pageDeps, requirePageAdmin } from "@/lib/shop-session";
import { statusLabel } from "@/lib/shop-i18n";

const FILTERS: (OrderStatus | "all")[] = ["all", "quote_requested", "pending_deposit", "in_progress", "delivered", "completed", "cancelled"];

// Dépend de la session : rendu à la requête
export const instant = false;

export default async function AdminOrders({ searchParams }: PageProps<"/[lang]/admin">) {
  const sp = await searchParams;
  const status = FILTERS.includes(sp.statut as OrderStatus) && sp.statut !== "all" ? (sp.statut as OrderStatus) : undefined;
  const d = await pageDeps();
  const me = await requirePageAdmin();
  const [list, all] = await Promise.all([listOrders(d, me, { status }), listOrders(d, me)]);
  const count = (s: OrderStatus) => all.filter((o) => o.status === s).length;
  // Ce qui attend une action de Jérémy
  const todo = count("quote_requested") + count("in_progress");

  return (
    <>
      <h1 className="t-h2">Commandes</h1>
      <p className="mt-3 text-muted">
        {all.length} au total · {todo} à traiter (devis à chiffrer, sites à livrer)
      </p>

      <div className="mt-8 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const active = (f === "all" && !status) || f === status;
          return (
            <Link
              key={f}
              href={f === "all" ? "/admin" : `/admin?statut=${f}`}
              aria-current={active ? "page" : undefined}
              className="t-label rounded-full px-3 py-1.5 ring-1 ring-rule aria-[current=page]:bg-ink aria-[current=page]:text-chalk"
            >
              {f === "all" ? "Toutes" : statusLabel.fr[f]} {f !== "all" && <span className="opacity-60">{count(f)}</span>}
            </Link>
          );
        })}
      </div>

      {list.length === 0 ? (
        <p className="mt-10 text-muted">Aucune commande.</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[0.95rem]">
            <thead className="t-label text-muted">
              <tr className="border-b border-rule">
                <th className="py-2 pr-4 font-medium">N°</th>
                <th className="py-2 pr-4 font-medium">Projet</th>
                <th className="py-2 pr-4 font-medium">Client</th>
                <th className="py-2 pr-4 font-medium">Statut</th>
                <th className="py-2 pr-4 text-right font-medium">Total</th>
                <th className="py-2 text-right font-medium">Date</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => {
                const a = amounts(o);
                return (
                  <tr key={o.id} className="border-b border-rule hover:bg-paper-2/60">
                    <td className="py-3 pr-4 tabular-nums">
                      <Link href={`/admin/commandes/${o.id}`} className="link-u">
                        {o.number}
                      </Link>
                    </td>
                    <td className="py-3 pr-4">
                      {o.projectName}
                      <span className="block text-[0.85rem] text-muted">{o.offerNameFr}</span>
                    </td>
                    <td className="py-3 pr-4">
                      {o.customer.company ?? o.customer.name}
                      <span className="block text-[0.85rem] text-muted">{o.customer.email}</span>
                    </td>
                    <td className="py-3 pr-4">
                      <StatusPill status={o.status} l="fr" />
                    </td>
                    <td className="py-3 pr-4 text-right tabular-nums">{a ? formatEur(a.total) : "à chiffrer"}</td>
                    <td className="py-3 text-right tabular-nums text-muted">{o.createdAt.toLocaleDateString("fr-FR")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
