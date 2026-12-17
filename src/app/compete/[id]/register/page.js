import { redirect } from "next/navigation";
import { requireHolder } from "@/lib/access";

// Old links (/compete/[id]/register, from before an account could hold several contestants) open the
// first entry still to be registered, or the list of entries.
export default async function OldRegisterLink({ params }) {
  const { id } = await params;
  const { contestants } = await requireHolder(id);
  const draft = contestants.find((c) => !c.registeredAt);
  redirect(draft ? `/compete/${id}/${draft.id}/register` : `/compete/${id}`);
}
