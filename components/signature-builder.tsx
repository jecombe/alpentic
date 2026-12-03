"use client";

import { useMemo, useState } from "react";
import { BRAND } from "@/lib/brand";
import { EMAIL } from "@/lib/content";

// Les images d'une signature doivent être publiques : on pointe vers le site en ligne.
const SITE = "https://alpentic.com";

type Fields = { name: string; role: string; phone: string; email: string; banner: boolean };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// HTML de signature compatible Gmail / Outlook : tableaux et styles en ligne uniquement
function signatureHtml(f: Fields, base: string) {
  const muted = "#586880";
  const link = `color:${BRAND.ink};text-decoration:none`;
  const tel = f.phone.replace(/[^\d+]/g, "");
  return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:${BRAND.ink};border-collapse:collapse">
<tr>
<td style="vertical-align:top;padding:2px 14px 0 0"><a href="${SITE}" style="text-decoration:none"><img src="${base}/brand/avatar.png" width="52" height="52" alt="Alpentic" style="display:block;border:0;border-radius:10px"></a></td>
<td style="vertical-align:top;padding:0 0 0 14px;border-left:2px solid ${BRAND.amber}">
<div style="font-size:15px;font-weight:bold">${esc(f.name)}</div>
<div style="color:${muted}">${esc(f.role)}</div>
<div style="padding-top:6px">${tel ? `<a href="tel:${tel}" style="${link}">${esc(f.phone)}</a><br>` : ""}<a href="mailto:${esc(f.email)}" style="${link}">${esc(f.email)}</a> · <a href="${SITE}" style="${link}">alpentic.com</a></div>
<div style="color:${muted};font-size:12px">Sites web · Agents IA · Automatisations · Bourg-Saint-Maurice</div>
</td>
</tr>${
    f.banner
      ? `
<tr><td colspan="2" style="padding-top:14px"><a href="${SITE}" style="text-decoration:none"><img src="${base}/brand/email-banner.png" width="480" height="120" alt="Alpentic · Vos clients écrivent à 23h. Vos agents répondent." style="display:block;border:0;max-width:100%;height:auto"></a></td></tr>`
      : ""
  }
</table>`;
}

export default function SignatureBuilder() {
  const [f, setF] = useState<Fields>({ name: "Jérémy", role: "Fondateur, Alpentic", phone: "", email: EMAIL, banner: true });
  const [copied, setCopied] = useState<"" | "ok" | "html" | "err">("");

  // L'aperçu charge les images du serveur courant ; la version copiée pointe vers alpentic.com
  const preview = useMemo(() => signatureHtml(f, ""), [f]);
  const final = useMemo(() => signatureHtml(f, SITE), [f]);

  const copy = async (mode: "rich" | "html") => {
    try {
      if (mode === "rich" && "ClipboardItem" in window) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([final], { type: "text/html" }),
            "text/plain": new Blob([`${f.name}\n${f.role}\n${f.phone ? f.phone + "\n" : ""}${f.email} · alpentic.com`], { type: "text/plain" }),
          }),
        ]);
        setCopied("ok");
      } else {
        await navigator.clipboard.writeText(final);
        setCopied("html");
      }
    } catch {
      setCopied("err");
    }
    setTimeout(() => setCopied(""), 4000);
  };

  const field = (key: "name" | "role" | "phone" | "email", label: string, placeholder?: string) => (
    <label className="block">
      <span className="t-label text-muted">{label}</span>
      <input
        value={f[key]}
        placeholder={placeholder}
        onChange={(e) => setF({ ...f, [key]: e.target.value })}
        className="mt-1.5 w-full rounded-[6px] border border-rule bg-chalk px-3 py-2.5 outline-none focus:border-ink"
      />
    </label>
  );

  return (
    <div className="grid grid-cols-12 gap-[var(--gutter)]">
      <div className="col-span-12 space-y-4 lg:col-span-4">
        {field("name", "Nom")}
        {field("role", "Rôle")}
        {field("phone", "Téléphone (facultatif)", "06 12 34 56 78")}
        {field("email", "E-mail")}
        <label className="flex items-center gap-3 pt-1">
          <input type="checkbox" checked={f.banner} onChange={(e) => setF({ ...f, banner: e.target.checked })} className="h-4 w-4 accent-[#0a1630]" />
          <span>Ajouter la bannière sous la signature</span>
        </label>
      </div>

      <div className="col-span-12 lg:col-span-8">
        {/* Aperçu dans un faux e-mail */}
        <div className="rounded-[6px] border border-rule bg-white p-5 sm:p-7">
          <p className="text-[0.95rem] text-[#222]">Bonjour,</p>
          <p className="mt-3 text-[0.95rem] text-[#222]">Merci pour votre message, je reviens vers vous demain avec une proposition.</p>
          <p className="mb-5 mt-3 text-[0.95rem] text-[#222]">Bonne soirée,</p>
          <div className="overflow-x-auto" dangerouslySetInnerHTML={{ __html: preview }} />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => copy("rich")} className="btn-amber">
            Copier la signature
          </button>
          <button type="button" onClick={() => copy("html")} className="rounded-full border border-rule px-5 py-3 text-[0.95rem] hover:border-ink">
            Copier le code HTML
          </button>
          <p aria-live="polite" className="text-sm text-muted">
            {copied === "ok" && "Copiée. Collez-la dans Gmail › Paramètres › Signature."}
            {copied === "html" && "Code HTML copié."}
            {copied === "err" && "La copie a échoué : sélectionnez l'aperçu à la souris et copiez-le."}
          </p>
        </div>
      </div>
    </div>
  );
}
