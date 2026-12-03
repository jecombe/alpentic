import type { OrderStatus } from "@/shop/domain/order";
import { statusLabel } from "@/lib/shop-i18n";
import type { Locale } from "@/lib/i18n";

const tone: Record<OrderStatus, string> = {
  quote_requested: "bg-paper-2 text-ink",
  pending_deposit: "bg-signal text-ink",
  in_progress: "bg-ink text-chalk",
  delivered: "bg-signal text-ink",
  completed: "bg-[#dcefe2] text-ink",
  cancelled: "bg-paper-2 text-muted line-through",
};

export function StatusPill({ status, l }: { status: OrderStatus; l: Locale }) {
  return <span className={`t-label inline-flex rounded-full px-3 py-1 ${tone[status]}`}>{statusLabel[l][status]}</span>;
}

// Frise des étapes : commande, acompte, production, livraison, solde. La valeur est l'étape en cours.
const reached: Record<OrderStatus, number> = { quote_requested: 0, pending_deposit: 1, in_progress: 2, delivered: 4, completed: 5, cancelled: -1 };

export function Steps({ status, labels }: { status: OrderStatus; labels: string[] }) {
  const at = reached[status];
  if (at < 0) return null;
  return (
    <ol className="grid grid-cols-5 gap-1.5">
      {labels.map((label, i) => {
        const done = i < at;
        const current = i === at;
        return (
          <li key={label} className="min-w-0">
            <span className={`block h-1.5 rounded-full ${done ? "bg-ink" : current ? "bg-signal" : "bg-rule"}`} />
            <span className={`t-label mt-2 block truncate ${done || current ? "text-ink" : "text-muted"}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
