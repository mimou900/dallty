import { useEffect, useState } from "react";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { setAskHost, type Question } from "@/lib/ask";

type Open = Question & { reply: (value: string | null) => void };

/** Draws the question asked with `ask` or `confirmed`. */
export function AskHost() {
  const [question, setQuestion] = useState<Open | null>(null);
  // Kept while the window fades out, so it does not go blank first.
  const [last, setLast] = useState<Open | null>(null);

  useEffect(() => {
    setAskHost((next) => {
      setLast(next);
      setQuestion((open) => {
        open?.reply(null);
        return next;
      });
    });
    return () => setAskHost(null);
  }, []);

  const answer = (value: string | null) => {
    question?.reply(value);
    setQuestion(null);
  };
  const shown = question ?? last;

  return (
    <AlertDialog open={Boolean(question)} onOpenChange={(open) => !open && answer(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{shown?.title}</AlertDialogTitle>
          <AlertDialogDescription className="text-base empty:hidden">
            {shown?.text}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-2">
          {shown?.answers.map((a) => (
            <Button
              key={a.value}
              type="button"
              size="lg"
              variant={a.look ?? "outline"}
              className="w-full"
              onClick={() => answer(a.value)}
            >
              {a.label}
            </Button>
          ))}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
