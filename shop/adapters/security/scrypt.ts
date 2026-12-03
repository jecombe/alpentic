import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import type { PasswordHasher } from "../../ports/index.ts";

type Params = { N: number; r: number; p: number; maxmem: number };
const DEFAULT: Params = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function derive(password: string, salt: Buffer, len: number, params: Params): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password.normalize("NFKC"), salt, len, params, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

// Format stocké : scrypt$N$r$p$sel$empreinte, pour pouvoir durcir les paramètres plus tard
export function scryptHasher(params: Params = DEFAULT): PasswordHasher {
  return {
    async hash(password) {
      const salt = randomBytes(16);
      const key = await derive(password, salt, 32, params);
      return ["scrypt", params.N, params.r, params.p, salt.toString("base64url"), key.toString("base64url")].join("$");
    },
    async verify(password, stored) {
      const [algo, N, r, p, salt, hash] = stored.split("$");
      if (algo !== "scrypt" || !salt || !hash) return false;
      const expected = Buffer.from(hash, "base64url");
      const key = await derive(password, Buffer.from(salt, "base64url"), expected.length, { N: Number(N), r: Number(r), p: Number(p), maxmem: params.maxmem });
      return timingSafeEqual(key, expected);
    },
  };
}
