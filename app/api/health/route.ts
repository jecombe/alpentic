import { sql } from "drizzle-orm";
import { container } from "@/shop/container";

// Utilisé par le HEALTHCHECK Docker et le déploiement : le serveur répond et la base aussi
export async function GET() {
  try {
    const c = container();
    await c.ready;
    await c.db.execute(sql`SELECT 1`);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("Santé", e);
    return Response.json({ ok: false }, { status: 503 });
  }
}
