"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { Fragment, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { EMAIL } from "@/lib/content";
import { emptyProfile, LIMITS, profileToText, questionsFor, type Profile } from "@/lib/diagnostic";
import type { Locale } from "@/lib/i18n";
import { DrTrace, type Mood } from "@/components/consultation/dr-trace";

type Line = { id: string; role: "bot" | "user"; text: string };

const T = {
  fr: {
    kickoff: "Voici ma situation. Que me proposez-vous ?",
    typing: "Dr Trace examine",
    error: "Une erreur est survenue.",
    mailSubject: "Demande de devis · bilan Alpentic",
    mailBody: (name: string, company: string, phone: string) => `Bonjour Jérémy,\n\nJe souhaite recevoir un devis gratuit.\n\nNom : ${name}\nEntreprise : ${company || "—"}\nTéléphone : ${phone || "—"}`,
    quoteCta: "Recevoir mon devis gratuit ↗",
    quoteNote: "Appel découverte offert · sans engagement",
    quoteTitle: "Votre devis gratuit",
    name: "Nom",
    company: "Entreprise",
    email: "E-mail",
    phone: "Téléphone",
    sending: "Envoi…",
    send: "Envoyer ma demande",
    attached: "Votre diagnostic est joint à la demande.",
    header: "Dr Trace",
    headerSub: "Consultation gratuite · Alpentic",
    steps: ["Motif", "Examen", "Diagnostic", "Ordonnance"],
    close: "Fermer la consultation",
    rx: "Ordonnance",
    patient: "Patient",
    date: "Le",
    signed: "Dr Trace, pour Jérémy · Alpentic",
    stamp: ["Bilan", "offert"],
    restart: "Recommencer",
    confirm: (n: number) => `Valider (${n}) →`,
    analysing: "Dr Trace rédige votre ordonnance…",
    cut: "La connexion a coupé.",
    retry: "Réessayer",
    thanksMail: (n: string) => `Merci ${n} ! Votre messagerie s'est ouverte avec votre diagnostic : il ne reste qu'à envoyer. Jérémy vous répond sous 24h.`,
    thanks: (n: string) => `Merci ${n} ! Jérémy a bien reçu votre diagnostic et vous recontacte sous 24h pour caler un appel découverte gratuit, puis vous envoie votre devis.`,
    yourMessage: "Votre message",
    pick: "Choisissez une réponse ci-dessus",
    exhausted: "Pour aller plus loin, demandez votre devis",
    followUp: "Une question sur la proposition ?",
    submit: "Envoyer",
  },
  en: {
    kickoff: "That's my situation. What would you suggest?",
    typing: "Dr Trace is examining",
    error: "Something went wrong.",
    mailSubject: "Quote request · Alpentic check-up",
    mailBody: (name: string, company: string, phone: string) => `Hello Jérémy,\n\nI'd like a free quote.\n\nName: ${name}\nCompany: ${company || "—"}\nPhone: ${phone || "—"}`,
    quoteCta: "Get my free quote ↗",
    quoteNote: "Free discovery call · no commitment",
    quoteTitle: "Your free quote",
    name: "Name",
    company: "Company",
    email: "Email",
    phone: "Phone",
    sending: "Sending…",
    send: "Send my request",
    attached: "Your diagnostic is attached to the request.",
    header: "Dr Trace",
    headerSub: "Free consultation · Alpentic",
    steps: ["Symptoms", "Examination", "Diagnosis", "Prescription"],
    close: "Close the consultation",
    rx: "Prescription",
    patient: "Patient",
    date: "Date",
    signed: "Dr Trace, for Jérémy · Alpentic",
    stamp: ["Free", "check-up"],
    restart: "Start over",
    confirm: (n: number) => `Confirm (${n}) →`,
    analysing: "Dr Trace is writing your prescription…",
    cut: "The connection dropped.",
    retry: "Try again",
    thanksMail: (n: string) => `Thanks ${n}! Your email app opened with your diagnostic: just hit send. Jérémy replies within 24 hours.`,
    thanks: (n: string) => `Thanks ${n}! Jérémy has your diagnostic and will get back to you within 24 hours to set up a free discovery call, then send your quote.`,
    yourMessage: "Your message",
    pick: "Pick an answer above",
    exhausted: "To go further, request your quote",
    followUp: "A question about the proposal?",
    submit: "Send",
  },
};
type Dict = (typeof T)["fr"];
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ── Texte qui s'écrit mot à mot, façon assistant ── */
function Typed({ text, onDone }: { text: string; onDone: () => void }) {
  const words = useMemo(() => text.split(/(\s+)/), [text]);
  const [n, setN] = useState(() => (reduceMotion() ? words.length : 0));
  const finish = useEffectEvent(onDone);
  useEffect(() => {
    if (n >= words.length) {
      finish();
      return;
    }
    const t = setTimeout(() => setN((v) => Math.min(v + 2, words.length)), 34);
    return () => clearTimeout(t);
  }, [n, words.length]);
  return (
    <>
      {words.slice(0, n).join("")}
      {n < words.length && <Caret />}
    </>
  );
}

