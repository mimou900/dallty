import { BUSINESS_TYPES, businessTypeFor } from "@/features/business/business-schema";

/**
 * The usual services of a salon, to choose instead of typing. Each knows its type and how long
 * it takes. The names are in this file and not in the translations, because someone may type
 * in one language and use the site in another.
 */
export type ServiceName = {
  fr: string;
  en: string;
  ar: string;
  category: string;
  minutes: number;
};

const names = (category: string, rows: [string, string, string, number][]): ServiceName[] =>
  rows.map(([fr, en, ar, minutes]) => ({ fr, en, ar, category, minutes }));

/** In each type, the most asked for first. */
const ALL: ServiceName[] = [
  ...names("barber", [
    ["Coupe homme", "Men's haircut", "قص شعر رجالي", 30],
    ["Barbe", "Beard trim", "تشذيب اللحية", 20],
    ["Coupe + barbe", "Haircut + beard", "قص شعر + لحية", 45],
    ["Dégradé", "Fade", "قصة متدرجة", 30],
    ["Coupe enfant", "Child's haircut", "قص شعر الأطفال", 20],
    ["Rasage traditionnel", "Hot towel shave", "حلاقة تقليدية", 30],
    ["Contours", "Line-up", "تحديد", 15],
    ["Soin du visage homme", "Men's facial", "عناية بالوجه للرجال", 30],
    ["Coloration barbe", "Beard colour", "صبغ اللحية", 30],
  ]),
  ...names("hair", [
    ["Coupe femme", "Women's haircut", "قص شعر نسائي", 45],
    ["Brushing", "Blow-dry", "سشوار", 45],
    ["Coloration", "Colour", "صبغة", 120],
    ["Balayage", "Balayage", "بالياج", 180],
    ["Mèches", "Highlights", "خصلات", 150],
    ["Lissage kératine", "Keratin treatment", "كيراتين", 180],
    ["Lissage protéine", "Protein treatment", "بروتين", 180],
    ["Soin des cheveux", "Hair treatment", "علاج الشعر", 45],
    ["Chignon", "Updo", "شينيون", 60],
    ["Coiffure mariée", "Bridal hair", "تسريحة عروس", 120],
    ["Extensions", "Hair extensions", "وصلات الشعر", 180],
    ["Botox capillaire", "Hair botox", "بوتوكس الشعر", 120],
    ["Tresses", "Braids", "ضفائر", 90],
  ]),
  ...names("nails", [
    ["Manucure", "Manicure", "مانيكير", 45],
    ["Vernis semi-permanent", "Gel polish", "طلاء شبه دائم", 45],
    ["Pédicure", "Pedicure", "باديكير", 45],
    ["Pose gel", "Gel nails", "أظافر جل", 90],
    ["Pose capsules", "Nail tips", "تركيب أظافر", 90],
    ["Remplissage", "Infill", "إعادة تعبئة", 60],
    ["Manucure russe", "Russian manicure", "مانيكير روسي", 75],
    ["Dépose", "Removal", "إزالة الطلاء", 30],
    ["Nail art", "Nail art", "رسم على الأظافر", 30],
  ]),
  ...names("facial", [
    ["Nettoyage de peau", "Deep cleansing facial", "تنظيف البشرة", 60],
    ["Hydrafacial", "Hydrafacial", "هيدرافيشل", 60],
    ["Soin hydratant", "Hydrating facial", "ترطيب البشرة", 45],
    ["Soin anti-âge", "Anti-ageing facial", "عناية ضد التجاعيد", 60],
    ["Peeling", "Peel", "تقشير", 45],
    ["Microneedling", "Microneedling", "ميكرونيدلينغ", 60],
    ["Dermaplaning", "Dermaplaning", "ديرمابلانينغ", 45],
  ]),
  ...names("makeup", [
    ["Maquillage", "Makeup", "مكياج", 60],
    ["Maquillage mariée", "Bridal makeup", "مكياج عروس", 90],
    ["Extensions de cils", "Lash extensions", "تركيب رموش", 90],
    ["Rehaussement de cils", "Lash lift", "رفع الرموش", 60],
    ["Restructuration des sourcils", "Brow shaping", "تحديد الحواجب", 20],
    ["Brow lift", "Brow lamination", "رفع الحواجب", 45],
    ["Microblading", "Microblading", "ميكروبليدينغ", 120],
    ["Maquillage permanent des lèvres", "Lip blush", "توريد الشفاه", 120],
  ]),
  ...names("waxing", [
    ["Épilation visage", "Face waxing", "إزالة شعر الوجه", 20],
    ["Épilation jambes complètes", "Full leg wax", "إزالة شعر الساقين", 45],
    ["Épilation demi-jambes", "Half leg wax", "إزالة شعر نصف الساق", 30],
    ["Épilation bras", "Arm wax", "إزالة شعر الذراعين", 30],
    ["Épilation aisselles", "Underarm wax", "إزالة شعر الإبطين", 15],
    ["Épilation maillot", "Bikini wax", "إزالة شعر البيكيني", 30],
    ["Épilation corps complet", "Full body wax", "إزالة شعر الجسم كامل", 90],
  ]),
  ...names("laser", [
    ["Laser corps complet", "Full body laser", "ليزر الجسم كامل", 90],
    ["Laser visage", "Face laser", "ليزر الوجه", 20],
    ["Laser jambes", "Leg laser", "ليزر الساقين", 45],
    ["Laser aisselles", "Underarm laser", "ليزر الإبطين", 15],
    ["Laser maillot", "Bikini laser", "ليزر البيكيني", 30],
    ["Laser bras", "Arm laser", "ليزر الذراعين", 30],
  ]),
  ...names("massage", [
    ["Massage relaxant", "Relaxing massage", "مساج استرخاء", 60],
    ["Massage suédois", "Swedish massage", "مساج سويدي", 60],
    ["Massage sportif", "Sports massage", "مساج رياضي", 60],
    ["Massage aux pierres chaudes", "Hot stone massage", "مساج بالأحجار الساخنة", 75],
    ["Massage du dos", "Back massage", "مساج الظهر", 30],
    ["Drainage lymphatique", "Lymphatic drainage", "تصريف لمفاوي", 60],
    ["Réflexologie", "Reflexology", "ريفلكسولوجي", 45],
  ]),
  ...names("spa", [
    ["Hammam", "Hammam", "حمام", 60],
    ["Hammam + gommage", "Hammam + scrub", "حمام + تقشير", 90],
    ["Gommage du corps", "Body scrub", "تقشير الجسم", 45],
    ["Enveloppement", "Body wrap", "لف الجسم", 60],
    ["Sauna", "Sauna", "ساونا", 30],
    ["Jacuzzi", "Jacuzzi", "جاكوزي", 45],
    ["Journée spa", "Spa day", "يوم سبا", 180],
  ]),
];

