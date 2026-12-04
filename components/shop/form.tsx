"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";

export type FormState = { error?: string; field?: string; ok?: string; at?: number };
export type FormAction = (prev: FormState, data: FormData) => Promise<FormState>;

// Formulaire relié à une Server Action. Envoyé sans réinitialiser les champs : après une erreur,
// le visiteur retrouve ce qu'il a saisi, et le champ en cause reçoit le focus.
export function ActionForm({
  action,
  children,
  submit,
  className = "",
  confirm,
  tone = "ink",
  resetOnSuccess = false,
}: {
  action: FormAction;
  children?: React.ReactNode;
  submit: string;
  className?: string;
  confirm?: string;
  tone?: "ink" | "signal" | "ghost";
  // Vide les champs après un envoi réussi (messages)
  resetOnSuccess?: boolean;
}) {
  const [state, run, pending] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const form = ref.current;
    if (!form) return;
    form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    if (resetOnSuccess && state.ok) form.reset();
    if (state.field) {
      const el = form.elements.namedItem(state.field);
      if (el instanceof HTMLElement) {
        el.setAttribute("aria-invalid", "true");
        el.focus();
      }
    }
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={ref}
      noValidate={false}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => run(data));
      }}
    >
      {children}
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Submit pending={pending} label={submit} tone={tone} />
        <p role="status" aria-live="polite" className={`text-[0.95rem] ${state.error ? "text-[#a3361f]" : "text-muted"}`}>
          {state.error ?? state.ok ?? ""}
        </p>
      </div>
    </form>
  );
}

const TONES = {
  ink: "bg-ink text-chalk hover:bg-ink/85",
  signal: "bg-signal text-ink hover:bg-[#ffc466]",
  ghost: "ring-1 ring-rule hover:bg-paper-2",
};

export function Submit({ pending, label, tone = "ink" }: { pending: boolean; label: string; tone?: keyof typeof TONES }) {
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={`inline-flex min-h-12 items-center rounded-full px-6 text-[0.97rem] font-medium transition-colors [font-variation-settings:'wdth'_110] disabled:opacity-60 ${TONES[tone]}`}
    >
      {pending ? "…" : label}
    </button>
  );
}
