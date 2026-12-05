// Erreurs métier : un code stable, traduit côté interface (shop/ui/messages.ts).
export type ErrorCode =
  | "invalid_email"
  | "weak_password"
  | "name_required"
  | "company_required"
  | "invalid_siret"
  | "email_taken"
  | "bad_credentials"
  | "too_many_attempts"
  | "invalid_token"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "orders_closed"
  | "offer_unavailable"
  | "project_name_required"
  | "brief_too_long"
  | "invalid_domain"
  | "terms_required"
  | "invalid_transition"
  | "nothing_to_pay"
  | "invalid_price"
  | "invalid_deposit"
  | "invalid_vat"
  | "invalid_preview_domain"
  | "preview_url_required"
  | "invalid_slug"
  | "offer_name_required"
  | "payment_unavailable"
  | "message_empty"
  | "message_too_long"
  | "invalid_launch"
  | "invalid_agenda"
  | "slot_unavailable"
  | "price_below_offer"
  | "customer_not_found"
  | "invalid_milestones"
  | "milestones_total"
  | "unknown_brick"
  | "no_workflow";

export class ShopError extends Error {
  readonly code: ErrorCode;
  readonly field?: string;
  constructor(code: ErrorCode, field?: string) {
    super(code);
    this.name = "ShopError";
    this.code = code;
    this.field = field;
  }
}

export const isShopError = (e: unknown): e is ShopError => e instanceof ShopError;
