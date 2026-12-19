import { jsPDF } from "jspdf";
import type { AppLocale } from "@/i18n";

// ---------------------------------------------------------------------------
// Daten, die der Schueler im Dialog eingibt. Die Haeuser werden im Vertrag
// durch die Platzhalter <...> des Mustervertrags ersetzt.
// ---------------------------------------------------------------------------
export interface ContractFields {
  firstName: string;
  lastName: string;
  address: string;
  subject: string;
  goal: string;
  institution: string;
  date: string;
  price: number;
}

// Welches Lernpaket der Vertrag betrifft.
export type ContractPackage = "allOrNothing" | "fourHourBonus";

// Eine Zeile des Vertrags. Der Text darf **fett** enthalten (Markdown-Stil),
// die Ausgabefunktionen wandeln das in fette Schrift um.
export interface ContractBlock {
  kind: "title" | "heading" | "para" | "item" | "sig";
  text: string;
}

// Schriftgroessen (Mustervertrag 3): Titel 18 pt, Ueberschriften 16.5 pt,
// Fliesstext 12 pt. Der Zeilenabstand ist immer grosszuegig (>= 1.5 Zeilen),
// damit keine Zeile die naechste ueberlappt.
const FS_TITLE = 18;
const FS_HEADING = 16.5;
const FS_BODY = 12;

// ---------------------------------------------------------------------------
// Sprachen: erkennt, ob ein Fach eine Sprache ist (fuer den guenstigeren Preis).
// Die Namen werden in allen Sprachen der Website erkannt, Gross-/Kleinschreibung
// und Akzente spielen keine Rolle.
// ---------------------------------------------------------------------------
const LANGUAGE_TERMS = [
  "franc",
  "franz",
  "french",
  "francais",
  "engl",
  "angl",
  "english",
  "spanisch",
  "spanish",
  "espan",
  "espagn",
  "ital",
  "italien",
  "italiano",
  "deutsch",
  "german",
  "allemand",
  "tedesco",
  "aleman",
  "latein",
  "latin",
];

