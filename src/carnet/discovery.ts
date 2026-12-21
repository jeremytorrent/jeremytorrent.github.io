import { displayTitle } from './types.ts';
import { doiKey } from './references.ts';
import type { Entry } from './types.ts';

export type Match = { item: Entry; score: number; reasons: string[]; manual: boolean };
export type Discovery = ReturnType<typeof buildDiscovery>;

// The first term in each row is the English label shown in the UI.
// Index each phrase alongside its words so "relative age" outranks "age".
const words = [
  'Sport|sportif|sportive|sporting',
  'Athlete|athletic|athletics',
  'Player|joueur|joueuse',
  'Football|soccer|footballeur|footballeuse',
  'Team|équipe|squad',
  'Coach|entraîneur|coaches|coaching|entraineuse',
  'Training|entraînement|entrainements|formation',
  'Youth|jeunes|young|jeune|junior',
  'University|université|college|collegiate|intercollegiate|universities|universitaire',
  'Academy|académie|academies',
  'Talent|talentueux|talented',
  'Selection|select|selecting|selected|selectionner|selectionnent|selector|selectionneur',
  'Recruitment|recrutement|recruit|recruiting|hiring|recruter',
  'Mobility|mobilité',
  'Transfer|transfert|transferred|transferring',
  'Career|carrière',
  'Pathway|parcours',
  'Maturation|maturity|maturite',
  'Birth|naissance',
  'Relative|relatif',
  'Development|développement|developmental|developpemental|developpementale|developper',
  'Opportunity|opportunité|opportunities|occasion',
  'Access|accès',
  'Allocation|attribution|allocate|allocating|allocated|repartition|attribuer|attribuent|attribue|repartir|assignment|assigning|assigned|confier|confient',
  'Responsibility|responsabilité|responsibilities',
  'Task|tâche',
  'Role|roles',
  'Uncertainty|incertitude|uncertain|incertain|incertaine',
  'Judgment|jugement|judgement|judging',
  'Evidence|preuves|preuve',
  'Bias|biais|biases|biased|biaise',
  'Potential|potentiel',
  'Assessment|evaluation|assessing|evaluer|evaluent',
  'Decision|deciding|decide|decident|decider|decisionnel|decisionnelle',
  'Learning|apprentissage|learn|learned|apprennent|apprendre',
  'Failure|échec',
  'Organization|organisation|organizational|organisational|organisationnel|organisationnelle',
  'Institution|institutional|institutionnel|institutionnelle',
  'Management|gestion|managerial',
  'Governance|gouvernance',
  'Federation',
  'Leader|dirigeant|executive',
  'Policy|politique|policies',
  'Public|publique',
  'Funding|financement|financing',
  'Resources|ressources|resource|ressource',
  'Indicator|indicateur|metric',
  'Measurement|mesure',
  'Accountability|redevabilité|responsabilisation',
  'Incentive|incitation',
  'Behavior|comportement|behaviour|behavioral|behavioural',
  'Trust|confiance|confidence',
  'Constraint|contrainte',
  'Authority|autorité',
  'Epistemic|épistémique',
  'Teaching|enseignement',
  'Teacher|enseignant|enseignante',
  'Health|santé',
  'Injury|blessure|injuries',
  'Psychology|psychologie|psychological|psychologique',
  'Equity|équité|fairness',
  'Gender|genre',
  'Women|femmes|woman|female|feminin|feminine',
  'Inequality|inégalité|inequalities',
  'Ethics|éthique|ethical',
  'Diversity|diversité',
  'Interview|entretien',
  'Quantitative|quantitatif',
  'Qualitative|qualitatif',
  'Longitudinal|longitudinale',
  'Sampling|échantillonnage',
  'Survey|enquête',
  'NCAA',
  'NIL',
  'RAE',
  'DAQ',
  'HR|RH|hrm',
  'AI|IA',
  'Hockey',
  'Basketball|basket',
  'Men|male|hommes|homme|masculin',
  'Economics|économie|economic|économique',
  'Movement|mouvement',
  'Succession|successeur|successor',
  'Sociology|sociologie|sociological|sociologique',
  'Method|méthode',
  'School|école|scolaire',
  'Inclusion|inclusive|inclusif',
  'Financial|financier|financière',
  'Director|directeur|directrice',
];
const phrases = [
  'Relative age|âge relatif|birth quarter|trimestre de naissance|relative age effect|RAE',
  'Playing time|temps de jeu|playing minutes|minutes played|minutes de jeu|minutage',
  'College sports|sport universitaire|college athletics|student athlete|college athlete|varsity sport|NCAA',
  'NCAA|national collegiate athletic association',
  'Transfer portal|portail des transferts',
  'NIL|name image likeness',
  'Youth academy|centre de formation|football academy|soccer academy',
  'Talent identification|détection des talents|talent detection|identification des talents|scouting',
  'Talent development|développement des talents',
  'Talent management|gestion des talents',
  'Athlete development|développement des athlètes|player development|formation des joueurs',
  'Athlete selection|sélection des athlètes|player selection|selection des joueurs',
  'Development opportunities|opportunités de développement|developmental opportunities',
  'Opportunity allocation|attribution des opportunités|allocation of opportunities|allocation of developmental opportunities',
  'Decision-making|prise de décision|decision making',
  'Decision architecture|architecture de décision|DAQ',
  'Decision quality|qualité des décisions|quality of decisions',
  'Selective sampling|échantillonnage sélectif',
  'Sampling bias|biais d’échantillonnage',
  'Selection bias|biais de sélection|sample selection bias',
  'Confirmation bias|biais de confirmation',
  'Survivorship bias|biais de survie',
  'Self-fulfilling prophecy|prophétie autoréalisatrice|self fulfilling prophecy|self fulfilling prophecies',
  'Organizational learning|apprentissage organisationnel|learning in organizations',
  'Performance feedback|retour sur la performance',
  'Matthew effect|effet Matthieu',
  'Learning trap|piège de l’apprentissage|hot stove effect',
  'Path dependence|dépendance au sentier|path dependency',
  'Exploration and exploitation|exploitation et exploration',
  'Sports governance|gouvernance du sport|sport governance|governance of sport|gouvernance sportive',
  'Sports federation|fédération sportive|sport federation|national governing body|sport governing body',
  'Board of directors|conseil d’administration|governing board',
  'Sports policy|politique sportive|sport policy',
  'Public management|gestion publique|public administration',
  'Adaptive capacity|capacité d’adaptation|capacite adaptative',
  'Performance measurement|mesure de performance|performance measures',
  'Performance indicator|indicateur de performance|performance metrics',
  'Performance management|pilotage de la performance|gestion de la performance',
  'Target gaming|contournement des objectifs|gaming performance|gaming the system',
  'Coaching change|changement d’entraîneur|coach turnover|coach succession|coach dismissal|managerial turnover',
  'Human resources|ressources humaines|human resource management|HRM',
  'Epistemic authority|autorité épistémique',
  'Physical education|éducation physique',
  'Mental health|santé mentale',
  'Case study|étude de cas|case studies',
  'Systematic review|revue systématique',
  'Meta-analysis|méta-analyse|meta analysis|meta analyses',
  'Thematic analysis|analyse thématique',
  'Mixed methods|méthodes mixtes',
  'Artificial intelligence|intelligence artificielle',
  'Literature review|revue de littérature',
  'Cross-sectional study|étude transversale',
  'Randomized trial|randomized controlled trial|randomised trial|randomised controlled trial|essai randomisé|essai contrôlé randomisé',
  'Longitudinal study|étude longitudinale|suivi longitudinal',
  'Cohort study|étude de cohorte',
  'Supply chain|chaîne d’approvisionnement',
  'Social inclusion|inclusion sociale',
  'Financial performance|performance financière',
  'First team|équipe première',
  'Player recruitment|recrutement des joueurs',
];

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe');
const clean = (s: string) =>
  fold(s)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const stop = new Set(
  (
    'a au aux avec ce ces cet cette chez comme comment dans de des du elle elles en entre est et fait font il ils je la le les leur leurs ma mes mon nous ne on ou par pas peut peuvent plus pour pourquoi que quel quelle quelles quels qui sa se ses son sont sur t tu un une vous ' +
    'afin ainsi aussi ont etre ete selon serait sous quand parmi autour avoir partir vers dont sans face lien liens mesure maniere facon trouve trouver pertinente pertinent pertinents pertinentes peux donne manque niveau permet permettent explique expliquer comprendre existe existez influence influencent impact affecte affectent effet effets recherche question article references reference bibliographie travaux etude etudes litterature revue ' +
    'a an and are as at be been being between by can do does did for from has have had how in into is it may of on or our out that the their these this those through to under upon using use was were we what when where which who why will with within without ' +
    'about after all also among both but could during each first its more most not one other over some than they two whether while would i want find papers articles study studies research paper literature effect effects influence affect impact review ' +
    'please give me my you your should might get make makes relevant related references reference bibliography question questions library cards looking search publication publications works published recent latest ' +
    'bibliotheque fiche fiches cherche chercher moi propos aide quoi ensemble recents recentes ' +
    'results resultats result resultat finding findings found show shows data abstract resume scientifique scientific implications analysis analyse analyses based approach perspective ainsi different differences context contexte rapport process processus understanding examine examining'
  ).split(' '),
);
const labels = new Map<string, string>();
const aliases = new Map<string, string>();
function singular(key: string) {
  if (key.length > 5 && key.endsWith('ies')) return key.slice(0, -3) + 'y';
  return key.length > 4 && !/(ss|us|is|as)$/.test(key) ? key.replace(/s$/, '') : key;
}
for (const row of words) {
  const [label, ...forms] = row.split('|');
  const key = singular(fold(label!));
  labels.set(key, label!);
  for (const form of [label!, ...forms]) {
    aliases.set(fold(form), key);
    aliases.set(singular(fold(form)), key);
  }
}
function term(raw: string) {
  const key = singular(raw);
  return aliases.get(raw) ?? aliases.get(key) ?? key;
}
const phraseKeys = new Map<string, string[]>();
const endings = new Set<string>();
const connectors = new Set('de des du d la le les l aux et un une en dans of a the in and'.split(' '));
const pieces = (s: string) =>
  clean(s)
    .split(' ')
    .filter((x) => x && !connectors.has(x))
    .map(term);
