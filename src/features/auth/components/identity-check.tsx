import { useEffect, useRef, useState } from "react";

import { Key, Loader, Mail } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { requestOtp, verifyOtp } from "@/features/auth/api/otp.functions";
import { OtpCodeInput } from "@/features/auth/components/otp-code-input";
import { setIdentityHost } from "@/features/auth/identity";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";

type Problem = "identity_wrong" | "identity_late" | "identity_not_sent" | null;

/** "Confirm it's you", in front of the page, only when an important action asks for it. */
export function IdentityCheck() {
  const { t } = useTranslation("client");
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<Problem>(null);
  const [wait, setWait] = useState(0);
  const done = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    setIdentityHost((reply) => {
      done.current = reply;
      setSent(false);
      setCode("");
      setProblem(null);
      setOpen(true);
    });
    return () => setIdentityHost(null);
  }, []);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  function close(ok: boolean) {
    setOpen(false);
    done.current?.(ok);
    done.current = null;
  }

  async function send() {
    setBusy(true);
    setProblem(null);
    try {
      const { sent: left, cooldownSeconds } = await requestOtp({
        data: { purpose: "login_step_up" },
      });
      if (!left) throw new Error("not sent");
      setCode("");
      setSent(true);
      setWait(cooldownSeconds);
    } catch (err) {
      // Asked a moment ago: that code is still on its way, so go straight to entering it.
      const seconds = /wait (\d+)s/.exec(err instanceof Error ? err.message : "")?.[1];
      if (seconds) {
        setSent(true);
        setWait(Number(seconds));
      } else setProblem("identity_not_sent");
    } finally {
      setBusy(false);
    }
  }

  async function check(value: string) {
    setBusy(true);
    setProblem(null);
    try {
      await verifyOtp({ data: { purpose: "login_step_up", code: value } });
      close(true);
    } catch (err) {
      const said = err instanceof Error ? err.message : "";
      setProblem(/expired|No pending|Too many/.test(said) ? "identity_late" : "identity_wrong");
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close(false)}>
      <DialogContent
        className="max-w-md"
        // A tap beside the window must not throw away what was being done.
        onInteractOutside={(e) => e.preventDefault()}
      >
        <span className="grid size-14 place-items-center rounded-full bg-primary-surface text-primary">
          <Key className="size-7" />
        </span>
        <DialogHeader>
          <DialogTitle>{t("identity_title")}</DialogTitle>
          <DialogDescription className="text-base">
            {sent ? t("identity_sent", { v1: user?.email ?? "" }) : t("identity_why")}
          </DialogDescription>
        </DialogHeader>
        {sent && (
          <OtpCodeInput
            value={code}
            onChange={(value) => {
              setCode(value);
              if (value.length === 6 && !busy) void check(value);
            }}
            disabled={busy}
            invalid={problem === "identity_wrong"}
            label={t("identity_title")}
          />
        )}
        <p role="alert" className="font-semibold text-destructive empty:hidden">
          {problem && t(problem)}
        </p>
        <Button
          type="button"
          variant={sent ? "outline" : "lime"}
          size="lg"
          className="w-full"
          disabled={busy || (sent && wait > 0)}
          onClick={() => void send()}
        >
          {busy ? <Loader className="animate-spin" /> : <Mail />}
          {!sent
            ? t("identity_send")
            : wait > 0
              ? t("identity_again_in", { v1: wait })
              : t("identity_again")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
