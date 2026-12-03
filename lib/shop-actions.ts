import "server-only";
import { isShopError } from "@/shop/domain/errors";
import { errorMessage } from "@/lib/shop-i18n";
import type { FormState } from "@/components/shop/form";
import type { Locale } from "@/lib/i18n";

// Exécute un cas d'usage depuis une Server Action et traduit les erreurs métier pour le formulaire.
// Les redirections sont faites par l'appelant, après coup, hors de ce bloc.
export async function attempt<T>(l: Locale, fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; state: FormState }> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    if (isShopError(e)) return { ok: false, state: { error: errorMessage(e.code, l), field: e.field, at: Date.now() } };
    console.error(e);
    return {
      ok: false,
      state: { error: l === "en" ? "Something went wrong. Please try again." : "Une erreur est survenue. Réessayez.", at: Date.now() },
    };
  }
}

export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};