for (const row of phrases) {
  const [label, ...forms] = row.split('|');
  const key = '@' + label;
  labels.set(key, label!);
  for (const form of [label!, ...forms]) {
    const parts = pieces(form);
    endings.add(parts.at(-1)!);
    const signature = parts.join(' ');
    const keys = phraseKeys.get(signature) ?? [];
    if (!keys.includes(key)) keys.push(key);
    phraseKeys.set(signature, keys);
  }
}
const broad = new Set(
  pieces(
    'sport athlete team player performance organization management youth training development university age relative football decision talent role',
  ),
);
const natural = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

type Token = { weight: number; label: string };
type Vector = Map<string, Token>;
function add(vector: Vector, key: string, weight: number, label: string) {
  const prev = vector.get(key);
  if (!prev || prev.weight < weight) vector.set(key, { weight, label });
}

function indexField(vector: Vector, text: string, weight: number) {
  if (!text) return;
  const tokens = text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const freq = new Map<string, number>();
  const prefix: string[] = [];
  for (const token of tokens) {
    const raw = fold(token);
    if (!raw || connectors.has(raw)) continue;
    const key = term(raw);
    prefix.push(key);
    if (prefix.length > 4) prefix.shift();
    let signature = '';
    for (let j = endings.has(key) ? prefix.length - 1 : -1; j >= 0; j--) {
      signature = signature ? prefix[j] + ' ' + signature : prefix[j]!;
      for (const phrase of phraseKeys.get(signature) ?? [])
        add(vector, phrase, weight * 1.5, labels.get(phrase)!);
    }
    if (stop.has(raw) || (raw.length < 3 && !aliases.has(raw)) || !/\p{L}/u.test(raw) || raw.length > 50)
      continue;
    const tf = (freq.get(key) ?? 0) + 1;
    freq.set(key, tf);
    // Saturate within a field. Repetition in a long abstract can't outweigh the title.
    const strength = weight * (1 + (0.45 * (tf - 1)) / (tf + 1));
    add(vector, key, strength, raw === 'soccer' ? 'Soccer' : (labels.get(key) ?? natural(token)));
  }
}

