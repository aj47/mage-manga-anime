import { signedIn } from "@/lib/http";
import { list } from "@/lib/library";

/** Every scene saved to the connected account, for this browser to merge with its own. */
export const GET = signedIn(async ({ user }) => ({ projects: await list(user, "projects") }));
