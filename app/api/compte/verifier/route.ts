import { verifyEmail } from "@/shop/application/auth";
import { shop } from "@/shop/container";

// Lien reçu par e-mail : confirme l'adresse, puis renvoie vers l'espace client dans la langue du compte
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("t") ?? "";
  const base = process.env.PUBLIC_SITE_URL ?? url.origin;
  try {
    const user = await verifyEmail(await shop(), token);
    return Response.redirect(`${base}${user.locale === "en" ? "/en" : ""}/compte?verifie=1`, 303);
  } catch {
    return Response.redirect(`${base}/compte?verifie=0`, 303);
  }
}