// Use only bibliographic material and source-based sections, never examples,
// suggested applications, the review answer or the user's private notebook.
function sourceText(body: string) {
  const sections = body.slice(0, 26000).split(/^#{1,3}\s+/m);
  return sections
    .slice(1)
    .map((section) => {
      const i = section.indexOf('\n');
      if (i < 0) return '';
      const heading = clean(section.slice(0, i));
      const content = section.slice(i + 1);
      if (/^(methods mentioned|methodes mentionnees)$/.test(heading)) {
        // In generated guides only the method names are specific to the paper.
        const methods = [...content.matchAll(/^\*\*([^*\n]+)\*\*/gm)];
        if (methods.length) return methods.map((m) => m[1]).join(' ');
      }
      if (
        !/^(results|findings|selected passage|original excerpt|original reference|full abstract|abstract|methods|approach|(?:research )?question and concepts|what the authors (?:argue|report|found)|resultats|passage repere|notice d origine|resume|methodes mentionnees|demarche|question et concepts|ce que les auteurs avancent)\b/.test(
          heading,
        )
      )
        return '';
      return content.replace(/Original excerpt|Extrait en langue originale|https?:\/\/\S+/gi, ' ');
    })
    .join(' ')
    .slice(0, 4800);
}

type Doc = {
  item: Entry;
  title: string;
  doi: string;
  vector: Vector;
  authors: Set<string>;
};
const cache = new WeakMap<Entry, Doc>();
function describe(item: Entry): Doc {
  const cached = cache.get(item);
  if (cached) return cached;
  const vector: Vector = new Map();
  const doi = item.links.map((link) => doiKey(link.url)).find(Boolean) ?? '';
  indexField(vector, item.title, 3.6);
  if (displayTitle(item) !== item.title) indexField(vector, displayTitle(item), 3.6);
  const relevant = [item.study, item.chatAnalysis].filter(
    (s) => s?.state === 'ready' && (!doi || s.doi === doi),
  );
  const tags = [...item.tags, ...relevant.flatMap((s) => s?.tags ?? [])];
  for (const tag of new Set(tags))
    if (!/^(?:research reading|lecture scientifique)$/i.test(tag)) indexField(vector, tag, 1.95);
  const summaries = new Set([item.summary, ...relevant.map((s) => s?.summary ?? '')]);
  for (const summary of summaries)
    if (!/^(?:Topics in the (?:abstract|full text)|Repères dans (?:le texte|le résumé))/i.test(summary))
      indexField(vector, summary.slice(0, 3800), 1.2);
  for (const body of [item.body, ...relevant.map((s) => s?.body ?? '')])
    if (body.includes('#')) {
      const source = sourceText(body);
      if (!summaries.has(source)) indexField(vector, source, 0.86);
    }
  const authors = new Set(
    clean(item.authors.slice(0, 2500))
      .split(' ')
      .filter((name) => name.length >= 3 && !stop.has(name)),
  );
  const doc = { item, title: clean(item.title), doi, vector, authors };
  cache.set(item, doc);
  return doc;
}

type Hit = { key: string; label: string; value: number };
type Candidate = { score: number; hits: Hit[]; strong: number; manual: boolean };
const empty = (): Candidate => ({ score: 0, hits: [], strong: 0, manual: false });

function reasons(candidate: Candidate) {
  const result: string[] = candidate.manual ? ['Manual link'] : [];
  for (const hit of candidate.hits.sort((a, b) => b.value - a.value)) {
    const name = clean(hit.label);
    if (!result.some((r) => clean(r).includes(name) || name.includes(clean(r)))) result.push(hit.label);
    if (result.length === 3) break;
  }
  return result;
}

function rank(matches: Map<Doc, Candidate>, limit: number, source?: Doc) {
  if (limit <= 0) return [];
  const seen = new Set<string>();
  const results: Match[] = [];
  const identity = (d: Doc) => d.doi || (d.title.length > 15 ? d.title + ' ' + d.item.year : d.item.id);
  if (source) seen.add(identity(source));
  const sorted = [...matches].sort(
    ([a, x], [b, y]) =>
      Number(y.manual) - Number(x.manual) ||
      y.score - x.score ||
      b.item.year.localeCompare(a.item.year, 'en-US') ||
      displayTitle(a.item).localeCompare(displayTitle(b.item), 'en-US'),
  );
  for (const [doc, candidate] of sorted) {
    const key = identity(doc);
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      item: doc.item,
      manual: candidate.manual,
      score: candidate.score,
      reasons: reasons(candidate),
    });
    if (results.length >= limit) break;
  }
  return results;
}

