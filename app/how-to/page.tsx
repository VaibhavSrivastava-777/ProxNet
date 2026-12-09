import type { Metadata } from "next";
import Link from "next/link";
import { STORIES } from "@/lib/stories";

export const metadata: Metadata = {
  title: "How to ProxNet",
  description: "Short stories that show how ProxNet works.",
};

export default function HowToIndex() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-8">
      <h1 className="text-h2 m-0">How to ProxNet</h1>
      <p className="m-0 text-[var(--color-text-secondary)]">Four screens each. Share them with a colleague.</p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {STORIES.map((s) => (
          <li key={s.slug}>
            <Link href={`/how-to/${s.slug}`} className="card flex flex-col gap-1 p-4 no-underline">
              <span className="text-base font-semibold text-[var(--color-text)]">{s.title.replace("How to ProxNet: ", "")}</span>
              <span className="text-sm text-[var(--color-text-secondary)]">{s.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
