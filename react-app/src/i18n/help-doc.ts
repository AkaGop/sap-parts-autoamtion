/** docs/HOW_TO_USE.md from the help topics (M6.3): `npm run docs`; tests/unit/help.test.ts keeps it up to date. */
import { HELP_INTRO, HELP_TOPICS } from "./help.en";

export function buildHowToUse(): string {
  const out = [
    "# How to use SAP Parts Automation",
    "",
    "<!-- Generated from react-app/src/i18n/help.en.ts by `npm run docs` - edit the topics there. -->",
    "",
    HELP_INTRO,
    "",
    "The same text is in the app under **Help** (the ? button in the top bar opens the topic of the page you are on).",
    "Admins: see also [ADMIN_GUIDE.md](ADMIN_GUIDE.md).",
    "",
    "## Contents",
    "",
    ...HELP_TOPICS.map((h) => `- [${h.title}](#${h.id}) - ${h.summary}`),
    "",
  ];
  for (const h of HELP_TOPICS) {
    out.push(`<a id="${h.id}"></a>`, "", `## ${h.title}`, "", `_${h.summary}_`, "");
    h.steps.forEach((s, i) => out.push(`${i + 1}. ${s}`));
    out.push("");
    if (h.tips?.length) {
      out.push("**Good to know**", "");
      for (const s of h.tips) out.push(`- ${s}`);
      out.push("");
    }
  }
  return out.join("\n");
}