const TYPES_OF: Record<(typeof BUSINESS_TYPES)[number], string[]> = {
  Barbershop: ["barber"],
  "Hair studio": ["hair"],
  "Nail studio": ["nails"],
  "Makeup studio": ["makeup"],
  "Spa & wellness": ["massage", "spa", "facial"],
  "Skin clinic": ["facial", "laser", "waxing"],
  "Beauty salon": ["hair", "nails", "facial", "makeup", "waxing"],
  Other: ["hair", "barber", "nails", "facial", "makeup"],
};

const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[إأآ]/g, "ا").trim();

/** What this salon does, most likely first: what it says it is, then what it already sells. */
export function serviceTypes(
  salon: { business_type?: string | null; categories?: string[] | null },
  existing: { category: string }[],
): string[] {
  const kinds = salon.categories?.length
    ? salon.categories.map(businessTypeFor)
    : [BUSINESS_TYPES.find((type) => type === salon.business_type) ?? "Other"];
  return [
    ...new Set([...kinds.flatMap((kind) => TYPES_OF[kind]), ...existing.map((s) => s.category)]),
  ];
}

/**
 * Names to offer under the name field. Nothing typed: the usual ones of this salon, one type
 * after the other. Something typed: what matches in any language, this salon's types first.
 */
export function suggestServices(
  typed: string,
  types: string[],
  existing: { name: string }[],
  count = 8,
): ServiceName[] {
  const taken = new Set(existing.map((s) => plain(s.name)));
  const free = ALL.filter((s) => ![s.fr, s.en, s.ar].some((name) => taken.has(plain(name))));
  const text = plain(typed);

  if (!text) {
    const queues = types.map((type) => free.filter((s) => s.category === type));
    const mixed: ServiceName[] = [];
    for (let i = 0; mixed.length < count && queues.some((q) => q.length > i); i++)
      mixed.push(...queues.flatMap((q) => q[i] ?? []));
    return mixed.slice(0, count);
  }

  /** 0: the name starts so. 1: one of its words does. 2: no match. */
  const match = (s: ServiceName) =>
    Math.min(
      ...[s.fr, s.en, s.ar].map(plain).map((name) => {
        if (name.startsWith(text)) return 0;
        return ` ${name}`.includes(` ${text}`) ? 1 : 2;
      }),
    );
  // The name is already written in full: nothing left to suggest.
  if (ALL.some((s) => [s.fr, s.en, s.ar].some((name) => plain(name) === text))) return [];
  const place = (s: ServiceName) => {
    const at = types.indexOf(s.category);
    return at < 0 ? types.length : at;
  };
  return free
    .map((s) => ({ s, score: match(s), place: place(s) }))
    .filter((x) => x.score < 2)
    .sort((a, b) => a.score - b.score || a.place - b.place)
    .slice(0, count)
    .map((x) => x.s);
}