function ohneAkzente(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function isALangue(fach: string): boolean {
  const f = ohneAkzente(fach);
  return LANGUAGE_TERMS.some((term) => f.includes(term));
}

// ---------------------------------------------------------------------------
// Preisberechnung (Alles-oder-Nichts-Paket):
//   Preis = (w * (3 * h) + (r * m)) * f * lg
//   w = Wochen bis zur Pruefung (Gleitkommazahl), m = w/4 (Monate)
//   h = Stundenhonorar (30 Euro), r = Risikobetrag pro Monat (100 Euro)
//   f  = Fachfaktor: 1/2 wenn das Fach eine Sprache ist, sonst 1
//   lg = Unterrichtssprachenfaktor: 1 bei Unterricht auf Deutsch oder
//        Englisch, sonst 5/6
// Die Formel geht von 3 Nachhilfestunden a 60 min pro Woche aus - eine grobe
// Richtlinie, nicht fix.
// ---------------------------------------------------------------------------
export type TeachingLanguage = AppLocale;

export function teachingLanguageFactor(language: TeachingLanguage): number {
  return language === "de" || language === "en" ? 1 : 5 / 6;
}

export function subjectFactor(subject: string): number {
  return isALangue(subject) ? 1 / 2 : 1;
}

export interface PriceResult {
  weeks: number;
  months: number;
  factorF: number;
  factorLG: number;
  price: number;
}

export function weeksUntilExam(
  examDate: string,
  today: Date = new Date()
): number {
  if (!examDate) return 0;
  const exam = new Date(examDate + "T00:00:00");
  if (Number.isNaN(exam.getTime())) return 0;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diffMs = exam.getTime() - start.getTime();
  return Math.max(0, diffMs / (7 * 24 * 60 * 60 * 1000));
}

export function computePrice(
  subject: string,
  examDate: string,
  teachingLanguage: TeachingLanguage = "de",
  today: Date = new Date()
): PriceResult {
  const weeks = weeksUntilExam(examDate, today);
  const months = weeks / 4;
  const factorF = subjectFactor(subject);
  const factorLG = teachingLanguageFactor(teachingLanguage);
  const h = 30;
  const r = 100;
  const price = Math.round((weeks * (3 * h) + r * months) * factorF * factorLG);
  return { weeks, months, factorF, factorLG, price };
}

// ---------------------------------------------------------------------------
// Preis des 4-Stunden-Lernpakets mit Bonus:
//   Preis = 4 * (30 + 3) = 4 * 33 = 132 Euro
//   Rueckzahlung bei nicht erreichtem Ziel = 4 * 6 = 24 Euro
// Die Fach- und Unterrichtssprachenfaktoren gelten hier bewusst nicht.
// ---------------------------------------------------------------------------
export const FOUR_HOUR_LESSONS = 4;
export const FOUR_HOUR_HOURLY_RATE = 33;
export const FOUR_HOUR_REFUND_PER_LESSON = 6;

export interface FourHourPriceResult {
  lessons: number;
  hourlyRate: number;
  price: number;
  refundPerLesson: number;
  refundTotal: number;
  priceIfGoalMissed: number;
}

export function computeFourHourPrice(): FourHourPriceResult {
  const lessons = FOUR_HOUR_LESSONS;
  const hourlyRate = FOUR_HOUR_HOURLY_RATE;
  const refundPerLesson = FOUR_HOUR_REFUND_PER_LESSON;
  const price = lessons * hourlyRate;
  const refundTotal = lessons * refundPerLesson;
  return {
    lessons,
    hourlyRate,
    price,
    refundPerLesson,
    refundTotal,
    priceIfGoalMissed: price - refundTotal,
  };
}

// ---------------------------------------------------------------------------
// Vertragstexte in allen Sprachen - orientiert am formatierten Mustervertrag 3.
// Fett wird gelassen, was im Mustervertrag fett ist (Platzhalter und die
// Felder der Unterschriften), **...** kennzeichnet Fettschrift.
// ---------------------------------------------------------------------------
const EURO = (n: number): string => `${n} €`;

type Builder = (f: ContractFields) => ContractBlock[];

const BLANK = "__".repeat(13);
const BLANK_ADRESSE = "__".repeat(28);
const BLANK_SIGN = "__".repeat(22);

function sigSchueler(f: ContractFields): ContractBlock[] {
  return [
    { kind: "sig", text: `**Vorname:** ${f.firstName.trim() || BLANK}` },
    { kind: "sig", text: `**Nachname:** ${f.lastName.trim() || BLANK}` },
    { kind: "sig", text: `**Adresse:** ${f.address.trim() || BLANK_ADRESSE}` },
  ];
}

interface RefundContent {
  heading: string;
  lead: string;
  memoryFull: string;
  memoryShort: string;
  equivalent: string;
  deadline: string;
  deadlineItem: (memoryShort: string) => string;
  intro: {
    allOrNothing: (goal: string, memoryFull: string, deadline: string) => string;
    fourHourBonus: (goal: string, memoryFull: string, deadline: string) => string;
  };
  items: (goal: string, memoryFull: string, memoryShort: string, equivalent: string) => string[];
  allOrNothingOwnEffortHeading: string;
  allOrNothingOwnEffortParas: string[];
  allOrNothingEvidenceHeading: string;
}

const REFUND_CONTENT: Record<AppLocale, RefundContent> = {
  de: {
    heading: "2. Rückzahlung",
    lead: "Insbesondere ist das Geld fällig und wird nicht zurückgezahlt, wenn:",
    memoryFull:
      "ein Gedächtnisprotokoll der Prüfungsaufgaben und deine Einschätzung, was bei der Vorbereitung und in der Prüfung schiefgelaufen ist",
    memoryShort: "Gedächtnisprotokoll",
    equivalent: "oder auf dem gleichwertigen Nachweis",
    deadline: " innerhalb eines Monats (30 Tage) nach der Einsicht",
    deadlineItem: (memoryShort) =>
      `du lieferst die Bilder von der Einsicht oder dein ${memoryShort} nicht innerhalb eines Monats (30 Tage) nach der Einsicht;`,
    intro: {
      allOrNothing: (goal, memoryFull, deadline) =>
        `Nur in einem einzigen Fall bin ich verpflichtet, dir das ganze Geld zurückzuzahlen: Du zeigst mir ` +
        `Bilder der korrigierten Prüfung mit dem nicht erreichten Ziel (**${goal}**) aus der Einsicht${deadline}. ` +
        `Falls in der Einsicht keine Fotografien erlaubt sind, kannst du mir auch einen anderen Nachweis, ` +
        `dass du nicht bestanden hast, sowie ${memoryFull} schicken.`,
      fourHourBonus: (goal, memoryFull, deadline) =>
        `Ich erstatte dir 6 Euro pro Stunde nur in dem folgenden Fall zurück: Du zeigst mir Bilder der ` +
        `korrigierten Prüfung mit dem nicht erreichten Ziel (**${goal}**) aus der Einsicht${deadline}. Falls in der ` +
        `Einsicht keine Fotografien erlaubt sind, kannst du mir auch einen anderen Nachweis, dass du ` +
        `nicht bestanden hast, sowie ${memoryFull} schicken.`,
    },
    items: (goal, memoryFull, memoryShort, equivalent) => [
      "du aus irgendeinem Grund (Krankheit etc.) nicht zur Prüfung antrittst;",
      `du die Prüfung schreibst, dein Ziel (**${goal}**) nicht erreichst und dann weder Bilder von der ` +
        `Einsicht lieferst noch mir ${memoryFull} schickst;`,
      `auf den Bildern der korrigierten Prüfung ${equivalent} das Datum, der Name, die Note oder die ` +
        `Schule/Hochschule/Universität nicht sichtbar sind, sodass es sich um eine andere Prüfung ` +
        `handeln könnte;`,
      `die Bilder von der Einsicht oder dein ${memoryShort} nicht zeigen, dass du versucht hast, die ` +
        `Aufgaben zu lösen (d. h. es ist nicht möglich, sich krank zur Prüfung zu schleppen, nur den ` +
        `Namen darauf zu schreiben und dann Bilder leerer Seiten zu schicken).`,
    ],
    allOrNothingOwnEffortHeading: "2.2. Nachweis des eigenen Aufwandes",
    allOrNothingOwnEffortParas: [
      "Im Extremfall, wenn ich bei dir weder einen Lernfortschritt noch viel eigenen Aufwand wahrnehme und deine Bestehenswahrscheinlichkeit sehr, sehr niedrig einschätze, kann ich dir nach einer Nachhilfestunde Übungen zum Selbstlösen geben.",
      "Nach einem Treffen kann ich dir jederzeit Übungen geben, die du selbst löst. Wenn du diese Übungen nicht selbst löst, bekommst du am Ende weder das Geld zurück noch eine weitere Nachhilfestunde.",
      "Die Übungen müssen Quiz-Übungen mit Lösungen von meiner Website sein und ich muss sie selbst in 15 Minuten lösen können (also leichte Übungen, die man auswendig lernen kann).",
    ],
    allOrNothingEvidenceHeading: "2.1. Bilder von der Einsicht oder ein Gedächtnisprotokoll",
  },
  en: {
    heading: "2. Refund",
    lead: "In particular, the money is due and will not be refunded if:",
    memoryFull:
      "a written record from memory of the exam questions and your view of what went wrong in our preparation and during the exam",
    memoryShort: "written record from memory",
    equivalent: "(or the equivalent proof)",
    deadline: " within one month (30 days) after the inspection took place",
    deadlineItem: (memoryShort) =>
      `you don't provide the pictures from the inspection or your ${memoryShort} within one month (30 days) after the inspection took place;`,
    intro: {
      allOrNothing: (goal, memoryFull, deadline) =>
        `Only in one single case am I obliged to refund the whole amount: you show me pictures of the ` +
        `corrected exam with the goal not reached (**${goal}**) from the exam inspection${deadline}. Should taking ` +
        `pictures in the inspection not be allowed, you can also send me another proof that you didn't ` +
        `pass and ${memoryFull}.`,
      fourHourBonus: (goal, memoryFull, deadline) =>
        `I will refund 6 euros per lesson only in the following case: you show me pictures of the ` +
        `corrected exam with the goal not reached (**${goal}**) from the exam inspection${deadline}. Should taking ` +
        `pictures in the inspection not be allowed, you can also send me another proof that you didn't ` +
        `pass and ${memoryFull}.`,
    },
    items: (goal, memoryFull, memoryShort, equivalent) => [
      "you do not sit the exam for any reason (illness, etc.);",
      `you sit the exam, do not reach your goal (**${goal}**) and then neither provide pictures from ` +
        `the inspection nor send me ${memoryFull};`,
      `the date, the name, the grade or the school/college/university are not visible on the pictures ` +
        `of the corrected exam ${equivalent}, so that it could be a different exam;`,
      `the pictures from the inspection or your ${memoryShort} do not show that you tried to solve the ` +
        `tasks (that is, it is not possible to drag yourself to the exam while ill, only write your name ` +
        `on it and then send pictures of blank pages).`,
    ],
    allOrNothingOwnEffortHeading: "2.2. Proof of own effort",
    allOrNothingOwnEffortParas: [
      "In extreme cases, if I notice neither any progress in your learning nor much effort on your part and I assess your chances of passing as very, very low, I can give you exercises to solve yourself after a tutoring session.",
      "After a meeting, I can always give you exercises to solve yourself. If you don't solve these exercises yourself, you will neither get the money back in the end nor receive another private tuition session.",
      "The exercises must be quiz exercises with solutions from my website and I need to be able to solve them myself in 15 minutes (so easy exercises that can be learned by heart).",
    ],
    allOrNothingEvidenceHeading: "2.1. Pictures from the exam inspection or a memory record",
  },
  fr: {
    heading: "2. Remboursement",
    lead: "En particulier, l'argent est dû et ne sera pas remboursé si :",
    memoryFull:
      "un compte rendu des exercices de l'examen rédigé de mémoire et ton avis sur ce qui a mal tourné dans notre préparation et pendant l'examen",
    memoryShort: "ton compte rendu rédigé de mémoire",
    equivalent: "(ou la preuve équivalente)",
    deadline: " dans un délai d'un mois (30 jours) après la consultation des copies",
    deadlineItem: (memoryShort) =>
      `tu ne fournis pas les photos de la consultation ou ${memoryShort} dans un délai d'un mois (30 jours) après la consultation des copies ;`,
    intro: {
      allOrNothing: (goal, memoryFull, deadline) =>
        `Dans un seul cas je suis obligé de rembourser la totalité du montant : tu me montres les photos ` +
        `de la copie corrigée avec l'objectif non atteint (**${goal}**) prises lors de la consultation ` +
        `des copies${deadline}. Si la prise de photos n'est pas autorisée lors de la consultation, tu peux aussi ` +
        `m'envoyer une autre preuve que tu n'as pas réussi ainsi que ${memoryFull}.`,
      fourHourBonus: (goal, memoryFull, deadline) =>
        `Je ne rembourse 6 euros par cours que dans le cas suivant : tu me montres les photos de la ` +
        `copie corrigée avec l'objectif non atteint (**${goal}**) prises lors de la consultation des ` +
        `copies${deadline}. Si la prise de photos n'est pas autorisée lors de la consultation, tu peux aussi ` +
        `m'envoyer une autre preuve que tu n'as pas réussi ainsi que ${memoryFull}.`,
    },
    items: (goal, memoryFull, memoryShort, equivalent) => [
      "tu ne te présentes pas à l'examen pour une raison quelconque (maladie, etc.) ;",
      `tu passes l'examen, tu n'atteins pas ton objectif (**${goal}**) et tu ne fournis ensuite ni ` +
        `photos de la consultation ni ${memoryFull};`,
      `la date, le nom, la note ou l'école/collège/université ne sont pas visibles sur les photos de la ` +
        `copie corrigée ${equivalent}, de sorte qu'il pourrait s'agir d'un autre examen ;`,
      `les photos de la consultation ou ${memoryShort} ne montrent pas que tu as essayé de résoudre les ` +
        `exercices (c'est-à-dire qu'il n'est pas possible de se traîner malade à l'examen, d'y écrire ` +
        `seulement son nom et d'envoyer ensuite les photos des pages blanches).`,
    ],
    allOrNothingOwnEffortHeading: "2.2. Preuve de l'effort personnel",
    allOrNothingOwnEffortParas: [
      "Dans un cas extrême, si je ne constate chez toi ni progrès dans l'apprentissage ni beaucoup d'efforts personnels et si j'estime tes chances de réussite très, très faibles, je peux te donner des exercices à résoudre toi-même après une séance de cours.",
      "Après une séance, je peux toujours te donner des exercices à résoudre toi-même. Si tu ne résous pas ces exercices toi-même, tu ne récupéreras ni l'argent à la fin ni une autre séance de cours particuliers.",
      "Les exercices doivent être des exercices de type quiz avec des solutions sur mon site web et je dois pouvoir les résoudre moi-même en 15 minutes (donc des exercices faciles qui peuvent être appris par cœur).",
    ],
    allOrNothingEvidenceHeading: "2.1. Photos de la consultation des copies ou compte rendu de mémoire",
  },
  es: {
    heading: "2. Reembolso",
    lead: "En particular, el dinero se debe y no se devolverá si:",
    memoryFull:
      "un informe escrito de memoria sobre los ejercicios del examen y tu opinión sobre lo que salió mal en nuestra preparación y durante el examen",
    memoryShort: "tu informe escrito de memoria",
    equivalent: "(o la prueba equivalente)",
    deadline: " en el plazo de un mes (30 días) después de la consulta del examen",
    deadlineItem: (memoryShort) =>
      `no aportas las fotos de la consulta ni ${memoryShort} en el plazo de un mes (30 días) después de la consulta del examen;`,
    intro: {
      allOrNothing: (goal, memoryFull, deadline) =>
        `Solo en un único caso estoy obligado a devolver la totalidad del importe: me muestras las fotos ` +
        `del examen corregido con el objetivo no alcanzado (**${goal}**) realizadas en la consulta del ` +
        `examen${deadline}. Si no se permite hacer fotos en la consulta, también puedes enviarme otra prueba de que ` +
        `no aprobaste y ${memoryFull}.`,
      fourHourBonus: (goal, memoryFull, deadline) =>
        `Solo devolveré 6 euros por clase en el siguiente caso: me muestras las fotos del examen ` +
        `corregido con el objetivo no alcanzado (**${goal}**) realizadas en la consulta del examen${deadline}. Si ` +
        `no se permite hacer fotos en la consulta, también puedes enviarme otra prueba de que no ` +
        `aprobaste y ${memoryFull}.`,
    },
    items: (goal, memoryFull, memoryShort, equivalent) => [
      "no te presentas al examen por cualquier motivo (enfermedad, etc.);",
      `haces el examen, no alcanzas tu objetivo (**${goal}**) y luego no aportas fotos de la consulta ` +
        `ni ${memoryFull};`,
      `en las fotos del examen corregido ${equivalent} no se ven la fecha, el nombre, la nota o la ` +
        `escuela/colegio/universidad, de modo que podría tratarse de otro examen;`,
      `en las fotos de la consulta o en ${memoryShort} no se ve que intentaste resolver las tareas (es ` +
        `decir, no es posible arrastrarte enfermo al examen, escribir solo tu nombre y luego enviar ` +
        `fotos de las páginas en blanco).`,
    ],
    allOrNothingOwnEffortHeading: "2.2. Prueba del esfuerzo propio",
    allOrNothingOwnEffortParas: [
      "En un caso extremo, si no observo en ti ni avances en el aprendizaje ni mucho esfuerzo propio y considero que tus posibilidades de aprobar son muy, muy bajas, puedo darte ejercicios para resolver por tu cuenta después de una clase particular.",
      "Después de una reunión, siempre puedo darte ejercicios para que los resuelvas por tu cuenta. Si no resuelves estos ejercicios por tu cuenta, no recuperarás el dinero al final ni recibirás otra clase particular.",
      "Los ejercicios deben ser ejercicios de tipo quiz con soluciones de mi sitio web y yo debo poder resolverlos yo mismo en 15 minutos (es decir, ejercicios fáciles que se puedan aprender de memoria).",
    ],
    allOrNothingEvidenceHeading: "2.1. Fotos de la revisión del examen o un informe de memoria",
  },
  it: {
    heading: "2. Rimborso",
    lead: "In particolare, il denaro è dovuto e non verrà rimborsato se:",
    memoryFull:
      "un verbale scritto a memoria degli esercizi dell'esame e la tua opinione su cosa è andato storto nella nostra preparazione e durante l'esame",
    memoryShort: "verbale scritto a memoria",
    equivalent: "(o la prova equivalente)",
    deadline: " entro un mese (30 giorni) dalla consultazione delle prove",
    deadlineItem: (memoryShort) =>
      `non fornisci le foto della consultazione né il tuo ${memoryShort} entro un mese (30 giorni) dalla consultazione delle prove;`,
    intro: {
      allOrNothing: (goal, memoryFull, deadline) =>
        `In un solo caso sono obbligato a rimborsare l'intero importo: mi mostri le foto della prova ` +
        `corretta con l'obiettivo non raggiunto (**${goal}**) scattate durante la consultazione delle ` +
        `prove${deadline}. Se durante la consultazione non è consentito scattare foto, puoi inviarmi anche un'altra ` +
        `prova che non hai superato l'esame nonché ${memoryFull}.`,
      fourHourBonus: (goal, memoryFull, deadline) =>
        `Rimborso 6 euro per lezione solo nel seguente caso: mi mostri le foto della prova corretta con ` +
        `l'obiettivo non raggiunto (**${goal}**) scattate durante la consultazione delle prove${deadline}. Se ` +
        `durante la consultazione non è consentito scattare foto, puoi inviarmi anche un'altra prova che ` +
        `non hai superato l'esame nonché ${memoryFull}.`,
    },
    items: (goal, memoryFull, memoryShort, equivalent) => [
      "non ti presenti all'esame per qualsiasi motivo (malattia, ecc.);",
      `sostieni la prova, non raggiungi il tuo obiettivo (**${goal}**) e poi non fornisci foto della ` +
        `consultazione né ${memoryFull};`,
      `nelle foto della prova corretta ${equivalent} non sono visibili la data, il nome, il voto o la ` +
        `scuola/college/università, cosicché potrebbe trattarsi di un'altra prova;`,
      `dalle foto della consultazione o dal ${memoryShort} non risulta che hai provato a risolvere gli ` +
        `esercizi (cioè non è possibile trascinarti malato alla prova, scriverci solo il tuo nome e poi ` +
        `inviare le foto delle pagine vuote).`,
    ],
    allOrNothingOwnEffortHeading: "2.2. Prova dell'impegno personale",
    allOrNothingOwnEffortParas: [
      "In un caso estremo, se non noto in te né progressi nell'apprendimento né molto impegno personale e ritengo la tua probabilità di superare l'esame molto, molto bassa, posso darti esercizi da risolvere da solo dopo una lezione.",
      "Dopo un incontro, posso sempre darti esercizi da risolvere da solo. Se non risolvi questi esercizi da solo, alla fine non riceverai indietro i soldi né un'altra lezione privata.",
      "Gli esercizi devono essere esercizi di tipo quiz con soluzioni dal mio sito web e io devo poterli risolvere da solo in 15 minuti (quindi esercizi facili che si possono imparare a memoria).",
    ],
    allOrNothingEvidenceHeading: "2.1. Foto della consultazione della prova o un resoconto a memoria",
  },
};

function refundBlocks(
  lang: AppLocale,
  packageType: ContractPackage,
  f: ContractFields
): ContractBlock[] {
  const c = REFUND_CONTENT[lang];
  if (packageType === "allOrNothing") {
    return [
      { kind: "heading", text: c.heading },
      { kind: "heading", text: c.allOrNothingEvidenceHeading },
      { kind: "para", text: c.intro.allOrNothing(f.goal, c.memoryFull, c.deadline) },
      { kind: "para", text: c.lead },
      ...c.items(f.goal, c.memoryFull, c.memoryShort, c.equivalent).map(
        (text): ContractBlock => ({ kind: "item", text })
      ),
      { kind: "item", text: c.deadlineItem(c.memoryShort) },
      { kind: "heading", text: c.allOrNothingOwnEffortHeading },
      ...c.allOrNothingOwnEffortParas.map(
        (text): ContractBlock => ({ kind: "para", text })
      ),
    ];
  }
  return [
    { kind: "heading", text: c.heading },
    { kind: "para", text: c.intro[packageType](f.goal, c.memoryFull, c.deadline) },
    { kind: "para", text: c.lead },
    ...c.items(f.goal, c.memoryFull, c.memoryShort, c.equivalent).map(
      (text): ContractBlock => ({ kind: "item", text })
    ),
    { kind: "item", text: c.deadlineItem(c.memoryShort) },
  ];
}

const ALL_OR_NOTHING_BUILDERS: Record<AppLocale, Builder> = {
  de: (f) => {
    const fn = f.firstName.trim() || "…";
    return [
      {
        kind: "title",
        text: `Vertrag für ein Alles-oder-Nichts-Paket zwischen ${fn} und Florian`,
      },
      { kind: "para", text: `Hallo **${fn}**,` },
      {
        kind: "para",
        text: "im Folgenden schreibe ich dir meine Bedingungen für das Alles-oder-Nichts-Paket.",
      },
      { kind: "heading", text: "1. Leistung und Preis" },
      {
        kind: "para",
        text:
          `Das Paket kostet dich **${EURO(f.price)}**. Das Geld ist im Voraus zu bezahlen. ` +
          `Dafür bereiten wir uns mit 60-minütigen Nachhilfestunden auf die **${f.subject}**-Prüfung ` +
          `der **${f.institution}** am **${f.date}** vor. Du erhältst so viele Stunden, wie du ` +
          `brauchst; 2–6 Stunden pro Woche bis zur Klausur sind eine grobe Richtlinie.`,
      },
      ...refundBlocks("de", "allOrNothing", f),
      { kind: "heading", text: "3. Absagen und Nichterscheinen" },
      {
        kind: "para",
        text:
          "Jedes Absagen oder Nichterscheinen bei einem gemeinsam vereinbarten 60-minütigen " +
          "Nachhilfetermin ist mit 30 Euro extra zu bezahlen.",
      },
      {
        kind: "para",
        text:
          "Wird spätestens die zweite Fehlstunde nicht extra bezahlt, kann ich entscheiden, die " +
          "bisherigen Stunden mit jeweils 30 Euro abzurechnen, das Paket zu stornieren und das " +
          "restliche Geld zurückzusenden oder die Zusammenarbeit trotzdem fortzusetzen.",
      },
      { kind: "heading", text: "4. Stornierung" },
      {
        kind: "para",
        text:
          `Eine Stornierung von deiner Seite nach Zahlung des Geldes ist nicht möglich. Das ganze ` +
          `Geld gibt es nur zurück, wenn die oben beschriebenen Nachweise für das nicht erreichte ` +
          `Ziel (**${f.goal}**) geliefert werden (siehe oben).`,
      },
      {
        kind: "para",
        text:
          "Eine Stornierung meinerseits ist jederzeit durch Rücküberweisung des vollen Betrags " +
          "möglich. Ausgenommen ist der oben beschriebene Fall mit mehr als zwei nicht extra " +
          "bezahlten Fehlstunden.",
      },
      { kind: "heading", text: "5. Annahme des Vertrags" },
      {
        kind: "para",
        text:
          "Durch Überweisung des Geldes und Rücksendung dieses Dokuments mit Unterschrift " +
          "akzeptierst du diese Bedingungen. Wenn ich den Vertrag ebenfalls akzeptiere, werde ich " +
          "ihn dir unterschrieben zurücksenden. Andernfalls lehne ich den Vertrag durch " +
          "Rücküberweisung des Geldes ab.",
      },
      { kind: "para", text: "Mit freundlichen Grüßen" },
      { kind: "para", text: "Florian Ingerl" },
      { kind: "heading", text: "6. Angaben und Unterschriften" },
      { kind: "para", text: "**Schüler:**" },
      ...sigSchueler(f),
      {
        kind: "para",
        text:
          `Ich akzeptiere die oben genannten Bedingungen des Alles-oder-Nichts-Lernpakets für die ` +
          `Prüfung am **${f.date}** in **${f.subject}** an der **${f.institution}**.`,
      },
      { kind: "sig", text: `**Unterschrift des Schülers:** ${BLANK_SIGN}` },
      { kind: "para", text: "**Lehrer:**" },
      { kind: "sig", text: "**Vorname:** Florian" },
      { kind: "sig", text: "**Nachname:** Ingerl" },
      { kind: "sig", text: "**Adresse:** Rainerstraße 6a, 82178 Puchheim, Deutschland" },
      { kind: "sig", text: `**Unterschrift des Lehrers:** ${BLANK_SIGN}` },
    ];
  },

  en: (f) => {
    const fn = f.firstName.trim() || "…";
    return [
      {
        kind: "title",
        text: `Contract for an all-or-nothing package between ${fn} and Florian`,
      },
      { kind: "para", text: `Hello **${fn}**,` },
      {
        kind: "para",
        text: "below I set out my terms for the all-or-nothing package.",
      },
      { kind: "heading", text: "1. Service and price" },
      {
        kind: "para",
        text:
          `The package will cost you **${EURO(f.price)}**. The money must be paid in advance. In ` +
          `return, we prepare with 60-minute tutoring sessions for the **${f.subject}** exam at ` +
          `**${f.institution}** on **${f.date}**. You receive as many hours as you need; ` +
          `2–6 hours per week until the exam is a rough guideline.`,
      },
      ...refundBlocks("en", "allOrNothing", f),
      { kind: "heading", text: "3. Cancellations and non-appearance" },
      {
        kind: "para",
        text:
          "Every cancellation or non-appearance at a mutually agreed 60-minute tutoring " +
          "appointment must be paid extra at 30 euros.",
      },
      {
        kind: "para",
        text:
          "If, at the latest, the second missed session is not paid extra, I may decide to charge " +
          "the hours so far at 30 euros each, cancel the package and refund the remaining money, or " +
          "continue the cooperation anyway.",
      },
      { kind: "heading", text: "4. Cancellation" },
      {
        kind: "para",
        text:
          `Cancellation on your part after payment of the money is not possible. The full money is ` +
          `refunded only if the proofs described above for the goal not reached (**${f.goal}**) are ` +
          `provided (see above).`,
      },
      {
        kind: "para",
        text:
          "Cancellation on my part is possible at any time by transferring back the full amount, " +
          "except for the case described above with more than two sessions not paid extra.",
      },
      { kind: "heading", text: "5. Acceptance of the contract" },
      {
        kind: "para",
        text:
          "By transferring the money and returning this document with your signature, you accept " +
          "these terms. If I also accept the contract, I will return it to you signed. Otherwise I " +
          "decline the contract by transferring the money back.",
      },
      { kind: "para", text: "Kind regards" },
      { kind: "para", text: "Florian Ingerl" },
      { kind: "heading", text: "6. Details and signatures" },
      { kind: "para", text: "**Student:**" },
      { kind: "sig", text: `**First name:** ${f.firstName.trim() || BLANK}` },
      { kind: "sig", text: `**Last name:** ${f.lastName.trim() || BLANK}` },
      { kind: "sig", text: `**Address:** ${f.address.trim() || BLANK_ADRESSE}` },
      {
        kind: "para",
        text:
          `I accept the above terms of the all-or-nothing learning package for the exam on ` +
          `**${f.date}** in **${f.subject}** at **${f.institution}**.`,
      },
      { kind: "sig", text: `**Signature of the student:** ${BLANK_SIGN}` },
      { kind: "para", text: "**Teacher:**" },
      { kind: "sig", text: "**First name:** Florian" },
      { kind: "sig", text: "**Last name:** Ingerl" },
      { kind: "sig", text: "**Address:** Rainerstraße 6a, 82178 Puchheim, Germany" },
      { kind: "sig", text: `**Signature of the teacher:** ${BLANK_SIGN}` },
    ];
  },

  fr: (f) => {
    const fn = f.firstName.trim() || "…";
    return [
      {
        kind: "title",
        text: `Contrat pour un forfait tout ou rien entre ${fn} et Florian`,
      },
      { kind: "para", text: `Bonjour **${fn}**,` },
      {
        kind: "para",
        text: "ci-dessous, je t'expose mes conditions pour le forfait tout ou rien.",
      },
      { kind: "heading", text: "1. Prestation et prix" },
      {
        kind: "para",
        text:
          `Le forfait te coûtera **${EURO(f.price)}**. Ce montant doit être payé à l'avance. En ` +
          `échange, nous nous préparons, par des cours particuliers de 60 minutes, à l'examen de ` +
          `**${f.subject}** à **${f.institution}** le **${f.date}**. Tu reçois autant d'heures que ` +
          `nécessaire ; 2 à 6 heures par semaine jusqu'à la copie sont une ligne directrice ` +
          `approximative.`,
      },
      ...refundBlocks("fr", "allOrNothing", f),
      { kind: "heading", text: "3. Annulations et absences" },
      {
        kind: "para",
        text:
          "Chaque annulation ou absence à un rendez-vous de cours de 60 minutes convenu ensemble " +
          "doit être payée en plus, à hauteur de 30 euros.",
      },
      {
        kind: "para",
        text:
          "Si, au plus tard, la deuxième absence n'est pas payée en plus, je peux décider de " +
          "facturer les heures effectuées à 30 euros chacune, d'annuler le forfait et de rembourser " +
          "le reste, ou de poursuivre tout de même la collaboration.",
      },
      { kind: "heading", text: "4. Annulation" },
      {
        kind: "para",
        text:
          `Une annulation de ta part après le paiement du montant n'est pas possible. L'argent ` +
          `n'est entièrement remboursé que si les preuves décrites ci-dessus pour l'objectif non ` +
          `atteint (**${f.goal}**) sont fournies (voir ci-dessus).`,
      },
      {
        kind: "para",
        text:
          "Une annulation de ma part est possible à tout moment par le virement de retour du " +
          "montant total, à l'exception du cas décrit ci-dessus avec plus de deux absences non " +
          "payées en plus.",
      },
      { kind: "heading", text: "5. Acceptation du contrat" },
      {
        kind: "para",
        text:
          "En virant l'argent et en renvoyant ce document signé, tu acceptes ces conditions. Si " +
          "j'accepte aussi le contrat, je te le renverrai signé. Sinon, je refuse le contrat en " +
          "remboursant l'argent.",
      },
      { kind: "para", text: "Cordialement" },
      { kind: "para", text: "Florian Ingerl" },
      { kind: "heading", text: "6. Informations et signatures" },
      { kind: "para", text: "**Élève :**" },
      { kind: "sig", text: `**Prénom :** ${f.firstName.trim() || BLANK}` },
      { kind: "sig", text: `**Nom :** ${f.lastName.trim() || BLANK}` },
      { kind: "sig", text: `**Adresse :** ${f.address.trim() || BLANK_ADRESSE}` },
      {
        kind: "para",
        text:
          `J'accepte les conditions ci-dessus du forfait tout ou rien pour l'examen du ` +
          `**${f.date}** en **${f.subject}** à **${f.institution}**.`,
      },
      { kind: "sig", text: `**Signature de l'élève :** ${BLANK_SIGN}` },
      { kind: "para", text: "**Enseignant :**" },
      { kind: "sig", text: "**Prénom :** Florian" },
      { kind: "sig", text: "**Nom :** Ingerl" },
      { kind: "sig", text: "**Adresse :** Rainerstraße 6a, 82178 Puchheim, Allemagne" },
      { kind: "sig", text: `**Signature de l'enseignant :** ${BLANK_SIGN}` },
    ];
  },

  es: (f) => {
    const fn = f.firstName.trim() || "…";
    return [
      {
        kind: "title",
        text: `Contrato para un paquete todo o nada entre ${fn} y Florian`,
      },
      { kind: "para", text: `Hola **${fn}**,` },
      {
        kind: "para",
        text: "a continuación te expongo mis condiciones para el paquete todo o nada.",
      },
      { kind: "heading", text: "1. Prestación y precio" },
      {
        kind: "para",
        text:
          `El paquete te costará **${EURO(f.price)}**. Este dinero debe pagarse por adelantado. A ` +
          `cambio, nos preparamos con clases particulares de 60 minutos para el examen de ` +
          `**${f.subject}** en **${f.institution}** el **${f.date}**. Recibes tantas horas como ` +
          `necesites; 2 a 6 horas por semana hasta el examen son una pauta aproximada.`,
      },
      ...refundBlocks("es", "allOrNothing", f),
      { kind: "heading", text: "3. Cancelaciones e inasistencias" },
      {
        kind: "para",
        text:
          "Cada cancelación o ausencia en una cita de clase de 60 minutos acordada conjuntamente " +
          "debe pagarse aparte, a razón de 30 euros.",
      },
      {
        kind: "para",
        text:
          "Si, a más tardar, la segunda ausencia no se paga aparte, puedo decidir facturar las " +
          "horas realizadas a 30 euros cada una, cancelar el paquete y devolver el dinero " +
          "restante, o continuar la colaboración de todos modos.",
      },
      { kind: "heading", text: "4. Cancelación" },
      {
        kind: "para",
        text:
          `Una cancelación por tu parte tras el pago del dinero no es posible. El dinero solo se ` +
          `devuelve íntegramente si se aportan las pruebas descritas arriba para el objetivo no ` +
          `alcanzado (**${f.goal}**) (véase arriba).`,
      },
      {
        kind: "para",
        text:
          "Una cancelación por mi parte es posible en cualquier momento devolviendo el importe " +
          "completo, excepto en el caso descrito anteriormente con más de dos ausencias no pagadas " +
          "aparte.",
      },
      { kind: "heading", text: "5. Aceptación del contrato" },
      {
        kind: "para",
        text:
          "Al transferir el dinero y devolver este documento firmado, aceptas estas condiciones. " +
          "Si yo también acepto el contrato, te lo devolveré firmado. De lo contrario, rechazo el " +
          "contrato devolviendo el dinero.",
      },
      { kind: "para", text: "Un saludo" },
      { kind: "para", text: "Florian Ingerl" },
      { kind: "heading", text: "6. Datos y firmas" },
      { kind: "para", text: "**Alumno/a:**" },
      { kind: "sig", text: `**Nombre:** ${f.firstName.trim() || BLANK}` },
      { kind: "sig", text: `**Apellidos:** ${f.lastName.trim() || BLANK}` },
      { kind: "sig", text: `**Dirección:** ${f.address.trim() || BLANK_ADRESSE}` },
      {
        kind: "para",
        text:
          `Acepto las condiciones anteriores del paquete todo o nada para el examen del ` +
          `**${f.date}** de **${f.subject}** en **${f.institution}**.`,
      },
      { kind: "sig", text: `**Firma del alumno/a:** ${BLANK_SIGN}` },
      { kind: "para", text: "**Profesor:**" },
      { kind: "sig", text: "**Nombre:** Florian" },
      { kind: "sig", text: "**Apellidos:** Ingerl" },
      { kind: "sig", text: "**Dirección:** Rainerstraße 6a, 82178 Puchheim, Alemania" },
      { kind: "sig", text: `**Firma del profesor:** ${BLANK_SIGN}` },
    ];
  },

  it: (f) => {
    const fn = f.firstName.trim() || "…";
    return [
      {
        kind: "title",
        text: `Contratto per un pacchetto tutto o nulla tra ${fn} e Florian`,
      },
      { kind: "para", text: `Ciao **${fn}**,` },
      {
        kind: "para",
        text: "qui di seguito ti scrivo le mie condizioni per il pacchetto tutto o nulla.",
      },
      { kind: "heading", text: "1. Prestazione e prezzo" },
      {
        kind: "para",
        text:
          `Il pacchetto ti costerà **${EURO(f.price)}**. Questo importo va pagato in anticipo. In ` +
          `cambio ci prepariamo, con lezioni di 60 minuti, all'esame di **${f.subject}** presso ` +
          `**${f.institution}** il **${f.date}**. Ricevi tutte le ore di cui hai bisogno; ` +
          `2–6 ore a settimana fino alla prova sono una linea guida approssimativa.`,
      },
      ...refundBlocks("it", "allOrNothing", f),
      { kind: "heading", text: "3. Disdette e assenze" },
      {
        kind: "para",
        text:
          "Ogni disdetta o assenza a un appuntamento di lezione di 60 minuti concordato insieme va " +
          "pagata in aggiunta, a 30 euro.",
      },
      {
        kind: "para",
        text:
          "Se al più tardi la seconda assenza non viene pagata in aggiunta, posso decidere di " +
          "fatturare le ore svolte a 30 euro ciascuna, annullare il pacchetto e restituire il " +
          "denaro rimanente, oppure proseguire comunque la collaborazione.",
      },
      { kind: "heading", text: "4. Annullamento" },
      {
        kind: "para",
        text:
          `Un annullamento da parte tua dopo il pagamento del denaro non è possibile. Il denaro ` +
          `viene restituito per intero solo se vengono fornite le prove descritte sopra per ` +
          `l'obiettivo non raggiunto (**${f.goal}**) (vedi sopra).`,
      },
      {
        kind: "para",
        text:
          "Un annullamento da parte mia è possibile in qualsiasi momento tramite la restituzione " +
          "dell'intero importo, fatta eccezione per il caso sopra descritto con più di due assenze " +
          "non pagate in aggiunta.",
      },
      { kind: "heading", text: "5. Accettazione del contratto" },
      {
        kind: "para",
        text:
          "Con il pagamento del denaro e la restituzione di questo documento firmato accetti " +
          "queste condizioni. Se accetto anch'io il contratto, te lo restituirò firmato. In caso " +
          "contrario, rifiuto il contratto restituendo il denaro.",
      },
      { kind: "para", text: "Cordiali saluti" },
      { kind: "para", text: "Florian Ingerl" },
      { kind: "heading", text: "6. Dati e firme" },
      { kind: "para", text: "**Studente/studentessa:**" },
      { kind: "sig", text: `**Nome:** ${f.firstName.trim() || BLANK}` },
      { kind: "sig", text: `**Cognome:** ${f.lastName.trim() || BLANK}` },
      { kind: "sig", text: `**Indirizzo:** ${f.address.trim() || BLANK_ADRESSE}` },
      {
        kind: "para",
        text:
          `Accetto le condizioni di cui sopra del pacchetto tutto o nulla per l'esame del ` +
          `**${f.date}** in **${f.subject}** presso **${f.institution}**.`,
      },
      { kind: "sig", text: `**Firma dello studente/della studentessa:** ${BLANK_SIGN}` },
      { kind: "para", text: "**Insegnante:**" },
      { kind: "sig", text: "**Nome:** Florian" },
      { kind: "sig", text: "**Cognome:** Ingerl" },
      { kind: "sig", text: "**Indirizzo:** Rainerstraße 6a, 82178 Puchheim, Germania" },
      { kind: "sig", text: `**Firma dell'insegnante:** ${BLANK_SIGN}` },
    ];
  },
};

// ---------------------------------------------------------------------------
// Vertragstexte fuer das 4-Stunden-Lernpaket mit Bonus (Vorlage:
// MustervertragFor4HourLearningPackageWithBonus). Preis 4 * 33 Euro, bei nicht
// erreichtem Ziel 6 Euro pro Stunde zurueck.
// ---------------------------------------------------------------------------
const FOUR_HOUR_BUILDERS: Record<AppLocale, Builder> = {
  de: (f) => {
    const fn = f.firstName.trim() || "…";
    return [
      {
        kind: "title",
        text: `Vertrag für ein 4-Stunden-Lernpaket mit Bonus zwischen ${fn} und Florian`,
      },
      { kind: "para", text: `Hallo **${fn}**,` },
      {
        kind: "para",
        text: "im Folgenden schreibe ich dir meine Bedingungen für das 4-Stunden-Lernpaket mit Bonus.",
      },
      { kind: "heading", text: "1. Leistung und Preis" },
      {
        kind: "para",
        text:
          `Das Paket kostet dich **${EURO(f.price)}**. Das Geld ist im Voraus zu bezahlen. ` +
          `Dafür bereiten wir uns mit vier 60-minütigen Nachhilfestunden auf die **${f.subject}**-Prüfung ` +
          `der **${f.institution}** am **${f.date}** vor. Erreichst du dein Ziel (**${f.goal}**) nicht, ` +
          `erstatte ich dir **6 Euro pro Stunde**, also insgesamt **24 Euro**, zurück.`,
      },
      ...refundBlocks("de", "fourHourBonus", f),
      { kind: "heading", text: "3. Absagen und Nichterscheinen" },
      {
        kind: "para",
        text:
          "**Achtung: Terminverlegungen sind nicht möglich.** Bei einer Terminabsage – unabhängig " +
          "davon, wie früh sie erfolgt –, bei technischen Problemen (z. B. einer länger als zehn " +
          "Minuten andauernden instabilen Internetverbindung oder der Unfähigkeit, Teams oder Zoom " +
          "zu benutzen) oder bei einer Verspätung von mehr als zehn Minuten deinerseits wird das " +
          "volle Honorar von **30 Euro** für die Stunde fällig. Ich warte in diesen Fällen nicht " +
          "länger – unabhängig davon, wie lange der Termin gebucht war.",
      },
      {
        kind: "para",
        text:
          "Bei einer kurzfristigen Absage oder einem technischen Ausfall meinerseits erhältst du " +
          "entweder zeitnah einen Ersatztermin oder dein Geld zurück.",
      },
      { kind: "heading", text: "4. Annahme des Vertrags" },
      {
        kind: "para",
        text:
          "Durch Überweisung des Geldes und Rücksendung dieses Dokuments mit Unterschrift " +
          "akzeptierst du diese Bedingungen. Wenn ich den Vertrag ebenfalls akzeptiere, werde ich " +
          "ihn dir unterschrieben zurücksenden. Andernfalls lehne ich den Vertrag durch " +
          "Rücküberweisung des Geldes ab.",
      },
      { kind: "para", text: "Mit freundlichen Grüßen" },
      { kind: "para", text: "Florian Ingerl" },
      { kind: "heading", text: "5. Angaben und Unterschriften" },
      { kind: "para", text: "**Schüler:**" },
      ...sigSchueler(f),
      {
        kind: "para",
        text:
          `Ich akzeptiere die oben genannten Bedingungen des 4-Stunden-Lernpakets mit Bonus für die ` +
          `Prüfung am **${f.date}** in **${f.subject}**.`,
      },
      { kind: "sig", text: `**Unterschrift des Schülers:** ${BLANK_SIGN}` },
      { kind: "para", text: "**Lehrer:**" },
      { kind: "sig", text: "**Vorname:** Florian" },
      { kind: "sig", text: "**Nachname:** Ingerl" },
      { kind: "sig", text: "**Adresse:** Rainerstraße 6a, 82178 Puchheim, Deutschland" },
      { kind: "sig", text: `**Unterschrift des Lehrers:** ${BLANK_SIGN}` },
    ];
  },

  en: (f) => {
    const fn = f.firstName.trim() || "…";
    return [
      {
        kind: "title",
        text: `Contract for a 4-hour learning package with bonus between ${fn} and Florian`,
      },
      { kind: "para", text: `Hello **${fn}**,` },
      {
        kind: "para",
        text: "below I set out my terms for the 4-hour learning package with bonus.",
      },
      { kind: "heading", text: "1. Service and price" },
      {
        kind: "para",
        text:
          `The package will cost you **${EURO(f.price)}**. The money must be paid in advance. In ` +
          `return, we prepare with four 60-minute tutoring sessions for the **${f.subject}** exam at ` +
          `**${f.institution}** on **${f.date}**. If you do not reach your goal (**${f.goal}**), I ` +
          `will refund **6 euros per lesson**, i.e. **24 euros** in total.`,
      },
      ...refundBlocks("en", "fourHourBonus", f),
      { kind: "heading", text: "3. Cancellations and non-appearance" },
      {
        kind: "para",
        text:
          "**Attention: appointments cannot be rescheduled.** In the case of a cancellation of an " +
          "appointment – regardless of how early it is made –, technical problems (e. g. an " +
          "unstable internet connection lasting more than ten minutes or the inability to use " +
          "Teams or Zoom) or a delay of more than ten minutes on your part, the full fee of " +
          "**30 euros** for the lesson is due. In these cases I will not wait any longer – " +
          "regardless of how long the appointment was booked for.",
      },
      {
        kind: "para",
        text:
          "In the event of a short-term cancellation or a technical failure on my part, you will " +
          "either receive a prompt replacement appointment or your money back.",
      },
      { kind: "heading", text: "4. Acceptance of the contract" },
      {
        kind: "para",
        text:
          "By transferring the money and returning this document with your signature, you accept " +
          "these terms. If I also accept the contract, I will return it to you signed. Otherwise I " +
          "decline the contract by transferring the money back.",
      },
      { kind: "para", text: "Kind regards" },
      { kind: "para", text: "Florian Ingerl" },
      { kind: "heading", text: "5. Details and signatures" },
      { kind: "para", text: "**Student:**" },
      ...sigSchueler(f),
      {
        kind: "para",
        text:
          `I accept the above terms of the 4-hour learning package with bonus for the exam on ` +
          `**${f.date}** in **${f.subject}**.`,
      },
      { kind: "sig", text: `**Signature of the student:** ${BLANK_SIGN}` },
      { kind: "para", text: "**Teacher:**" },
      { kind: "sig", text: "**First name:** Florian" },
      { kind: "sig", text: "**Last name:** Ingerl" },
      { kind: "sig", text: "**Address:** Rainerstraße 6a, 82178 Puchheim, Germany" },
      { kind: "sig", text: `**Signature of the teacher:** ${BLANK_SIGN}` },
    ];
  },

  fr: (f) => {
    const fn = f.firstName.trim() || "…";
    return [
      {
        kind: "title",
        text: `Contrat pour un forfait de 4 heures avec bonus entre ${fn} et Florian`,
      },
      { kind: "para", text: `Bonjour **${fn}**,` },
      {
        kind: "para",
        text: "ci-dessous, je t'expose mes conditions pour le forfait de 4 heures avec bonus.",
      },
      { kind: "heading", text: "1. Prestation et prix" },
      {
        kind: "para",
        text:
          `Le forfait te coûtera **${EURO(f.price)}**. Ce montant doit être payé à l'avance. En ` +
          `échange, nous nous préparons, par quatre cours particuliers de 60 minutes, à l'examen de ` +
          `**${f.subject}** à **${f.institution}** le **${f.date}**. Si tu n'atteins pas ton objectif ` +
          `(**${f.goal}**), je te rembourse **6 euros par cours**, soit **24 euros** au total.`,
      },
      ...refundBlocks("fr", "fourHourBonus", f),
      { kind: "heading", text: "3. Annulations et absences" },
      {
        kind: "para",
        text:
          "**Attention : les rendez-vous ne peuvent pas être reportés.** En cas d'annulation d'un " +
          "rendez-vous – quelle que soit la précocité de l'annulation –, de problèmes techniques " +
          "(par exemple une connexion Internet instable pendant plus de dix minutes ou " +
          "l'impossibilité d'utiliser Teams ou Zoom) ou d'un retard de plus de dix minutes de ta " +
          "part, le plein tarif de **30 euros** pour le cours est dû. Dans ces cas, je n'attends pas " +
          "plus longtemps – quelle que soit la durée pour laquelle le rendez-vous avait été réservé.",
      },
      {
        kind: "para",
        text:
          "En cas d'annulation à court terme ou de panne technique de ma part, tu recevras soit " +
          "rapidement un rendez-vous de remplacement, soit ton argent.",
      },
      { kind: "heading", text: "4. Acceptation du contrat" },
      {
        kind: "para",
        text:
          "En virant l'argent et en renvoyant ce document signé, tu acceptes ces conditions. Si " +
          "j'accepte aussi le contrat, je te le renverrai signé. Sinon, je refuse le contrat en " +
          "remboursant l'argent.",
      },
      { kind: "para", text: "Cordialement" },
      { kind: "para", text: "Florian Ingerl" },
      { kind: "heading", text: "5. Informations et signatures" },
      { kind: "para", text: "**Élève :**" },
      ...sigSchueler(f),
      {
        kind: "para",
        text:
          `J'accepte les conditions ci-dessus du forfait de 4 heures avec bonus pour l'examen du ` +
          `**${f.date}** en **${f.subject}**.`,
      },
      { kind: "sig", text: `**Signature de l'élève :** ${BLANK_SIGN}` },
      { kind: "para", text: "**Enseignant :**" },
      { kind: "sig", text: "**Prénom :** Florian" },
      { kind: "sig", text: "**Nom :** Ingerl" },
      { kind: "sig", text: "**Adresse :** Rainerstraße 6a, 82178 Puchheim, Allemagne" },
      { kind: "sig", text: `**Signature de l'enseignant :** ${BLANK_SIGN}` },
    ];
  },

  es: (f) => {
    const fn = f.firstName.trim() || "…";
    return [
      {
        kind: "title",
        text: `Contrato para un paquete de 4 horas con bonificación entre ${fn} y Florian`,
      },
      { kind: "para", text: `Hola **${fn}**,` },
      {
        kind: "para",
        text: "a continuación te expongo mis condiciones para el paquete de 4 horas con bonificación.",
      },
      { kind: "heading", text: "1. Prestación y precio" },
      {
        kind: "para",
        text:
          `El paquete te costará **${EURO(f.price)}**. Este dinero debe pagarse por adelantado. A ` +
          `cambio, nos preparamos con cuatro clases particulares de 60 minutos para el examen de ` +
          `**${f.subject}** en **${f.institution}** el **${f.date}**. Si no alcanzas tu objetivo ` +
          `(**${f.goal}**), te devolveré **6 euros por clase**, es decir, **24 euros** en total.`,
      },
      ...refundBlocks("es", "fourHourBonus", f),
      { kind: "heading", text: "3. Cancelaciones e inasistencias" },
      {
        kind: "para",
        text:
          "**Atención: las citas no se pueden reprogramar.** En caso de cancelación de una cita – " +
          "independientemente de con cuánta antelación se haga –, de problemas técnicos (por " +
          "ejemplo, una conexión a Internet inestable durante más de diez minutos o la " +
          "imposibilidad de usar Teams o Zoom) o de un retraso de más de diez minutos por tu parte, " +
          "se debe el importe íntegro de **30 euros** por la clase. En estos casos no esperaré más " +
          "– independientemente de cuánto tiempo se hubiera reservado la cita.",
      },
      {
        kind: "para",
        text:
          "En caso de una cancelación a corto plazo o de un fallo técnico por mi parte, recibirás " +
          "rápidamente una cita de sustitución o tu dinero.",
      },
      { kind: "heading", text: "4. Aceptación del contrato" },
      {
        kind: "para",
        text:
          "Al transferir el dinero y devolver este documento firmado, aceptas estas condiciones. " +
          "Si yo también acepto el contrato, te lo devolveré firmado. De lo contrario, rechazo el " +
          "contrato devolviendo el dinero.",
      },
      { kind: "para", text: "Un saludo" },
      { kind: "para", text: "Florian Ingerl" },
      { kind: "heading", text: "5. Datos y firmas" },
      { kind: "para", text: "**Alumno/a:**" },
      ...sigSchueler(f),
      {
        kind: "para",
        text:
          `Acepto las condiciones anteriores del paquete de 4 horas con bonificación para el ` +
          `examen del **${f.date}** de **${f.subject}**.`,
      },
      { kind: "sig", text: `**Firma del alumno/a:** ${BLANK_SIGN}` },
      { kind: "para", text: "**Profesor:**" },
      { kind: "sig", text: "**Nombre:** Florian" },
      { kind: "sig", text: "**Apellidos:** Ingerl" },
      { kind: "sig", text: "**Dirección:** Rainerstraße 6a, 82178 Puchheim, Alemania" },
      { kind: "sig", text: `**Firma del profesor:** ${BLANK_SIGN}` },
    ];
  },

  it: (f) => {
    const fn = f.firstName.trim() || "…";
    return [
      {
        kind: "title",
        text: `Contratto per un pacchetto di 4 ore con bonus tra ${fn} e Florian`,
      },
      { kind: "para", text: `Ciao **${fn}**,` },
      {
        kind: "para",
        text: "qui di seguito ti scrivo le mie condizioni per il pacchetto di 4 ore con bonus.",
      },
      { kind: "heading", text: "1. Prestazione e prezzo" },
      {
        kind: "para",
        text:
          `Il pacchetto ti costerà **${EURO(f.price)}**. Questo importo va pagato in anticipo. In ` +
          `cambio ci prepariamo, con quattro lezioni di 60 minuti, all'esame di **${f.subject}** ` +
          `presso **${f.institution}** il **${f.date}**. Se non raggiungi il tuo obiettivo ` +
          `(**${f.goal}**), ti rimborso **6 euro per lezione**, cioè **24 euro** in totale.`,
      },
      ...refundBlocks("it", "fourHourBonus", f),
      { kind: "heading", text: "3. Disdette e assenze" },
      {
        kind: "para",
        text:
          "**Attenzione: gli appuntamenti non possono essere riprogrammati.** In caso di disdetta " +
          "di un appuntamento – indipendentemente da quanto tempo prima venga fatta –, di problemi " +
          "tecnici (ad esempio una connessione Internet instabile per più di dieci minuti o " +
          "l'impossibilità di usare Teams o Zoom) o di un ritardo di più di dieci minuti da parte " +
          "tua, è dovuto il compenso intero di **30 euro** per la lezione. In questi casi non aspetto " +
          "ulteriormente – indipendentemente da quanto tempo fosse prenotato l'appuntamento.",
      },
      {
        kind: "para",
        text:
          "In caso di disdetta a breve termine o di guasto tecnico da parte mia, riceverai " +
          "rapidamente un appuntamento sostitutivo oppure il tuo denaro.",
      },
      { kind: "heading", text: "4. Accettazione del contratto" },
      {
        kind: "para",
        text:
          "Con il pagamento del denaro e la restituzione di questo documento firmato accetti " +
          "queste condizioni. Se accetto anch'io il contratto, te lo restituirò firmato. In caso " +
          "contrario, rifiuto il contratto restituendo il denaro.",
      },
      { kind: "para", text: "Cordiali saluti" },
      { kind: "para", text: "Florian Ingerl" },
      { kind: "heading", text: "5. Dati e firme" },
      { kind: "para", text: "**Studente/studentessa:**" },
      ...sigSchueler(f),
      {
        kind: "para",
        text:
          `Accetto le condizioni di cui sopra del pacchetto di 4 ore con bonus per l'esame del ` +
          `**${f.date}** in **${f.subject}**.`,
      },
      { kind: "sig", text: `**Firma dello studente/della studentessa:** ${BLANK_SIGN}` },
      { kind: "para", text: "**Insegnante:**" },
      { kind: "sig", text: "**Nome:** Florian" },
      { kind: "sig", text: "**Cognome:** Ingerl" },
      { kind: "sig", text: "**Indirizzo:** Rainerstraße 6a, 82178 Puchheim, Germania" },
      { kind: "sig", text: `**Firma dell'insegnante:** ${BLANK_SIGN}` },
    ];
  },
};

export function buildContract(
  lang: AppLocale,
  fields: ContractFields,
  packageType: ContractPackage = "allOrNothing"
): ContractBlock[] {
  const builders =
    packageType === "fourHourBonus" ? FOUR_HOUR_BUILDERS : ALL_OR_NOTHING_BUILDERS;
  return builders[lang](fields);
}

// ---------------------------------------------------------------------------
// Ausgabe: HTML (fuer Word), RTF und PDF - mit **fett**-Unterstuetzung.
// Zeilenabstaende sind immer grosszuegig gewaehlt, damit nichts ueberlappt.
// ---------------------------------------------------------------------------
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function inlineHtml(s: string): string {
  return escapeHtml(s)
    .replace(/\n/g, "<br>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

export function contractToHtml(
  blocks: ContractBlock[],
  title = "Alles-oder-Nichts-Paket"
): string {
  const body = blocks
    .map((b) => {
      if (b.kind === "title") return `<h1>${inlineHtml(b.text)}</h1>`;
      if (b.kind === "heading") return `<p class="heading">${inlineHtml(b.text)}</p>`;
      if (b.kind === "item") return `<p class="item">&#8226;&nbsp;&nbsp;${inlineHtml(b.text)}</p>`;
      if (b.kind === "sig") return `<p class="sig">${inlineHtml(b.text)}</p>`;
      return `<p>${inlineHtml(b.text)}</p>`;
    })
    .join("\n");
  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head><meta charset="utf-8"><title>${escapeHtml(title.replace(/\*\*/g, ""))}</title>
<style>
  body { font-family: "Times New Roman", Times, serif; font-size: 12pt; line-height: 1.6; color: #000; }
  h1 { font-size: 18pt; font-weight: bold; text-align: center; margin: 0 0 14pt 0; }
  p { margin: 0 0 10pt 0; text-align: justify; }
  p.heading { font-size: 16.5pt; font-weight: bold; margin: 14pt 0 8pt 0; text-align: left; }
  p.item { margin-left: 20pt; }
  p.sig { margin: 14pt 0; }
</style>
</head>
<body>
${body}
</body>
</html>`;
}

function escapeRtf(s: string): string {
  let out = "";
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === "\\") out += "\\\\";
    else if (ch === "{") out += "\\{";
    else if (ch === "}") out += "\\}";
    else if (ch === "\n") out += "\\line ";
    else if (code > 127) {
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    } else out += ch;
  }
  return out;
}

function inlineRtf(s: string): string {
  const re = /\*\*(.+?)\*\*/g;
  let out = "";
  let last = 0;
  let m;
  while ((m = re.exec(s)) !== null) {
    out += escapeRtf(s.slice(last, m.index));
    out += `\\b ${escapeRtf(m[1])}\\b0 `;
    last = re.lastIndex;
  }
  out += escapeRtf(s.slice(last));
  return out;
}

// Zeilenabstand als Vielfaches der Einzelzeile (240 = eine Zeile). Grosszuegig
// gewaehlt (1.5x), damit sich Zeilen nie ueberlappen.
const SL_BODY = "\\sl360\\slmult1";
const SL_HEADING = "\\sl460\\slmult1";
const SL_TITLE = "\\sl520\\slmult1";

export function contractToRtf(blocks: ContractBlock[]): string {
  const header =
    "{\\rtf1\\ansi\\ansicpg1252\\deff0" +
    "{\\fonttbl{\\f0\\froman\\fcharset0 Times New Roman;}}" +
    "{\\colortbl;\\red0\\green0\\blue0;\\red255\\green0\\blue0;}";
  const content = blocks
    .map((b) => {
      const text = inlineRtf(b.text);
      if (b.kind === "title") {
        return `\\pard\\qc\\sa240\\sb120 ${SL_TITLE}\\f0\\fs${FS_TITLE * 2}\\b ${text}\\b0\\par`;
      }
      if (b.kind === "heading") {
        return `\\pard\\qj\\sa200\\sb200 ${SL_HEADING}\\f0\\fs${FS_HEADING * 2}\\b ${text}\\b0\\par`;
      }
      if (b.kind === "item") {
        return `\\pard\\li720\\fi-360\\sa120 ${SL_BODY}\\f0\\fs${FS_BODY * 2} \\bullet  ${text}\\par`;
      }
      if (b.kind === "sig") {
        return `\\pard\\sa180 ${SL_BODY}\\f0\\fs${FS_BODY * 2} ${text}\\par`;
      }
      return `\\pard\\qj\\sa180 ${SL_BODY}\\f0\\fs${FS_BODY * 2} ${text}\\par`;
    })
    .join("\n");
  return `${header}\n${content}\n}`;
}

// ---------------------------------------------------------------------------
// PDF: Zeilen ziehen sich beim Umbrechen mit, fette Teilstuecke werden in der
// Schrift "times bold" gesetzt. Zeilenabstand = 1.5x Schriftgroesse.
// ---------------------------------------------------------------------------
interface StyledWord {
  w: string;
  bold: boolean;
}

function parseStyledWords(s: string): StyledWord[] {
  const words: StyledWord[] = [];
  const add = (seg: string, bold: boolean): void => {
    const parts = seg.split(" ");
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] !== "") words.push({ w: parts[i], bold });
      if (i < parts.length - 1) words.push({ w: " ", bold });
    }
  };
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m;
  while ((m = re.exec(s)) !== null) {
    add(s.slice(last, m.index), false);
    add(m[1], true);
    last = re.lastIndex;
  }
  add(s.slice(last), false);
  return words;
}

export function createContractPdf(
  blocks: ContractBlock[],
  title: string
): Blob {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 60;
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const maxW = pw - margin * 2;
  const bottom = ph - margin;
  let y = margin;

  doc.setProperties({ title: title.replace(/\*\*/g, "") });

  const lineHeight = (fs: number): number => Math.ceil(fs * 1.5);

  const drawParagraph = (
    text: string,
    opts: { fontSize?: number; bold?: boolean; center?: boolean } = {}
  ): void => {
    const fs = opts.fontSize ?? FS_BODY;
    const lh = lineHeight(fs);
    doc.setFont("times", opts.bold ? "bold" : "normal");
    doc.setFontSize(fs);

    if (opts.center) {
      const wrapped = doc.splitTextToSize(text, maxW);
      const txtH = wrapped.length * lh;
      if (y + txtH > bottom) {
        doc.addPage();
        y = margin;
      }
      doc.text(wrapped, pw / 2, y, { align: "center" });
      y += txtH + 12;
      return;
    }

    const spaceW = doc.getTextWidth(" ");
    const right = margin + maxW;
    let x = margin;
    // Jede Zeile liegt auf einem grosszuegigen 1.5x-Raster (lineHeight). Am
    // Ende eines Absatzes springt die naechste Grundlinie um eine volle
    // Zeilenhoehe weiter. Dadurch koennen sich Zeilen verschiedener Absaetze
    // und Schriftgroessen nie ueberlappen, egal wie gross die Schrift ist.
    const newLine = (): void => {
      y += lh;
      if (y > bottom) {
        doc.addPage();
        y = margin;
      }
      x = margin;
    };
    for (const [index, line] of text.split("\n").entries()) {
      if (line.trim() === "") {
        newLine();
        continue;
      }
      if (index > 0) newLine();
      for (const w of parseStyledWords(line)) {
        doc.setFont("times", w.bold ? "bold" : "normal");
        doc.setFontSize(fs);
        const wordW = doc.getTextWidth(w.w + " ");
        if (w.w !== " " && x + wordW > right) newLine();
        if (w.w !== " ") {
          doc.text(w.w, x, y);
          x += doc.getTextWidth(w.w) + spaceW;
        } else {
          x += spaceW;
        }
      }
    }
    y += lh;
  };

  for (const b of blocks) {
    if (y > bottom) {
      doc.addPage();
      y = margin;
    }
    if (b.kind === "title") {
      drawParagraph(b.text, { fontSize: FS_TITLE, bold: true, center: true });
    } else if (b.kind === "heading") {
      y += 8;
      drawParagraph(b.text, { fontSize: FS_HEADING, bold: true });
      y += 6;
    } else {
      drawParagraph((b.kind === "item" ? "\u2022  " : "") + b.text);
      y += b.kind === "sig" ? 6 : 4;
    }
  }

  return doc.output("blob");
}

// ---------------------------------------------------------------------------
// Datei-Oeffnen & -Download ohne weiteren Klick: PDFs oeffnen sich sofort in
// einem neuen Tab (Browser-eigener PDF-Viewer bzw. Standard-Viewer des
// Systems), parallel speichert ein unsichtbarer Anchor die Datei still im
// Standard-Download-Ordner. RTF- und Word-Dateien kann der Browser nicht
// anzeigen, sie werden daher nur still heruntergeladen. Bewusst KEIN
// "Speichern unter"-Dialog (File System Access API): der wuerde eine
// Nutzerinteraktion verlangen.
// ---------------------------------------------------------------------------
export async function downloadBlob(blob: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  if (filename.toLowerCase().endsWith(".pdf")) {
    // Dem begleitenden Anchor-Download folgt in einem neuen Tab der PDF-Viewer.
    window.open(url, "_blank", "noopener");
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Die Objekt-URL darf NICHT synchron widerrufen werden: Chrome startet den
  // Download asynchron und verwirft ihn sonst ("keine Berechtigung").
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function contractFilename(
  lang: AppLocale,
  date: string,
  ext: string,
  packageType: ContractPackage = "allOrNothing"
): string {
  const safeDate = date.replace(/[^0-9-]/g, "") || "ohne-Datum";
  const prefix =
    packageType === "fourHourBonus"
      ? "4-Stunden-Lernpaket-mit-Bonus"
      : "Alles-oder-Nichts-Paket";
  return `${prefix}_${lang}_${safeDate}.${ext}`;
}