export function buildDiscovery(items: Entry[]) {
  const docs = new Map<string, Doc>();
  const postings = new Map<string, Doc[]>();
  const manual = new Map<string, Set<string>>();
  function connect(from: string, to: string) {
    if (!manual.has(from)) manual.set(from, new Set());
    manual.get(from)!.add(to);
  }
  function addPosting(term: string, doc: Doc) {
    const row = postings.get(term) ?? [];
    row.push(doc);
    postings.set(term, row);
  }
  for (const item of items) {
    if (item.archived || (item.watch && item.watch.state !== 'saved') || docs.has(item.id)) continue;
    const doc = describe(item);
    docs.set(item.id, doc);
    for (const key of doc.vector.keys()) addPosting(key, doc);
    for (const name of doc.authors) addPosting('author:' + name, doc);
    if (doc.doi) addPosting('doi:' + doc.doi, doc);
    if (item.year) addPosting('year:' + item.year, doc);
    if (item.domain && item.domain !== 'Unclassified') addPosting('domain:' + clean(item.domain), doc);
    for (const id of item.related) {
      if (id === item.id) continue;
      connect(item.id, id);
      connect(id, item.id);
    }
  }

  function idf(key: string) {
    const n = postings.get(key)?.length ?? 0;
    return Math.min(4.5, 0.5 + Math.log((docs.size + 1) / (n + 0.5)));
  }

  function search(query: string, limit = 50): Match[] {
    const q = query.trim().slice(0, 2000);
    const text = clean(q);
    const doi = doiKey(q);
    const tokens: Vector = new Map();
    if (doi) add(tokens, 'doi:' + doi, 5, 'Exact DOI');
    else {
      indexField(tokens, q, 1);
      if (tokens.has('@NCAA')) tokens.delete('@College sports');
      if (postings.has('domain:' + text)) add(tokens, 'domain:' + text, 0.55, 'Same domain');
      for (const word of text.split(' ')) {
        if (postings.has('author:' + word))
          add(tokens, 'author:' + word, 1.5, 'Author · ' + natural(word));
        if (/^(19|20)\d{2}$/.test(word)) add(tokens, 'year:' + word, 0.6, word);
      }
    }
    const matches = new Map<Doc, Candidate>();
    const specific = (key: string) => !broad.has(key) && !key.startsWith('year:');
    const keys = [...tokens.keys()];
    const focus = keys.some((key) => specific(key) && postings.has(key));
    const phrase = keys.some((key) => key.startsWith('@') && postings.has(key));
    for (const [key, token] of tokens) {
      const importance = token.weight * idf(key) * (specific(key) ? 1 : 0.42);
      for (const doc of postings.get(key) ?? []) {
        // A saved reading list often has the query itself as its title.
        // It belongs on the map, but is not another bibliographic reference.
        if (doc.item.kind === 'Bibliography' || doc.item.kind === 'Note') continue;
        const hit = matches.get(doc) ?? empty();
        const value = importance * (doc.vector.get(key)?.weight ?? 2.5);
        hit.score += value;
        hit.hits.push({ key, value, label: token.label });
        if (specific(key)) hit.strong++;
        matches.set(doc, hit);
      }
    }
    for (const [doc, hit] of matches) {
      const only = hit.hits.length === 1 ? hit.hits[0]?.key : undefined;
      // If we can match the concept, a lone, incidental word in a summary
      // should not be enough to recommend the paper.
      const partial =
        phrase &&
        only &&
        !only.includes(':') &&
        !only.startsWith('@') &&
        (doc.vector.get(only)!.weight < 1.8 || keys.length <= 3);
      if (partial || (!hit.strong && (focus || (tokens.size > 1 && only?.startsWith('year:'))))) {
        matches.delete(doc);
        continue;
      }
      hit.score *= 1 + Math.log(hit.hits.length) * 0.75;
      if (!doi && text.length > 5 && doc.title.includes(text)) hit.score += 6;
    }
    return rank(matches, limit);
  }

  function neighbors(id: string, limit = 8): Match[] {
    const source = docs.get(id);
    if (!source || limit <= 0) return [];
    const matches = new Map<Doc, Candidate>();
    for (const other of manual.get(id) ?? []) {
      const doc = docs.get(other);
      if (doc) matches.set(doc, { ...empty(), manual: true, score: 1 });
    }
    const seeds = [...source.vector]
      .filter(([key]) => !broad.has(key))
      .sort(([a, x], [b, y]) => y.weight * idf(b) - x.weight * idf(a))
      .slice(0, 28);
    for (const [key, token] of seeds) {
      const weight = idf(key);
      for (const doc of postings.get(key) ?? []) {
        if (doc === source) continue;
        const other = doc.vector.get(key)!;
        const hit = matches.get(doc) ?? empty();
        const value = weight * Math.sqrt(token.weight * other.weight);
        hit.score += value;
        if (key.startsWith('@') || Math.min(token.weight, other.weight) >= 1.8) hit.strong++;
        hit.hits.push({ key, value, label: token.label });
        matches.set(doc, hit);
      }
    }
    for (const [doc, hit] of matches) {
      if (!hit.manual && !hit.strong && hit.hits.length < 2) {
        matches.delete(doc);
        continue;
      }
      if (
        source.item.domain &&
        source.item.domain !== 'Unclassified' &&
        source.item.domain === doc.item.domain
      )
        hit.score *= 1.12;
      hit.score *= 1 + Math.log(1 + hit.hits.length) * 0.55;
    }
    return rank(matches, limit, source);
  }

  return { search, neighbors };
}
