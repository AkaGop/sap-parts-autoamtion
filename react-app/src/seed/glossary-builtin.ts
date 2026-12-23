/**
 * Glossary terms built into the Python de_translator (SEED_GLOSSARY) that are not in Glossary_EN_DE.xlsx.
 * The Python tool always uses them; the app has no hidden list, so they are added to the glossary as normal
 * rows (source seed, note "built-in (Python tool)") and can be edited like any other term (decision 55).
 * Plus terms added in the app for German supplier texts (Stepan quote, M3.3).
 */
export const BUILTIN_TERMS: [string, string][] = [
  ["timing pulley", "Zahnriemenscheibe"],
  ["circuit protector", "Geräteschutzschalter"],
  ["ball screw", "Kugelgewindetrieb"],
  ["cam follower", "Kurvenrolle"],
  ["roller follower", "Stützrolle"],
  ["stepping motor", "Schrittmotor"],
  ["2 phase stepping motor", "2-Phasen-Schrittmotor"],
  ["servo amplifier", "Servoverstärker"],
  ["angular bearing", "Schrägkugellager"],
  ["planetary gear reducer", "Planetengetriebe"],
  ["reducer", "Getriebe"],
  ["speed reducer", "Getriebe"],
  ["spur gears", "Stirnräder"],
  ["spur gear", "Stirnrad"],
  ["rack and pinion", "Zahnstange mit Ritzel"],
  ["belt clamp", "Riemenklemme"],
  ["slide rail", "Laufschiene"],
  ["lm guide", "Linearführung"],
  ["door switch", "Türschalter"],
  ["laser sensor", "Lasersensor"],
  ["fiber sensor", "Lichtleitersensor"],
  ["amplifier", "Verstärker"],
  ["inverter", "Frequenzumrichter"],
  ["brake", "Bremse"],
  ["resistor", "Widerstand"],
  ["noise filter", "Entstörfilter"],
  ["surge protector", "Überspannungsschutz"],
  ["solid state relay", "Halbleiterrelais"],
  ["charger", "Ladegerät"],
  ["handy scanner", "Handscanner"],
  ["collar", "Stellring"],
  ["caster", "Lenkrolle"],
  ["hepa filter", "HEPA-Filter"],
  ["tranceformer", "Transformator"],
  ["converter", "Wandler"],
  ["driver", "Treiber"],
  ["indicator", "Anzeige"],
  ["center guide", "Mittelführung"],
  ["centre guide", "Mittelführung"],
  ["actuator bracket", "Antriebshalter"],
  ["frame support bracket", "Rahmenstützhalter"],
  ["frame joint bracket", "Rahmenverbindungshalter"],
  ["actuator", "Antrieb"],
  ["joint", "Verbindung"],
  ["side frame", "Seitenrahmen"],
  ["side cover", "Seitenabdeckung"],
];

export const APP_TERMS: [string, string][] = [
  ["male elbow", "Einschraubwinkel"],
  ["swivel", "schwenkbar"],
  ["push-in fitting", "Steckverschraubung"],
  ["thread", "Gewinde"],
  ["sealed", "abgedichtet"],
];

export const BUILTIN_NOTE = "built-in (Python tool)";
export const APP_NOTE = "added in the app (supplier texts)";

/** The Excel glossary plus the built-in and app terms that it does not have yet. */
export function withBuiltinTerms<T extends { en: string; source: unknown }>(rows: T[]): T[] {
  const have = new Set(rows.filter((r) => r.source !== "learned").map((r) => r.en.trim().toLowerCase()));
  const extra = [
    ...BUILTIN_TERMS.map(([en, de]) => ({ en, de, note: BUILTIN_NOTE })),
    ...APP_TERMS.map(([en, de]) => ({ en, de, note: APP_NOTE })),
  ]
    .filter((r) => !have.has(r.en))
    .map((r) => ({ ...r, source: "seed", sap_matnr: null }) as unknown as T);
  return [...rows, ...extra];
}
