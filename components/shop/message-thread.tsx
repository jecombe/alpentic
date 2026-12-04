import type { OrderMessage } from "@/shop/domain/message";

// Fil des échanges d'une commande. `self` : l'auteur affiché à droite (celui qui lit).
export function MessageThread({
  messages,
  self,
  labels,
  locale,
}: {
  messages: OrderMessage[];
  self: OrderMessage["author"];
  labels: { client: string; admin: string; empty: string };
  locale: "fr" | "en";
}) {
  if (!messages.length) return <p className="text-[0.95rem] text-muted">{labels.empty}</p>;
  const when = (d: Date) => d.toLocaleString(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeStyle: "short" });
  return (
    <ol className="space-y-3">
      {messages.map((m) => {
        const mine = m.author === self;
        return (
          <li key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
            <p className={`max-w-[85%] whitespace-pre-line rounded-[14px] px-4 py-3 text-[0.95rem] leading-snug ${mine ? "rounded-br-[3px] bg-ink text-chalk" : "rounded-bl-[3px] bg-chalk"}`}>
              {m.body}
            </p>
            <p className="t-label mt-1 text-muted">
              {m.author === "client" ? labels.client : labels.admin} · {when(m.createdAt)}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