const Caret = () => <span aria-hidden className="ml-0.5 inline-block h-[1em] w-[0.5em] translate-y-[0.15em] animate-pulse bg-ink" />;

function Dots({ label }: { label: string }) {
  return (
    <span aria-label={label} className="inline-flex gap-1 py-2">
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 0.14}s` }} />
      ))}
    </span>
  );
}

/* ── Markdown minimal : titres, puces, gras ── */
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((s, i) => (s.startsWith("**") && s.endsWith("**") ? <strong key={i} className="font-medium">{s.slice(2, -2)}</strong> : <Fragment key={i}>{s}</Fragment>));
}

function Markdown({ text, streaming }: { text: string; streaming?: boolean }) {
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (!list.length) return;
    const items = list;
    blocks.push(
      <ul key={`ul${blocks.length}`} className="space-y-2">
        {items.map((l, i) => (
          <li key={i} className="flex gap-3">
            <span aria-hidden className="text-signal">—</span>
            <span>{inline(l)}</span>
          </li>
        ))}
      </ul>,
    );
    list = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (/^[-*•]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      list.push(line.replace(/^([-*•]|\d+\.)\s+/, ""));
      continue;
    }
    flush();
    if (!line) continue;
    if (line.startsWith("#")) {
      blocks.push(
        <p key={blocks.length} className="t-label pt-2 text-muted">
          {line.replace(/^#+\s*/, "")}
        </p>,
      );
    } else blocks.push(<p key={blocks.length}>{inline(line)}</p>);
  }
  flush();
  return (
    <div className="space-y-3">
      {blocks}
      {streaming && <Caret />}
    </div>
  );
}

const textOf = (m: UIMessage) => m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");

// La proposition, présentée comme une ordonnance : en-tête, patient, date, signature et tampon
function Ordonnance({ t, locale, patient, children }: { t: Dict; locale: Locale; patient: string; children: React.ReactNode }) {
  const today = new Date().toLocaleDateString(locale === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric" });
  return (
    <article className="relative overflow-hidden rounded-[6px] border border-rule bg-paper px-5 py-5 shadow-[0_18px_40px_-28px_rgb(10_22_48/0.45)] sm:px-7 sm:py-6">
      <header className="flex items-start justify-between gap-4 border-b border-dashed border-rule pb-4">
        <div>
          <p className="font-serif text-[1.6rem] leading-none tracking-[-0.03em]">
            <span aria-hidden className="mr-2 text-signal">℞</span>
            {t.rx}
          </p>
          <p className="t-label mt-2 text-muted">
            {t.patient} : {patient}
          </p>
        </div>
        <p className="t-label text-right text-muted">
          {t.date} {today}
        </p>
      </header>
      <div className="pt-4">{children}</div>
      <footer className="mt-6 flex items-end justify-between gap-4 border-t border-dashed border-rule pt-4">
        <p className="font-serif text-[1.05rem] italic tracking-[-0.01em]">{t.signed}</p>
        <span aria-hidden className="flex h-[4.25rem] w-[4.25rem] shrink-0 -rotate-12 flex-col items-center justify-center rounded-full border-2 border-double border-signal/80 text-center text-[0.62rem] font-semibold uppercase leading-[1.15] tracking-[0.12em] text-signal">
          {t.stamp.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </span>
      </footer>
    </article>
  );
}

function Bot({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3 sm:gap-4">
      <span aria-hidden className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-chalk">
        <DrTrace still className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5 leading-relaxed">{children}</div>
    </div>
  );
}

function User({ children }: { children: React.ReactNode }) {
  return <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-[14px] rounded-br-[3px] bg-ink px-4 py-2.5 text-chalk">{children}</p>;
}

/* ── Formulaire de devis ── */
function QuoteForm({ profile, transcript, onSent, t, locale }: { profile: Profile; transcript: () => string; onSent: (name: string, viaMail: boolean) => void; t: Dict; locale: Locale }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "error">("idle");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setState("sending");
    const res = await fetch("/api/devis", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...data, profile, transcript: transcript(), lang: locale }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => null)) as { ok?: boolean; error?: string; fallback?: boolean } | null;
    if (res?.ok && json?.ok) return onSent(data.name, false);
    if (!res || json?.fallback) {
      // Envoi serveur indisponible : on passe par la messagerie du visiteur
      const body = `${t.mailBody(data.name, data.company, data.phone)}\n\n${profileToText(profile)}`;
      window.location.href = `mailto:${EMAIL}?subject=${encodeURIComponent(t.mailSubject)}&body=${encodeURIComponent(body)}`;
      return onSent(data.name, true);
    }
    setState("error");
    setError(json?.error ?? t.error);
  }

  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-4 pl-10 sm:pl-11">
        <button type="button" onClick={() => setOpen(true)} className="rounded-full bg-signal px-5 py-3 text-[0.95rem] transition-transform duration-500 ease-[var(--ease-out)] hover:-translate-y-0.5">
          {t.quoteCta}
        </button>
        <span className="t-label text-muted">{t.quoteNote}</span>
      </div>
    );

  const field = "w-full border-b border-rule bg-transparent py-2 outline-none transition-colors placeholder:text-muted/70 focus:border-ink";
  return (
    <form onSubmit={submit} className="ml-10 rounded-[6px] border border-rule p-5 sm:ml-11">
      <p className="t-label text-muted">{t.quoteTitle}</p>
      <div className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <label className="block">
          <span className="sr-only">{t.name}</span>
          <input name="name" required autoComplete="name" placeholder={`${t.name} *`} className={field} />
        </label>
        <label className="block">
          <span className="sr-only">{t.company}</span>
          <input name="company" autoComplete="organization" placeholder={t.company} className={field} />
        </label>
        <label className="block">
          <span className="sr-only">{t.email}</span>
          <input name="email" type="email" required autoComplete="email" placeholder={`${t.email} *`} className={field} />
        </label>
        <label className="block">
          <span className="sr-only">{t.phone}</span>
          <input name="phone" type="tel" autoComplete="tel" placeholder={t.phone} className={field} />
        </label>
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button disabled={state === "sending"} className="rounded-full bg-ink px-5 py-2.5 text-[0.95rem] text-chalk disabled:opacity-50">
          {state === "sending" ? t.sending : t.send}
        </button>
        <span className="text-sm text-muted">{t.attached}</span>
      </div>
      {state === "error" && <p className="mt-3 text-sm text-signal">{error}</p>}
    </form>
  );
}

/* ── Le chat ── */
// Monté à l'ouverture de la consultation : la première question arrive tout de suite
export default function DiagnosticChat({ locale, onClose }: { locale: Locale; onClose?: () => void }) {
  const t = T[locale];
  const questions = questionsFor(locale);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const uid = useRef(0);

  const started = true;
  const [lines, setLines] = useState<Line[]>([]);
  const [typed, setTyped] = useState<string>("");
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(true);
  const [sent, setSent] = useState<{ name: string; viaMail: boolean } | null>(null);

  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/diagnostic" }), []);
  const { messages, sendMessage, status, error, regenerate, setMessages } = useChat({ transport });

  const say = useCallback((role: Line["role"], text: string) => {
    const id = `l${uid.current++}`;
    setLines((l) => [...l, { id, role, text }]);
    return id;
  }, []);

  // Pose une question après un court « l'assistant écrit… »
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ask = useCallback(
    (i: number) => {
      setThinking(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setThinking(false);
        say("bot", questions[i].ask);
      }, 700);
    },
    [say, questions],
  );
  useEffect(() => () => clearTimeout(timer.current), []);

  // Première question, après un court « Dr Trace examine… »
  useEffect(() => {
    timer.current = setTimeout(() => {
      setThinking(false);
      say("bot", questions[0].ask);
    }, 900);
    return () => clearTimeout(timer.current);
  }, [say, questions]);

  // Reste collé en bas tant que le contenu grandit
  useEffect(() => {
    const box = scrollRef.current;
    const content = contentRef.current;
    if (!box || !content) return;
    const ro = new ResizeObserver(() => box.scrollTo({ top: box.scrollHeight, behavior: reduceMotion() ? "auto" : "smooth" }));
    ro.observe(content);
    return () => ro.disconnect();
  }, []);

  const q = step < questions.length ? questions[step] : null;
  const lastBot = [...lines].reverse().find((l) => l.role === "bot");
  const questionReady = !!q && !thinking && lastBot?.id === typed && lines[lines.length - 1]?.role === "bot";
  const aiMessages = messages.slice(1); // le premier message utilisateur est le profil, on ne l'affiche pas
  const busy = status === "submitted" || status === "streaming";
  const aiDone = aiMessages.some((m) => m.role === "assistant") && !busy;
  const exhausted = messages.length >= LIMITS.messages - 1;
  const canType = (questionReady && !!q?.free) || (aiDone && !exhausted && !sent);

  useEffect(() => {
    if (canType && window.matchMedia("(hover: hover)").matches) inputRef.current?.focus({ preventScroll: true });
  }, [canType]);

  function answer(text: string, value: string | string[] = text) {
    if (!q) return;
    say("user", text);
    const next = { ...profile, [q.key]: value };
    setProfile(next);
    setPicked([]);
    setInput("");
    const nextStep = step + 1;
    setStep(nextStep);
    if (nextStep < questions.length) ask(nextStep);
    else sendMessage({ text: t.kickoff }, { body: { profile: next, lang: locale } });
  }

  function submitText(e?: React.FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || !canType) return;
    if (q) {
      if (q.multi) answer([...picked, text].join(", "), [...picked, text]);
      else answer(text);
    } else {
      sendMessage({ text: text.slice(0, LIMITS.userText) }, { body: { profile, lang: locale } });
      setInput("");
    }
  }

  function restart() {
    setProfile(emptyProfile);
    setMessages([]);
    setLines([]);
    setTyped("");
    setStep(0);
    setPicked([]);
    setInput("");
    setSent(null);
    if (started) ask(0);
  }

  const transcript = () =>
    [...lines.map((l) => `${l.role === "bot" ? "Assistant" : "Client"} : ${l.text}`), ...aiMessages.map((m) => `${m.role === "assistant" ? "Assistant" : "Client"} : ${textOf(m)}`)].join("\n\n");

  const placeholder = q ? (q.free ?? t.pick) : exhausted ? t.exhausted : t.followUp;

  // Humeur de Dr Trace et étape du dossier médical
  const mood: Mood = thinking || busy ? "thinking" : aiDone ? "done" : "calm";
  const firstAi = aiMessages.find((m) => m.role === "assistant");
  const phase = firstAi ? 3 : busy || step >= questions.length ? 2 : step > 0 ? 1 : 0;
  const patient = [profile.secteur, profile.taille].filter(Boolean).join(" · ") || "—";

  return (
    <div ref={rootRef} className="flex h-full flex-col overflow-hidden bg-chalk">
      {/* En-tête : Dr Trace et le dossier médical */}
      <div className="border-b border-rule bg-ink px-5 pb-4 pt-4 text-chalk sm:px-6">
        <div className="flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-chalk/8 ring-1 ring-chalk/15">
            <DrTrace mood={mood} className="h-10 w-10" label={t.header} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-serif text-[1.5rem] leading-none tracking-[-0.03em]">{t.header}</p>
            <p className="t-label mt-1.5 text-glacier">{t.headerSub}</p>
          </div>
          <button type="button" onClick={restart} className="t-label hidden text-glacier transition-colors hover:text-chalk sm:block">
            {t.restart}
          </button>
          {onClose && (
            <button type="button" onClick={onClose} aria-label={t.close} className="grid h-10 w-10 shrink-0 place-items-center rounded-full ring-1 ring-chalk/20 transition-colors hover:bg-chalk hover:text-ink">
              <span aria-hidden className="text-xl leading-none">×</span>
            </button>
          )}
        </div>
        <ol className="mt-4 grid grid-cols-4 gap-1.5" aria-label={t.headerSub}>
          {t.steps.map((label, i) => (
            <li key={label} className="min-w-0" aria-current={i === phase ? "step" : undefined}>
              <span className={`block h-1 rounded-full transition-colors duration-700 ${i < phase ? "bg-chalk" : i === phase ? "bg-signal" : "bg-chalk/15"}`} />
              <span className={`t-label mt-1.5 block truncate text-[0.68rem] sm:text-[0.8125rem] ${i <= phase ? "text-chalk" : "text-chalk/40"}`}>{label}</span>
            </li>
          ))}
        </ol>
      </div>

      {/* Fil */}
      <div ref={scrollRef} data-lenis-prevent className="flex-1 overflow-y-auto overscroll-contain bg-paper-2/40 px-5 py-6 sm:px-6">
        <div ref={contentRef} aria-live="polite" className="space-y-6 text-[0.98rem]">
          {lines.map((l) =>
            l.role === "bot" ? (
              <Bot key={l.id}>{typed === l.id || lines.indexOf(l) < lines.length - 1 ? l.text : <Typed text={l.text} onDone={() => setTyped(l.id)} />}</Bot>
            ) : (
              <User key={l.id}>{l.text}</User>
            ),
          )}

          {/* Choix de la question en cours */}
          {questionReady && q && (q.choices.length > 0 || q.skip) && (
            <div className="flex flex-wrap gap-2 pl-10 sm:pl-11">
              {q.choices.map((c) => {
                const on = picked.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={q.multi ? on : undefined}
                    onClick={() => (q.multi ? setPicked((p) => (on ? p.filter((x) => x !== c) : [...p, c])) : answer(c))}
                    className={`rounded-full border px-3.5 py-1.5 text-[0.92rem] transition-colors duration-300 ${on ? "border-ink bg-ink text-chalk" : "border-rule hover:border-ink"}`}
                  >
                    {c}
                  </button>
                );
              })}
              {q.skip && (
                <button type="button" onClick={() => answer(q.skip!, "")} className="rounded-full border border-dashed border-rule px-3.5 py-1.5 text-[0.92rem] text-muted transition-colors hover:border-ink hover:text-ink">
                  {q.skip}
                </button>
              )}
              {q.multi && picked.length > 0 && (
                <button type="button" onClick={() => answer(picked.join(", "), picked)} className="rounded-full bg-ink px-4 py-1.5 text-[0.92rem] text-chalk">
                  {t.confirm(picked.length)}
                </button>
              )}
            </div>
          )}

          {/* Réponses de l'IA */}
          {aiMessages.map((m, i) =>
            m.role === "assistant" ? (
              m.id === firstAi?.id ? (
                <Ordonnance key={m.id} t={t} locale={locale} patient={patient}>
                  <Markdown text={textOf(m)} streaming={status === "streaming" && i === aiMessages.length - 1} />
                </Ordonnance>
              ) : (
                <Bot key={m.id}>
                  <Markdown text={textOf(m)} streaming={status === "streaming" && i === aiMessages.length - 1} />
                </Bot>
              )
            ) : (
              <User key={m.id}>{textOf(m)}</User>
            ),
          )}

          {(thinking || status === "submitted") && (
            <Bot>
              {status === "submitted" && messages.length === 1 ? (
                <span className="flex items-center gap-3 text-muted">
                  <Dots label={t.typing} /> {t.analysing}
                </span>
              ) : (
                <Dots label={t.typing} />
              )}
            </Bot>
          )}

          {error && (
            <Bot>
              <p className="text-muted">
                {t.cut}{" "}
                <button type="button" onClick={() => regenerate({ body: { profile, lang: locale } })} className="link-u text-ink">
                  {t.retry}
                </button>
              </p>
            </Bot>
          )}

          {aiDone && !sent && <QuoteForm t={t} locale={locale} profile={profile} transcript={transcript} onSent={(name, viaMail) => setSent({ name, viaMail })} />}

          {sent && (
            <Bot>
              {sent.viaMail ? t.thanksMail(sent.name) : t.thanks(sent.name)}
            </Bot>
          )}
        </div>
      </div>

      {/* Saisie */}
      <form onSubmit={submitText} className="flex items-end gap-3 border-t border-rule px-4 py-3 sm:px-5">
        <label htmlFor="diag-input" className="sr-only">
          {t.yourMessage}
        </label>
        <textarea
          id="diag-input"
          ref={inputRef}
          rows={1}
          value={input}
          disabled={!canType}
          maxLength={LIMITS.userText}
          placeholder={started ? placeholder : "…"}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) submitText(e);
          }}
          className="max-h-32 min-h-[2.75rem] flex-1 resize-none bg-transparent px-1 py-2.5 outline-none [field-sizing:content] placeholder:text-muted disabled:cursor-not-allowed"
        />
        <button
          type="submit"
          aria-label={t.submit}
          disabled={!canType || !input.trim()}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-chalk transition-opacity disabled:opacity-25"
        >
          <span aria-hidden className="text-lg leading-none">↑</span>
        </button>
      </form>
    </div>
  );
}
