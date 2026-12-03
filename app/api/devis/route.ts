import { EMAIL } from "@/lib/content";
import { cleanProfile, profileToText } from "@/lib/diagnostic";

// Demande de devis issue du diagnostic : envoyée par e-mail à Alpentic via Resend.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Requête invalide." }, { status: 400 });
  const en = body.lang === "en";

  // Champ piège : rempli uniquement par les robots
  if (typeof body.website === "string" && body.website) return Response.json({ ok: true });

  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const name = str(body.name, 120);
  const email = str(body.email, 200);
  const phone = str(body.phone, 40);
  const company = str(body.company, 160);
  const transcript = str(body.transcript, 12000);
  const profile = cleanProfile(body.profile);

  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: en ? "Please enter your name and a valid email." : "Merci d'indiquer votre nom et un e-mail valide." }, { status: 400 });
  }

  const key = process.env.RESEND_API_KEY;
  if (!key) return Response.json({ error: en ? "Sending is unavailable." : "Envoi indisponible.", fallback: true }, { status: 503 });

  const text = [
    `Nouvelle demande de devis depuis le diagnostic IA${en ? " (visiteur sur la version anglaise : répondre en anglais)" : ""}`,
    ``,
    `Nom : ${name}`,
    `Entreprise : ${company || "—"}`,
    `E-mail : ${email}`,
    `Téléphone : ${phone || "—"}`,
    ``,
    `— Profil —`,
    profile ? profileToText(profile) : "—",
    ``,
    `— Conversation —`,
    transcript || "—",
  ].join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.LEAD_FROM_EMAIL ?? "Alpentic <diagnostic@alpentic.com>",
      to: [process.env.LEAD_TO_EMAIL ?? EMAIL],
      reply_to: email,
      subject: `Devis · ${company || name} · ${profile?.secteur ?? "diagnostic"}`,
      text,
    }),
  });

  if (!res.ok) {
    console.error("Resend", res.status, await res.text().catch(() => ""));
    return Response.json({ error: en ? "Sending failed for now." : "Envoi impossible pour le moment.", fallback: true }, { status: 502 });
  }
  return Response.json({ ok: true });
}
