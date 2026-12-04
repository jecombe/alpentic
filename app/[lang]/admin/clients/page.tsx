import { listCustomers } from "@/shop/application/admin";
import { pageDeps, requirePageAdmin } from "@/lib/shop-session";

// Dépend de la session : rendu à la requête
export const instant = false;

export default async function AdminCustomers() {
  const users = await listCustomers(await pageDeps(), await requirePageAdmin());
  return (
    <>
      <h1 className="t-h2">Clients</h1>
      <p className="mt-3 text-muted">{users.length} comptes</p>
      <div className="mt-8 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-[0.95rem]">
          <thead className="t-label text-muted">
            <tr className="border-b border-rule">
              <th className="py-2 pr-4 font-medium">Nom</th>
              <th className="py-2 pr-4 font-medium">E-mail</th>
              <th className="py-2 pr-4 font-medium">Type</th>
              <th className="py-2 pr-4 text-right font-medium">Commandes</th>
              <th className="py-2 pr-4 text-right font-medium">Inscrit le</th>
              <th className="py-2 font-medium"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-rule">
                <td className="py-3 pr-4">
                  {u.name}
                  {u.company && <span className="block text-[0.85rem] text-muted">{u.company}</span>}
                </td>
                <td className="py-3 pr-4">
                  <a href={`mailto:${u.email}`} className="link-u">
                    {u.email}
                  </a>
                  {!u.emailVerifiedAt && <span className="block text-[0.85rem] text-muted">non vérifiée</span>}
                </td>
                <td className="py-3 pr-4">
                  {u.kind === "pro" ? "Pro" : "Particulier"}
                  {u.role === "admin" && " · admin"}
                </td>
                <td className="py-3 pr-4 text-right tabular-nums">{u.orderCount}</td>
                <td className="py-3 pr-4 text-right tabular-nums text-muted">{u.createdAt.toLocaleDateString("fr-FR")}</td>
                <td className="py-3 text-right">
                  {u.role !== "admin" && (
                    <a href={`/admin/devis?client=${u.id}`} className="link-u whitespace-nowrap">
                      Faire un devis
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
