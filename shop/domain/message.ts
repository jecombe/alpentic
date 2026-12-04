import { ShopError } from "./errors.ts";

// Échanges sur une commande : le client complète son projet, Jérémy pose ses questions
export type MessageAuthor = "client" | "admin";

export type OrderMessage = {
  id: string;
  orderId: string;
  author: MessageAuthor;
  body: string;
  createdAt: Date;
};

export const MAX_MESSAGE = 4000;

export function validateMessage(body: string): string {
  const b = body.trim();
  if (!b) throw new ShopError("message_empty", "body");
  if (b.length > MAX_MESSAGE) throw new ShopError("message_too_long", "body");
  return b;
}
