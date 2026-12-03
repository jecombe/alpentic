import { normalizeProfile, type Profile, type User } from "../domain/user.ts";
import type { Deps } from "../ports/index.ts";

export async function updateProfile(d: Deps, user: User, input: Profile): Promise<Profile> {
  const p = normalizeProfile(input);
  await d.repos.users.updateProfile(user.id, p);
  return p;
}
