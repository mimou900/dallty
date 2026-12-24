import { PropImage, type PropName } from "@/components/shared/prop-image";

/** What to do, in order: a big number, an object, a line. */
export function ThreeSteps({
  title,
  steps,
}: {
  title: string;
  steps: { prop: PropName; title: string; text: string }[];
}) {
  return (
    <section>
      <h2 className="text-h1 max-w-[18ch] text-balance">{title}</h2>
      <ol className="mt-6 grid gap-3 md:grid-cols-3 md:gap-5">
        {steps.map((step, i) => (
          <li
            key={step.title}
            className="flex items-center gap-4 rounded-4xl bg-secondary p-4 md:flex-col md:items-start md:p-7"
          >
            <PropImage name={step.prop} className="size-24 md:size-40" />
            <div>
              <h3 className="text-h3">
                <span aria-hidden className="me-2 text-pink-strong">
                  {i + 1}
                </span>
                {step.title}
              </h3>
              <p className="mt-1 text-pretty text-muted-foreground md:text-lg">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
