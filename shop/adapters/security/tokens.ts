import { createHash, randomBytes } from "node:crypto";
import type { TokenService } from "../../ports/index.ts";

// Jeton aléatoire de 256 bits ; la base n'en garde que l'empreinte SHA-256
export const randomTokens: TokenService = {
  generate() {
    const token = randomBytes(32).toString("base64url");
    return { token, hash: randomTokens.hash(token) };
  },
  hash: (token) => createHash("sha256").update(token).digest("base64url"),
};
