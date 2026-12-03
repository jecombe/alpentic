// Au démarrage du serveur : applique les migrations de l'espace client avant la première requête
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;
  const { shop } = await import("./shop/container");
  await shop();
}
