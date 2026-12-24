/** The last resort, when the site itself could not start: plain HTML, nothing to load. */
const WORDS = {
  en: {
    title: "This page didn't load",
    text: "Something went wrong on our side. Try again in a moment.",
    again: "Try again",
    home: "Home",
  },
  fr: {
    title: "La page ne s'est pas ouverte",
    text: "Un problème est survenu de notre côté. Réessayez dans un instant.",
    again: "Réessayer",
    home: "Accueil",
  },
  ar: {
    title: "تعذّر فتح الصفحة",
    text: "حدثت مشكلة من جهتنا. حاول مرة أخرى بعد قليل.",
    again: "حاول مرة أخرى",
    home: "الصفحة الرئيسية",
  },
};

function langOf(request: Request): keyof typeof WORDS {
  const asked =
    /[?&]lang=(en|fr|ar)\b/.exec(request.url) ??
    /\bdallty_lang=(en|fr|ar)\b/.exec(request.headers.get("cookie") ?? "") ??
    /\b(en|fr|ar)\b/.exec(request.headers.get("accept-language") ?? "");
  return (asked?.[1] as keyof typeof WORDS | undefined) ?? "ar";
}

export function renderErrorPage(request: Request): string {
  const lang = langOf(request);
  const t = WORDS[lang];
  return `<!doctype html>
<html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}">
  <head>
    <meta charset="utf-8" />
    <title>${t.title}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 18px/1.5 system-ui, -apple-system, sans-serif; background: #fdfefc; color: #0b1512; display: grid; place-items: center; min-height: 100dvh; margin: 0; padding: 1.5rem; box-sizing: border-box; }
      main { max-width: 26rem; width: 100%; text-align: center; }
      h1 { font-size: 1.75rem; line-height: 1.2; margin: 0 0 0.5rem; }
      p { margin: 0 0 1.75rem; }
      .actions { display: grid; gap: 0.75rem; }
      a, button { min-height: 3.5rem; display: grid; place-items: center; border-radius: 1rem; font: inherit; font-weight: 600; cursor: pointer; text-decoration: none; border: 1px solid #d9ddd6; background: #fff; color: inherit; }
      button { background: #0f5c43; border-color: #0f5c43; color: #fff; }
    </style>
  </head>
  <body>
    <main>
      <h1>${t.title}</h1>
      <p>${t.text}</p>
      <div class="actions">
        <button onclick="location.reload()">${t.again}</button>
        <a href="/">${t.home}</a>
      </div>
    </main>
  </body>
</html>`;
}
