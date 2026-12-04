import { ShopError } from "../domain/errors.ts";
import { validateMessage, type OrderMessage } from "../domain/message.ts";
import type { User } from "../domain/user.ts";
import type { Deps } from "../ports/index.ts";
import { requireAdmin } from "./auth.ts";
import { adminMail, adminMessageMail } from "./notifications.ts";
import { adminOrderUrl } from "./orders.ts";

// Le client ajoute une information à sa commande : elle est gardée sur la commande, et Jérémy est prévenu
export async function sendClientMessage(d: Deps, user: User, orderId: string, input: string): Promise<OrderMessage> {
  const body = validateMessage(input);
  const order = await d.repos.orders.byId(orderId);
  if (!order || order.userId !== user.id) throw new ShopError("not_found");
  if (!d.limiter.hit(`message:${user.id}`)) throw new ShopError("too_many_attempts");
  const msg = await d.repos.messages.add(order.id, "client", body);
  await d.repos.audit.record({ actorId: user.id, orderId: order.id, action: "message.client" });
  await d.mailer.send({
    ...adminMail(d.config.notifyEmail, `Message de ${user.name} · ${order.number}`, [`${order.projectName}`, "", body], adminOrderUrl(d, order.id)),
    replyTo: user.email,
  });
  return msg;
}

// Jérémy écrit au client depuis l'admin : le message reste sur la commande et part par e-mail
export async function sendAdminMessage(d: Deps, me: User | null, orderId: string, input: string): Promise<OrderMessage> {
  const admin = requireAdmin(me);
  const body = validateMessage(input);
  const order = await d.repos.orders.withCustomer(orderId);
  if (!order) throw new ShopError("not_found");
  const msg = await d.repos.messages.add(order.id, "admin", body);
  await d.repos.audit.record({ actorId: admin.id, orderId: order.id, action: "message.admin" });
  const c = order.customer;
  const link = `${d.config.baseUrl}${c.locale === "en" ? "/en" : ""}/compte/commandes/${order.id}`;
  await d.mailer.send({ ...adminMessageMail(c.email, c.name, order, body, link, c.locale), replyTo: d.config.notifyEmail });
  return msg;
}
