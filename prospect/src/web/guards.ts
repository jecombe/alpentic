import type { Actor } from "../sales/domain.ts";
import { sellerActor } from "../sales/service.ts";
import type { WebUser } from "./views.ts";

export { may } from "../sales/domain.ts";

export const sellerActorOf = (u: Extract<WebUser, { kind: "seller" }>): Actor => sellerActor(u.seller);
export const actorOfUser = (u: WebUser): Actor => (u.kind === "admin" ? { kind: "admin" } : sellerActor(u.seller));
