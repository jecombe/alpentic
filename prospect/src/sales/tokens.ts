import { createHash, randomBytes } from "node:crypto";

// Jetons des liens d'invitation et de connexion. Seule leur empreinte est stockée :
// une fuite de la base ne donne aucun lien utilisable.
// 24 octets en base64url = 32 caractères, compatibles avec le paramètre `start` de Telegram (64 max, [A-Za-z0-9_-]).
export const newToken = () => randomBytes(24).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const looksLikeToken = (s: string) => /^[A-Za-z0-9_-]{32}$/.test(s);

export const INVITE_DAYS = 7;
export const LOGIN_MINUTES = 10;
