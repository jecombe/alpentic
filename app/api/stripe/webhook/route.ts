import { handlePaymentEvent } from "@/shop/application/payments";
import { container, shop } from "@/shop/container";

// Webhook Stripe (adaptateur entrant). Événements à cocher dans le tableau de bord Stripe :
// checkout.session.completed, checkout.session.async_payment_succeeded,
// checkout.session.async_payment_failed, checkout.session.expired
export async function POST(req: Request) {
  const parse = container().parseWebhook;
  if (!parse) return new Response("Webhook non configuré", { status: 503 });

  const raw = await req.text();
  let event;
  try {
    event = parse(raw, req.headers.get("stripe-signature") ?? "");
  } catch {
    return new Response("Signature invalide", { status: 400 });
  }
  if (!event) return Response.json({ received: true, ignored: true });

  try {
    const outcome = await handlePaymentEvent(await shop(), event);
    return Response.json({ received: true, outcome });
  } catch (e) {
    // 500 : Stripe renverra l'événement plus tard
    console.error("Webhook Stripe", event.id, e);
    return new Response("Erreur de traitement", { status: 500 });
  }
}
