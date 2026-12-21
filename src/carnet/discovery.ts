import { doiKey } from './references.ts';
import type { Entry } from './types.ts';

export type Match = { item: Entry; score: number; reasons: string[]; manual: boolean };
export type Discovery = ReturnType<typeof buildDiscovery>;

// Terms in the same row share a search key. Longer concepts are indexed in
// addition to their words, so “relative age” is more specific than “age”.
const words = [
  'Sport|sportif|sportive|sporting',
  'Athlète|athlete|athletic|athletics',
  'Joueur|player|joueuse',
  'Football|soccer|footballeur|footballeuse',
  'Équipe|team|squad',
  'Entraîneur|coach|coaches|coaching|entraineuse',
  'Entraînement|training|entrainements',
  'Jeunes|youth|young|jeune|junior',
  'Université|college|collegiate|intercollegiate|university|universities|universitaire',
  'Académie|academy|academies',
  'Talent|talentueux|talented',
  'Sélection|select|selecting|selected|selectionner|selectionnent|selector|selectionneur',
  'Recrutement|recruitment|recruit|recruiting|hiring|recruter',
  'Mobilité|mobility',
  'Transfert|transfer|transferred|transferring',
  'Carrière|career',
  'Parcours|pathway',
  'Maturation|maturity|maturite',
  'Naissance|birth',
  'Relatif|relative',
  'Développement|development|developmental|developpemental|developpementale|developper',
  'Opportunité|opportunity|opportunities|occasion',
  'Accès|access',
  'Attribution|allocation|allocate|allocating|allocated|repartition|attribuer|attribuent|attribue|repartir|assignment|assigning|assigned|confier|confient',
  'Responsabilité|responsibility|responsibilities',
  'Tâche|task',
  'Rôle|roles',
  'Incertitude|uncertainty|uncertain|incertain',
  'Jugement|judgment|judgement|judging',
  'Preuves|evidence|preuve',
  'Biais|bias|biases|biased|biaise',
  'Potentiel|potential',
  'Évaluation|assessment|assessing|evaluation|evaluer|evaluent',
  'Décision|deciding|decide|decident|decider|decisionnel|decisionnelle',
  'Apprentissage|learning|learn|learned|apprennent|apprendre',
  'Échec|failure',
  'Organisation|organization|organizational|organisational|organisationnel|organisationnelle',
  'Institution|institutional|institutionnel|institutionnelle',
  'Gestion|management|managerial',
  'Gouvernance|governance',
  'Fédération|federation',
  'Dirigeant|leader|executive',
  'Politique|policy|policies',
  'Public|publique',
  'Financement|funding|financing',
  'Ressources|resource|ressource',
  'Indicateur|indicator|metric',
  'Mesure|measurement',
  'Redevabilité|accountability|responsabilisation',
  'Incitation|incentive',
  'Comportement|behavior|behaviour|behavioral|behavioural',
  'Confiance|trust|confidence',
  'Contrainte|constraint',
  'Autorité|authority',
  'Épistémique|epistemic',
  'Enseignement|teaching',
  'Enseignant|teacher|enseignante',
  'Santé|health',
  'Blessure|injury|injuries',
  'Psychologie|psychology|psychological|psychologique',
  'Équité|equity|fairness',
  'Genre|gender',
  'Femmes|woman|women|female|feminin|feminine',
  'Inégalité|inequality|inequalities',
  'Éthique|ethics|ethical',
  'Diversité|diversity',
  'Entretien|interview',
  'Quantitatif|quantitative',
  'Qualitatif|qualitative',
  'Longitudinal|longitudinale',
  'Échantillonnage|sampling',
  'Enquête|survey',
  'NCAA',
  'NIL',
  'RAE',
  'DAQ',
  'RH|hrm',
  'IA|ai',
  'Hockey',
  'Basketball|basket',
];
const phrases = [
  'Âge relatif|relative age|birth quarter|trimestre de naissance|relative age effect|RAE',
  'Temps de jeu|playing time|playing minutes|minutes played|minutes de jeu|minutage',
  'Sport universitaire|college athletics|college sports|student athlete|college athlete|varsity sport|NCAA',
  'NCAA|national collegiate athletic association',
  'Portail des transferts|transfer portal',
  'NIL|name image likeness',
  'Centre de formation|youth academy|football academy|soccer academy',
  'Détection des talents|talent identification|talent detection|identification des talents|scouting',
  'Développement des talents|talent development',
  'Gestion des talents|talent management',
  'Développement des athlètes|athlete development|player development|formation des joueurs',
  'Sélection des athlètes|athlete selection|player selection|selection des joueurs',
  'Opportunités de développement|developmental opportunities|development opportunities',
  'Attribution des opportunités|opportunity allocation|allocation of opportunities|allocation of developmental opportunities',
  'Prise de décision|decision making',
  'Architecture de décision|decision architecture|DAQ',
  'Qualité des décisions|decision quality|quality of decisions',
  'Échantillonnage sélectif|selective sampling',
  'Biais d’échantillonnage|sampling bias',
  'Biais de sélection|selection bias|sample selection bias',
  'Biais de confirmation|confirmation bias',
  'Biais de survie|survivorship bias',
  'Prophétie autoréalisatrice|self fulfilling prophecy|self fulfilling prophecies',
  'Apprentissage organisationnel|organizational learning|learning in organizations',
  'Retour sur la performance|performance feedback',
  'Effet Matthieu|Matthew effect',
  'Piège de l’apprentissage|learning trap|hot stove effect',
  'Dépendance au sentier|path dependence|path dependency',
  'Exploitation et exploration|exploration and exploitation',
  'Gouvernance du sport|sport governance|governance of sport|gouvernance sportive',
  'Fédération sportive|sport federation|national governing body|sport governing body',
  'Conseil d’administration|board of directors|governing board',
  'Politique sportive|sport policy',
  'Gestion publique|public management|public administration',
  'Capacité d’adaptation|adaptive capacity|capacite adaptative',
  'Mesure de performance|performance measurement|performance measures',
  'Indicateur de performance|performance indicator|performance metrics',
  'Pilotage de la performance|performance management|gestion de la performance',
  'Contournement des objectifs|target gaming|gaming performance|gaming the system',
  'Changement d’entraîneur|coach turnover|coach succession|coaching change|coach dismissal|managerial turnover',
  'Ressources humaines|human resources|human resource management|HRM',
  'Autorité épistémique|epistemic authority',
  'Éducation physique|physical education',
  'Santé mentale|mental health',
  'Étude de cas|case study|case studies',
  'Revue systématique|systematic review',
  'Méta-analyse|meta analysis|meta analyses',
  'Analyse thématique|thematic analysis',
  'Méthodes mixtes|mixed methods',
  'Intelligence artificielle|artificial intelligence',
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
    'about after all also among both but could during each first its more most not one other over some than they two whether while would i want find papers articles study studies study research paper literature effect effects influence affect impact review ' +
    'results resultats result findings found show data abstract resume scientifique scientific implications analysis analyse analyses based approach perspective ainsi different differences context contexte rapport process processus understanding examine examining'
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
    add(vector, key, strength, labels.get(key) ?? natural(token));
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
      if (
        !/^(resultats|passage repere|notice d origine|resume|abstract|findings|demarche|question et concepts|ce que les auteurs avancent)\b/.test(
          heading,
        )
      )
        return '';
      return section.slice(i + 1).replace(/Extrait en langue originale|https?:\/\/\S+/gi, ' ');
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
  const relevant = [item.study, item.chatAnalysis].filter(
    (s) => s?.state === 'ready' && (!doi || s.doi === doi),
  );
  const tags = [...item.tags, ...relevant.flatMap((s) => s?.tags ?? [])];
  for (const tag of new Set(tags))
    if (!/^lecture scientifique$/i.test(tag)) indexField(vector, tag, 1.95);
  const summaries = new Set([item.summary, ...relevant.map((s) => s?.summary ?? '')]);
  for (const summary of summaries)
    if (!/^Repères dans (le texte|le résumé)/i.test(summary))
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
  const result: string[] = candidate.manual ? ['Lien manuel'] : [];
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
      b.item.year.localeCompare(a.item.year) ||
      a.item.title.localeCompare(b.item.title, 'fr'),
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
    if (item.domain && item.domain !== 'À classer') addPosting('domain:' + clean(item.domain), doc);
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
    if (doi) add(tokens, 'doi:' + doi, 5, 'DOI exact');
    else {
      indexField(tokens, q, 1);
      if (tokens.has('@NCAA')) tokens.delete('@Sport universitaire');
      if (postings.has('domain:' + text)) add(tokens, 'domain:' + text, 0.55, 'Même domaine');
      for (const word of text.split(' ')) {
        if (postings.has('author:' + word))
          add(tokens, 'author:' + word, 1.5, 'Auteur · ' + natural(word));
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
        if (doc.item.kind === 'Bibliographie' || doc.item.kind === 'Note') continue;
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
        source.item.domain !== 'À classer' &&
        source.item.domain === doc.item.domain
      )
        hit.score *= 1.12;
      hit.score *= 1 + Math.log(1 + hit.hits.length) * 0.55;
    }
    return rank(matches, limit, source);
  }

  return { search, neighbors };
}
