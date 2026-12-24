import { ChevronDown } from "@/components/icons";

/** Questions that open one by one. Works before the page's scripts have loaded. */
export function Questions({ title, items }: { title: string; items: [q: string, a: string][] }) {
  return (
    <section className="grid gap-x-12 gap-y-4 lg:grid-cols-[1fr_2fr]">
      <h2 className="text-h2 text-balance">{title}</h2>
      <div className="divide-y border-y">
        {items.map(([question, answer]) => (
          <details key={question} className="group">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-semibold [&::-webkit-details-marker]:hidden">
              {question}
              <ChevronDown
                aria-hidden
                className="size-5 shrink-0 transition-transform duration-200 group-open:rotate-180"
              />
            </summary>
            <p className="max-w-prose text-pretty pb-5 text-lg text-muted-foreground">{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
