import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";

import { dirFor, type Lang } from "@/lib/i18n";

/** What the coloured strip says before a word is read: done, wait, or stop. */
type Tone = "good" | "wait" | "stop" | "plain";

const STRIP: Record<Tone, string> = {
  good: "#c5e938",
  wait: "#ffd24a",
  stop: "#e5484d",
  plain: "#ff7bd5",
};

export type MessageProps = {
  lang: Lang;
  tone: Tone;
  heading: string;
  body: string;
  footer: string;
  /** A one-time code: only `CodeEmail` shows it, on its own line so phones can offer to copy it. */
  code?: string;
  /** Appointment day and time. */
  when?: { date: string; time: string };
  /** Free text from a person, e.g. why a salon was not approved. */
  quote?: string;
  cta?: string;
  ctaUrl?: string;
  note?: string;
};

/**
 * The one Dallty email. Every message uses it, so they all look like the app.
 * No images: many inboxes block them, and a code has to be readable at once.
 */
export function MessageEmail(p: MessageProps) {
  const start = dirFor(p.lang) === "rtl" ? ("right" as const) : ("left" as const);
  return (
    <Html lang={p.lang} dir={dirFor(p.lang)}>
      <Head>
        <meta name="color-scheme" content="light" />
      </Head>
      <Preview>{p.body}</Preview>
      <Body style={{ backgroundColor: "#f3f4ef", fontFamily: FONT, margin: 0, padding: "24px 0" }}>
        <Container style={{ maxWidth: "480px", margin: "0 auto", padding: "0 12px" }}>
          <Section
            style={{
              backgroundColor: "#0e5a43",
              borderRadius: "24px 24px 0 0",
              padding: "20px 28px",
            }}
          >
            <Text
              dir="ltr"
              style={{
                color: "#ffffff",
                fontSize: "26px",
                lineHeight: "32px",
                fontWeight: 800,
                letterSpacing: "-0.03em",
                margin: 0,
                textAlign: start,
              }}
            >
              Dallty<span style={{ color: "#ff7bd5" }}>.</span>
            </Text>
          </Section>
          <Section
            style={{
              backgroundColor: STRIP[p.tone],
              height: "6px",
              lineHeight: "6px",
              fontSize: 0,
            }}
          >
            &nbsp;
          </Section>
          <Section
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "0 0 24px 24px",
              padding: "28px 28px 32px",
              textAlign: start,
            }}
          >
            <Heading
              as="h1"
              style={{ color: INK, fontSize: "24px", lineHeight: "32px", margin: "0 0 8px" }}
            >
              {p.heading}
            </Heading>
            <Text style={{ color: SOFT, fontSize: "16px", lineHeight: "26px", margin: 0 }}>
              {p.body}
            </Text>

            {p.when && (
              <Section
                style={{ backgroundColor: "#ffe6f7", borderRadius: "16px", margin: "24px 0 0" }}
              >
                <Row>
                  <Column style={{ padding: "16px 20px" }}>
                    <Text style={{ color: INK, fontSize: "18px", fontWeight: 700, margin: 0 }}>
                      {p.when.date}
                    </Text>
                    <Text
                      style={{ color: INK, fontSize: "28px", fontWeight: 800, margin: "4px 0" }}
                    >
                      {p.when.time}
                    </Text>
                  </Column>
                </Row>
              </Section>
            )}

            {p.quote && (
              <Text
                style={{
                  backgroundColor: "#f3f4ef",
                  borderRadius: "16px",
                  color: INK,
                  fontSize: "16px",
                  lineHeight: "24px",
                  margin: "20px 0 0",
                  padding: "16px 20px",
                  whiteSpace: "pre-line",
                }}
              >
                {p.quote}
              </Text>
            )}

            {p.ctaUrl && p.cta && (
              <Button
                href={p.ctaUrl}
                style={{
                  backgroundColor: "#c5e938",
                  borderRadius: "16px",
                  boxSizing: "border-box",
                  color: "#10231c",
                  display: "block",
                  fontSize: "17px",
                  fontWeight: 700,
                  margin: "24px 0 0",
                  padding: "16px 20px",
                  textAlign: "center",
                  width: "100%",
                }}
              >
                {p.cta}
              </Button>
            )}

            {p.note && (
              <Text
                style={{ color: SOFT, fontSize: "14px", lineHeight: "22px", margin: "24px 0 0" }}
              >
                {p.note}
              </Text>
            )}
          </Section>
          <Text style={{ color: SOFT, fontSize: "13px", margin: "16px 0", textAlign: "center" }}>
            {p.footer}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

/**
 * The sign-in code, written like a note from a person: no banner, no colours, no button, no
 * link, no footer. Those are what Gmail reads as advertising and files under Promotions.
 */
export function CodeEmail(p: MessageProps) {
  const text = { color: "#202124", fontSize: "16px", lineHeight: "24px", margin: "0 0 16px" };
  return (
    <Html lang={p.lang} dir={dirFor(p.lang)}>
      <Head />
      <Body style={{ backgroundColor: "#ffffff", fontFamily: FONT, margin: 0, padding: "16px" }}>
        <Text style={text}>{p.body}</Text>
        <Text dir="ltr" style={{ ...text, fontSize: "32px", lineHeight: "40px", fontWeight: 700 }}>
          {p.code}
        </Text>
        <Text style={text}>{p.note}</Text>
        <Text style={text}>Dallty</Text>
      </Body>
    </Html>
  );
}

const FONT = "Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif";
const INK = "#1a1f1c";
const SOFT = "#565d58";
