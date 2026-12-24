/**
 * Asks one question in the middle of the screen and waits for the answer. The window itself is
 * `AskHost`, placed once around the whole site, so any code can ask without drawing anything.
 */
export type Answer = {
  value: string;
  label: string;
  look?: "lime" | "outline" | "destructive";
};

export type Question = {
  title: string;
  text?: string;
  /** From the one we expect to the least likely, one under the other. */
  answers: Answer[];
};

type Open = Question & { reply: (value: string | null) => void };

let show: ((open: Open) => void) | null = null;

export function setAskHost(host: typeof show) {
  show = host;
}

/** The chosen answer, or null when the window was closed without one. */
export function ask(question: Question): Promise<string | null> {
  return new Promise((resolve) => {
    if (!show) resolve(null);
    else show({ ...question, reply: resolve });
  });
}

/** "Do you really want to do this?" */
export async function confirmed(question: {
  title: string;
  text?: string;
  yes: string;
  no: string;
  danger?: boolean;
}) {
  const answer = await ask({
    title: question.title,
    text: question.text,
    answers: [
      { value: "yes", label: question.yes, look: question.danger ? "destructive" : "lime" },
      { value: "no", label: question.no, look: "outline" },
    ],
  });
  return answer === "yes";
}
