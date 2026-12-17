import Link from "next/link";
import { ButtonLink } from "@/components/ui";

export function JoinShell({ children }) {
  return <div className="mx-auto max-w-md py-8">{children}</div>;
}

/** Same page whether the code is unknown, turned off or the pageant has finished. */
export function EventNotFound() {
  return (
    <JoinShell>
      <h1 className="font-display text-3xl text-stone-900">Event not found</h1>
      <p className="mt-2 text-stone-600">We couldn&rsquo;t find that event code. Check it with your director.</p>
      <div className="mt-6">
        <ButtonLink href="/join" className="min-h-14 w-full text-base">
          Enter the event code again
        </ButtonLink>
      </div>
      <AccountLink />
    </JoinShell>
  );
}

export function AccountLink() {
  return (
    <p className="mt-6 text-center text-sm text-stone-600">
      Have an email account?{" "}
      <Link href="/login" className="font-medium text-plum-700 hover:underline">
        Sign in
      </Link>
    </p>
  );
}
