import type { Entry, Study } from './types.ts';

export type Recall = { kind: string; question: string; answer: string; evidence?: string };

const normalized = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[‐‑–—-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// These prompts were written by the original extractive reader. Its last six
// questions refer to examples that were visible only on the article page.
export function isLegacyQuestion(question: string, answer?: string): boolean {
  if (answer !== undefined && oldGuidePairs.get(question) === answer) return true;
  const q = normalized(question);
  return (
    /^(?:which|what) (?:word|term) is missing (?:from|in) (?:this|the) (?:excerpt|passage)/.test(
      q,
    ) ||
    /^(?:what (?:sample sizes|participant counts) does the document|which method is mentioned in)/.test(
      q,
    ) ||
    /^(?:quel (?:terme|mot) manque dans ce passage|quels effectifs le document|quelle demarche est mentionnee dans)/.test(
      q,
    ) ||
    /^(?:quelle comparaison permettrait de situer une selection liee a l.age relatif|pourquoi la meme vente peut elle conduire a deux jugements sur la formation|que faudrait il verifier avant d.attribuer au transfert le gain de temps de jeu|pourquoi le bilan ne permet il pas de classer toutes les joueuses dans cet exercice|quelle information manque pour comparer les salaries ecartes aux deux salaries promus|quelle comparaison aiderait a comprendre l.ecart final dans cet exemple)\s*\?$/.test(
      q,
    )
  );
}

// Each vignette is a teaching example. No author, effect, number or result
// from a vignette is presented as evidence from the paper.
type Exercise = [RegExp, string, string];
const cases: Exercise[] = [
  [
    /relative age|age relatif|birth (?:date|quarter|month)|trimestre de naissance|\brae\b/,
    'In a U15 tryout, 60% of the players who made the team were born in the first half of the year. The same was true of 60% of applicants. Where would you look for selection bias?',
    'If everyone who applied got a tryout, both birth groups made the team at the same rate. The imbalance may have started earlier. Compare invitation rates for each group of eligible players. Then compare how often players in each group made the team after trying out.',
  ],
  [
    /bio banding|peak height velocity|maturat|biological age|maturity/,
    'Two 14-year-old players are six months apart. The younger one wins most one-on-one duels and has already gone through the fastest phase of his growth spurt. Why might grouping players by birth year still give one an advantage?',
    'Chronological age and biological maturity can put the same players in a different order. To assess decision-making, include situations where size and strength matter less. Repeat the assessments as the players grow.',
  ],
  [
    /transfer portal|athlete (?:transfer|mobility)|player transfer|transfert de joueurs?|mobilite des athletes/,
    'A player doubles her minutes after transferring to another team. The starter at her position just left. How could you tell whether she improved or simply had more opportunities to play?',
    'Compare players of similar initial ability who transferred into open positions with those who joined teams with established starters. Check how the players performed on the same task before and after transferring. More minutes alone could reflect the opening.',
  ],
  [
    /name image|name, image|\bnil\b|student athlete compensation/,
    'After a change in rules on athletes’ name, image, and likeness rights, more top recruits sign with a handful of colleges. How would you check whether recruiting was already becoming more concentrated?',
    'Trace recruiting trends before the rule change. Then compare programs where the change created different opportunities for sponsorship deals. Athletic budgets and past records can also attract recruits.',
  ],
  [
    /\bncaa\b|colleg(?:e|iate) athletics|sport universitaire|college sports|intercollegiate/,
    'Two college teams follow the same rules. Only one gives first-year athletes leadership roles. Where would you look for the reason?',
    'Check who is eligible under the rules and how the coaches choose among eligible players. With similar roster sizes and competition for spots, compare who nominates players, who assigns roles, and when the staff can revisit those decisions.',
  ],
  [
    /coach(?:ing)? (?:turnover|replacement|dismissal|succession|change)|managerial (?:change|turnover|succession)|succession|licenciement|changement d.entraineur|sacking/,
    'A team replaces its coach after six losses and returns to its usual level of play. What would you compare that rebound with to estimate the effect of the coaching change?',
    'Look for similarly skilled teams that went through equally bad losing streaks and kept their coaches. Account for the strength of their opponents and players returning from injuries. The team might have returned to its usual level under the same coach.',
  ],
  [
    /gaming|cream skimming|creaming|management public|performance (?:regime|measurement|indicator|target|management|information)|accountability|indicateurs? de performance|public management/,
    'A federation funds academies based on the share of players who advance to the first team. That share goes up, but academies admit fewer beginners. How could you tell whether the training improved?',
    'Compare the progress of players who started at similar skill levels. Check which applicants no longer get in. Raising the bar for admission could increase the share who advance even if the training stays the same.',
  ],
  [
    /epistemic|epistemique|professional vision|video (?:analysis|feedback)|analyse video|autorite pedagogique/,
    'Players speak often during film sessions, but the coach decides what the footage shows. What would count as evidence that players also influence how the team interprets a play?',
    'Look at a specific disagreement. Can a player offer a different account, back it up with footage, and change the coach’s assessment or the next drill? Speaking time alone can’t tell you that.',
  ],
  [
    /hot stove|exploration|exploitation|myopia of learning|learning trap|apprentissage organisationnel|organi[sz]ational learning|learning from/,
    'A coaching staff drops a play after two failed attempts. At the end of the season, the coaches say they’ve never seen it work. How might their own decision reinforce that belief?',
    'Dropping the play eliminates chances to see it succeed. Trying it several more times under comparable conditions would help distinguish a persistent problem from a rough start.',
  ],
  [
    /talent management|gestion des talents|high potential|human resources?|talent pool|promotability|acces aux responsabilites|access to leadership|internal mobility|opportunity allocation/,
    'A company reserves challenging assignments for employees it rates as having high potential. Six months later, they outperform their peers. How could you separate the accuracy of the prediction from the effect of the assignments?',
    'Measure everyone’s initial performance. Give some employees who weren’t selected comparable assignments with the same support. The gap after six months could reflect initial ability, experience gained on the job, or both.',
  ],
  [
    /sampling bias|selection bias|self confirming|selective labels|selection des preuves|confirmation bias|biais de selection|survivorship/,
    'A scout claims to have picked almost everyone who went on to play professionally. He only tracks the players he selected. What error might he miss?',
    'He won’t see players he passed over who turned pro elsewhere. Track both selected and rejected players. Even then, they may have had different opportunities after the decision, which complicates the comparison.',
  ],
  [
    /talent|player development|athlete development|selection|scouting|academ(?:y|ies)\b|centre[s]? de formation|parcours et selection/,
    'A club claims its tests identify future starters. Players with high scores also get more playing time from day one. What comparison might challenge the club’s claim?',
    'Have players just above and below the selection cutoff perform the same task for the same amount of time. If their rankings change, the record of who started may partly reflect the opportunities they received after testing.',
  ],
  [
    /dual career|double carriere|career transition|retraite sportive|career end|dropout|transition|reconversion|retiremen/,
    'A career transition program reports a high employment rate among former athletes who completed follow-up. Whose experience is missing, and how might that affect the results?',
    'The report leaves out people who dropped out or didn’t respond. If athletes who struggle most are more likely to drop out, the employment rate may look too high. Track outcomes for everyone who enrolled.',
  ],
  [
    /governance|gouvernance|federation|board of directors|governing bod|sport polic|resource dependence/,
    'A federation’s board approves every proposal its executives submit. How could you tell whether the board genuinely agrees or has little say?',
    'Trace how items get on the agenda. Who can propose alternatives? Which proposals did executives withdraw? Did any objections change a proposal? The voting record fits either explanation.',
  ],
  [
    /decision|judg(?:e)?ment|heuristic|uncertaint|jugement|rationality|incertitude/,
    'A coach starts a goalkeeper who later makes a costly mistake. What information would you use to assess the coach’s original decision?',
    'Reconstruct the options, criteria, and observations available before the game. Was another choice more promising at that point? The mistake tells us little about how the other goalkeeper would have played.',
  ],
  [
    /encadrement sportif|coach|entraineur|feedback|enseignement|pedagog|motor learning|apprentissage et autorite/,
    'A player completes a drill with help from her coach. How could you check whether she can make the same decision on her own during a game?',
    'Try a similar drill later without prompting, then change where the defenders stand. Immediate success may depend on coaching cues. The later drill tests retention, and the new setup tests whether the skill transfers.',
  ],
  [
    /social justice|diversit|gender|racism|discrimination|inequalit|inegalit|equity|equite|sociologie et ethique|inclusion/,
    'Women and men hold equal numbers of leadership positions at a club, but the same few people make almost every budget decision. How would you assess how power is shared?',
    'Identify who can propose, change, or veto spending. Compare people in similar roles to see what authority they have and how they use it. Seat counts alone tell you little about who shapes decisions.',
  ],
  [
    /mental health|mental illness|sante mentale|anxiet|burnout|wellbeing|well being|psycholog|motivation/,
    'More athletes report distress after a counseling service opens. How could you tell whether well-being declined or athletes felt more comfortable speaking up?',
    'Compare requests for counseling with repeated anonymous surveys conducted under the same conditions. If requests rise while anonymous reports of distress hold steady, athletes may face fewer barriers to seeking help.',
  ],
  [
    /injur|blessure|concussion|rehabilitation|training load|charge d.entrainement/,
    'Starters sustain more injuries than substitutes over a season. Why account for time spent playing before drawing a conclusion?',
    'Starters may spend many more minutes at risk. Compare injuries per hour of exposure, separating games from practice. The two groups could have the same hourly injury rate even if starters sustain more injuries overall.',
  ],
  [
    /biomechan|gait|kinematic|mouvement|motor control|divergence exponent|reliability|fiabilite/,
    'Measurements of the same movement differ before and after practice. How would you check whether the change exceeds normal measurement variability?',
    'Repeat the measurement under comparable conditions without a practice session in between. Compare the observed change with that usual variation. Check that the protocol and equipment stayed the same.',
  ],
  [
    /leadership|team captain|head coach|capitaine/,
    'Two teams perform well under the same leader at different times. How would you separate the leader’s influence from the resources each club had?',
    'Look at each team before and after the leader arrived, changes in resources, and what happened to the first team after the leader left. Check which practices the leader brought to both clubs.',
  ],
  [
    /marketing|economi[ce]s? du sport|sponsor|ticket sales|attendance|sports? econom|spectator|fan engagement/,
    'Ticket sales rise after a marketing campaign launches just before a rivalry game. How would you isolate the campaign’s effect?',
    'Compare games with similar fan interest, ticket prices, and seating capacity. If possible, compare similar audiences who did and didn’t see the campaign. The rivalry itself might explain the jump in sales.',
  ],
  [
    /performance sportive|athletic performance|sport(?:s|ing)? performance|match (?:analysis|performance)|playing time|temps de jeu|expected goals|goal threat/,
    'A forward scores twice as many goals after changing roles. How would you tell whether her finishing improved or she got better scoring chances?',
    'Compare shots per minute, shot difficulty, and conversion rates for shots of similar difficulty. A player who receives the ball closer to goal may score more often without getting better at finishing the same kinds of chances.',
  ],
];

// A method mentioned in a guide may belong to another paper. Keep every
// methodological challenge conditional or hypothetical.
const methods: Exercise[] = [
  [
    /meta ?analys/,
    'A meta-analysis finds a positive average effect. What would you check before applying the finding to a particular college team?',
    'Look at how much the effects vary and which populations the studies cover. If results differ by level of play, even a precise estimate of the overall average may tell you little about a college team.',
  ],
  [
    /systematic review|scoping review|literature review|revue (?:systematique|de litterature)/,
    'A review finds very few studies of female athletes. How could you tell whether the research is scarce or the review’s criteria excluded relevant studies?',
    'Check the databases, search terms, languages, and reasons for excluding studies. See whether a broader search turns up relevant work. The original search strategy may explain why the review included so few studies.',
  ],
  [
    /randomi[zs]ed|randomise/,
    'In a randomized trial, participants who feel least comfortable with the intervention tend to leave the treatment group. Why might the final comparison be misleading?',
    'Random assignment makes groups comparable on average at the start. Selective dropout can upset that balance. Compare the baseline characteristics of people who left and those who stayed, then test how different assumptions about the missing data affect the result.',
  ],
  [
    /interviews?|entretiens?|entrevues?/,
    'After selecting a team, the coaches say they all used the same criteria. What records could help you check their account?',
    'Compare the stated criteria with dated evaluations from before the selection and the choices the coaches actually made. What coaches learned later may color their recollections in an interview.',
  ],
  [
    /cross sectional|etude transversale/,
    'A cross-sectional survey links confidence and playing time. What are two possible explanations? When would you measure each variable to help tell them apart?',
    'Confidence may encourage players to take on bigger roles, and more playing time may boost confidence. Measure both before and after several lineup decisions. The sequence helps narrow the possibilities, though a third factor could affect both.',
  ],
  [
    /longitudinal|cohort study|etude de cohorte/,
    'In a longitudinal study, the average score rises each season. How would you check whether individual participants are improving?',
    'Track each person’s scores over time, then compare people who joined the study with those who left. If lower performers drop out, the average can rise even when nobody improves.',
  ],
  [
    /surveys?|questionnaires?|enquete/,
    'Most responses to a survey about the fairness of a selection process come from people who made the cut. Which way might that skew the results?',
    'If rejected applicants see the process as less fair, their low response rate may make satisfaction look too high. The direction of bias depends on their views. Compare response rates by selection outcome and follow up with the underrepresented group.',
  ],
  [
    /case stud(?:y|ies)|etudes? de cas/,
    'A change works at a professional club. What second case would you choose to see whether the same approach could work with fewer resources?',
    'Choose a club with a similar problem and a similar way of organizing the work, but fewer resources. Check whether it can still carry out the step that links the change to the outcome. Different processes can produce the same result.',
  ],
  [
    /conceptual|theoretical|theorique|conceptuel/,
    'Two theories explain the same outcome. What observation could help you tell them apart?',
    'Look for a point where their predictions diverge. For example, a coach might trust a player more after the player improves, or that trust might come first. Dated assessments before and after the coach gives the player a bigger role could help establish the sequence.',
  ],
  [
    /thematic analysis|analyse thematique|coding|codage/,
    'A theme comes up repeatedly in interviews. How much does the number of mentions tell you about its influence on decisions?',
    'One person may repeat an idea, or the interviewer’s questions may prompt it. Look for cases where a decision conflicts with what people said, then compare the explanations with records of the decision.',
  ],
];

function reading(passage: string, title: string): Recall {
  // The excerpt is an answer key, never a source for a fabricated translation.
  const evidence = '“' + passage + '”';
  const s = normalized(passage);
  const make = (question: string, answer: string): Recall => ({
    kind: 'Comprehension',
    question,
    answer,
    evidence,
  });
  if (
    /\b(no significant|not significant|non significant|did not differ|no statistically|aucune? (?:association|difference|effet)|pas de difference|non significati)/.test(
      s,
    )
  )
    return make(
      'What difference did the researchers look for? Why would it be risky to conclude that the outcomes are equivalent?',
      'A study can miss a meaningful difference. To establish equivalence, researchers would need to define how small a difference would count as negligible and show that their estimates are precise enough to rule out larger differences.',
    );
  if (
    /relative age|age relatif|birth quarter|trimestre de naissance/.test(title) &&
    /born|birth|older|younger|trimestre|selection|surrepresen|overrepresen/.test(s)
  )
    return make(
      'What stage of an athlete’s career does the excerpt describe? What else would you need to explain a difference by birth month?',
      'Locate the group in the selection process. The mix of birth months among selected players may reflect who applied, how coaches screened applicants, or who dropped out. Follow players from one stage to the next to identify where the imbalance appears.',
    );
  if (
    /transfer portal|transfer student|athlete transfer|transfert de joueurs?/.test(title) &&
    /portal|transfer|transfert|mobilit/.test(s)
  )
    return make(
      'Which step in the transfer process did the researchers observe? What would be premature to conclude about what happened next?',
      'Wanting to leave, entering the portal, joining a new team, and getting playing time are separate steps. Check which step the excerpt actually documents for the athletes.',
    );
  if (
    /\b(associated|association between|correlat|relation between|relationship between|linked to|associe|lien entre)/.test(
      s,
    )
  )
    return make(
      'What relationship does the excerpt describe? How could it arise without one factor directly affecting the other?',
      'Identify the two factors and the direction of the relationship, if stated. A common cause could affect both. For example, experience might influence both confidence and performance. An association alone can’t distinguish these explanations.',
    );
  if (
    /\b(perceptions?|perceived|believ|interview|respondents?|entretiens?|discours|declarent|percoivent|estiment|self report)/.test(
      s,
    )
  )
    return make(
      'Whose perspective does the article describe? What observation could help you check that account?',
      'Identify who spoke and what they reported. Their account tells you how they experienced events. To check how a decision unfolded, compare that account with a dated record of the same decision.',
    );
  if (
    /\b(propose|proposent|argue|postulat|hypothesi|hypothes[ez]|theoretical|conceptual|conceptuel|theorique|we develop|we present)/.test(
      s,
    )
  )
    return make(
      'What idea do the authors propose? What prediction could distinguish it from another explanation?',
      'State the idea in your own words and identify where the predictions diverge. For example, if a decision changes opportunities to learn, a gap in progress should appear afterward. An initial advantage should be visible before the decision.',
    );
  if (
    /selection|development|talent|recruit|recrutement/.test(title) &&
    /predict|potential|success|succeed|reussite|avenir|future|performance/.test(s)
  )
    return make(
      'How does the excerpt define success? How does that choice affect what you can infer about potential?',
      'Making a team, getting playing time, and doing well on a task are distinct outcomes. A test can reproduce coaches’ choices without predicting who will improve given equal opportunities. If the excerpt leaves the criterion unclear, check how the article defines it.',
    );
  if (
    /organi[sz]ational learning|apprentissage organisationnel|organizational change/.test(title) &&
    /learning|routines?|knowledge|experience|apprenti|connaissance/.test(s)
  )
    return make(
      'Who is learning in this example? What evidence would show that the change lasts after the people involved leave?',
      'An individual can gain knowledge without changing how a group works. A routine that stays in place after the person in charge leaves would be evidence that others learned it too.',
    );
  if (
    /performance management|performance information|performance indicators?|public management/.test(
      title,
    ) &&
    /targets?|performance|measur|outcomes?|indicators?|mesure|indicateur/.test(s)
  )
    return make(
      'What does the excerpt measure? What else would you check to see whether service quality changed in the same direction?',
      'Connect the measure to the intended benefit for the people served. For example, turning away complex cases can shorten average wait times for accepted cases. Check how many people were turned away and who they were.',
    );
  if (
    /\b(higher|lower|compared|greater|more likely|less likely|than|difference|decrease|increase|change over|superieur|inferieur|davantage|plus eleve|plus faible|comparaison|evolution)/.test(
      s,
    )
  )
    return make(
      'What groups or time periods does the article compare? What changed, and which conclusion would go too far?',
      'Identify the measure, the point of comparison, and the direction of the difference if stated. The difference alone can’t establish its cause. The groups may have differed at the outset or changed in composition over time.',
    );
  if (
    /\b(may|could|might|suggest|suggests|suggere|pourrait|implications?|recommend|should|recommand)/.test(
      s,
    )
  )
    return make(
      'What do the authors suggest? Which part of their reasoning would you want to check before changing a practice?',
      'Separate what the authors observed from what they think might follow. To test a proposed change, specify who would experience it and what outcome you would expect if it worked.',
    );
  if (
    /\b(aim|objective|purpose|we examine|we explore|investigat|objectif|nous examinons|cherche a|vise a)/.test(
      s,
    )
  )
    return make(
      'What question does the study aim to answer? What observation could help answer it?',
      'A stated objective tells you what the researchers set out to study. To describe the evidence they would need, identify who or what they would observe and what result would support one explanation over another.',
    );
  if (
    /\b(themes?|patterns?|identified|emerged|categories|dimensions?|barriers?|factors?|facteurs?|identifie|degagent)/.test(
      s,
    )
  )
    return make(
      'What distinction does the article make? How would you explain its practical value to a colleague?',
      'Use a distinction the excerpt actually draws. Describe two situations where that distinction would lead to different decisions. Identifying categories alone doesn’t establish which ones matter most.',
    );
  return make(
    'How would you explain this passage to a colleague? What detail would keep them from applying it too broadly?',
    'Check that your explanation preserves who or what the passage concerns, what it says, and under what conditions. If the population or setting is unclear, verify it before applying the idea to another team.',
  );
}

const findExercise = (bank: Exercise[], clues: string[]) => {
  for (const clue of clues) {
    if (!clue) continue;
    const exercise = bank.find(([pattern]) => pattern.test(clue));
    if (exercise) return exercise;
  }
};

const excerpt =
  /(?:Original excerpt|Extrait en langue originale)\s*[“«"]\s*([^\n]{10,900}?)\s*[”»"]\s*$/im;

// Shared with the DOI reader. Restrict matching to scientific content. The
// notice appended by the importer and the invented example must stay separate.
export function guideQuestions(
  title: string,
  body: string,
  domain = '',
  tags: string[] = [],
): Recall[] {
  const guide = body
    .slice(0, 9000)
    .split(
      /^## (?:Hypothetical example|Fictional example|Original reference|Exemple fictif|Notice d[’']origine)/im,
      1,
    )[0]!;
  const quote = excerpt.exec(guide)?.[1]?.trim() ?? '';
  const methodText =
    guide
      .split(/^## (?:Methods mentioned|Méthodes mentionnées)\s*$/im, 2)[1]
      ?.split(/^## /m, 1)[0] ?? '';
  const labels = [...methodText.matchAll(/\*\*([^*\n]{2,80})\*\*/g)]
    .map((match) => match[1])
    .join(' ');
  const heading = normalized(title);
  const passage = normalized(quote);
  const topic = findExercise(cases, [
    heading,
    passage,
    normalized(domain),
    normalized(tags.join(' ')),
  ]);
  const method = findExercise(methods, [
    heading,
    normalized(labels),
    passage,
    normalized(tags.join(' ')),
  ]);
  const questions: Recall[] = [];
  if (quote) {
    const result = reading(quote, heading);
    const translated = /^English translation of the excerpt\n\n([^\n]+)\n\nOriginal excerpt$/m.exec(guide)?.[1];
    if (translated) result.evidence = 'English translation: ' + translated;
    questions.push(result);
  }
  if (topic) questions.push({ kind: 'Application', question: topic[1], answer: topic[2] });
  if (method) questions.push({ kind: 'Critical thinking', question: method[1], answer: method[2] });
  return questions;
}

const cache = new WeakMap<Entry, Recall[]>();

function forCurrentSource(study: Study | undefined, card: Entry) {
  if (!study || study.state !== 'ready') return;
  if (!study.doi || !card.links?.length) return study;
  const same = card.links.some(({ url }) => {
    const raw = url
      .trim()
      .replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '')
      .split(/[?#]/, 1)[0]!;
    try {
      return decodeURIComponent(raw).toLowerCase() === study.doi.toLowerCase();
    } catch {
      return false;
    }
  });
  return same ? study : undefined;
}

export function questionsFor(item: Entry): Recall[] {
  const known = cache.get(item);
  if (known) return known;
  const list: Recall[] = [];
  const append = ({ kind, question, answer, evidence }: Recall) => {
    if (
      list.length >= 3 ||
      !question?.trim() ||
      !answer?.trim() ||
      isLegacyQuestion(question, answer)
    )
      return;
    if (list.some((r) => normalized(r.question) === normalized(question))) return;
    list.push({
      kind,
      question: question.trim(),
      answer: answer.trim(),
      ...(evidence ? { evidence } : {}),
    });
  };
  const study = forCurrentSource(item.study, item);
  const chat = forCurrentSource(item.chatAnalysis, item);
  const origin =
    study?.engine === 'openai'
      ? 'OpenAI analysis'
      : study?.engine === 'gemini'
        ? 'Gemini analysis'
        : study?.engine === 'chatgpt'
          ? 'ChatGPT analysis'
          : 'Card question';
  const auto = study?.engine === 'extract' || study?.engine === 'fallback';
  const guideBody = study?.body || item.body || '';
  const guide =
    auto ||
    (!item.study &&
      (excerpt.test(guideBody) ||
        /^## (?:Methods mentioned|Méthodes mentionnées)\s*$/im.test(guideBody)));
  const exercises = guide
    ? guideQuestions(item.title, guideBody, item.domain, [
        ...(study?.tags ?? []),
        ...(item.tags ?? []),
      ])
    : [];
  const fromGuide = (question: string, answer: string) =>
    exercises.some((ex) => ex.question === question && ex.answer === answer);
  const first = fromGuide(item.question, item.answer);
  // A stored, user-edited pair takes priority. Never rewrite its contents or
  // turn a partial reference without a reading guide into purported findings.
  if (!first && !(item.study && !study && item.study.state === 'ready' && !item.study.question))
    append({
      kind: study && !study.question ? origin : 'Card question',
      question: item.question,
      answer: item.answer,
    });
  if (chat?.question && chat.answer)
    append({ kind: 'ChatGPT analysis', question: chat.question, answer: chat.answer });
  if (study?.question && study.answer && !fromGuide(study.question, study.answer))
    append({ kind: origin, question: study.question, answer: study.answer });
  for (const exercise of exercises) append(exercise);
  // A reference may have a complete abstract but no study (e.g. a RIS
  // import). Use only an explicit abstract, never a note or a citation.
  if (!list.length && !item.study && !item.watch && !item.paper && item.kind === 'Article') {
    const abstract =
      item.body
        ?.split(/^## (?:Full abstract|Résumé intégral)\s*$/im, 2)[1]
        ?.split(/^## /m, 1)[0]
        ?.trim() ?? (item.links?.some((link) => /doi\.org\//i.test(link.url)) ? item.summary : '');
    if (abstract?.length >= 100 && !/^(?:Topics in the |Repères dans |## )/.test(abstract)) {
      const sentences = abstract
        .slice(0, 5000)
        .split(/(?<=[.!?])\s+/u)
        .filter((line) => line.length >= 45 && line.length <= 500 && /[.!?]$/.test(line));
      const line =
        sentences.find((s) =>
          /found|suggest|identifie|observ|montr|associated|associe|propos|indicat|revea|result|showed|higher|lower|plus eleve|plus faible/.test(
            normalized(s),
          ),
        ) ?? sentences[0];
      if (line)
        for (const q of guideQuestions(
          item.title,
          'Original excerpt\n\n“' + line + '”',
          item.domain,
          item.tags,
        ))
          append(q);
    }
  }
  cache.set(item, list);
  return list;
}

// Exact pairs saved by an earlier version of the DOI reader. Check both
// fields so a user's edits always take precedence over a new exercise.
const oldGuidePairs = new Map<string, string>([
  [
    'En U15, 60 % des joueurs retenus sont nés au premier semestre. C’était aussi le cas de 60 % des candidats. À quelle étape chercherais-tu un biais de sélection ?',
    'Si tous les candidats ont été évalués, les deux groupes ont le même taux de réussite à cette étape. L’écart peut déjà exister à l’entrée. Compare les licenciés éligibles, les invités aux essais puis les retenus, en calculant un taux de passage par semestre de naissance.',
  ],
  [
    'Deux joueurs de 14 ans ont six mois d’écart. Le plus jeune domine les duels et a déjà connu son pic de croissance. Pourquoi regrouper les joueurs par année de naissance ne règle-t-il pas le problème ?',
    'L’âge civil et l’avancement de la maturation peuvent classer les mêmes joueurs dans un ordre différent. Pour évaluer la prise de décision, observe aussi des situations où l’avantage physique pèse peu, puis répète les observations pendant la croissance.',
  ],
  [
    'Une joueuse double son temps de jeu après un transfert. La titulaire de sa nouvelle équipe vient de partir. Comment départager progression et place disponible ?',
    'Compare les joueuses arrivées à un poste vacant à celles qui ont rejoint un poste déjà occupé, à niveau initial comparable. Examine aussi leur réussite sur une même tâche avant et après le transfert. Une hausse des seules minutes reste compatible avec la vacance du poste.',
  ],
  [
    'Après une réforme des droits à l’image, les recrues les plus cotées signent davantage dans une poignée d’universités. Comment vérifier que cette concentration ne précédait pas la réforme ?',
    'Reconstitue les tendances de recrutement avant le changement, puis compare des programmes dont les possibilités de contrats ont évolué différemment. Les budgets sportifs et les résultats passés peuvent aussi attirer les recrues.',
  ],
  [
    'Deux équipes universitaires appliquent le même règlement. Une seule donne des responsabilités aux premières années. Où chercher l’origine de cet écart ?',
    'Distingue l’éligibilité prévue par le règlement des décisions du staff. À effectif et concurrence comparables, relève qui propose les candidates, qui attribue le rôle et à quel moment la décision peut être revue.',
  ],
  [
    'Une équipe change d’entraîneur après six défaites et retrouve son niveau habituel. À quoi comparer ce rebond pour estimer l’effet du remplacement ?',
    'Cherche des équipes de niveau voisin sorties d’une série aussi mauvaise avec le même entraîneur. Tiens compte des adversaires et des retours de blessure. Un simple retour au niveau habituel peut produire un rebond sans effet du remplacement.',
  ],
  [
    'Une fédération finance les centres selon leur taux de passage en équipe première. Le taux augmente, mais les centres recrutent moins de débutants. Comment savoir si la formation s’est améliorée ?',
    'Sépare le changement du public admis des progrès réalisés une fois admis. Compare des jeunes de niveau initial similaire et vérifie aussi qui n’a plus accès au centre. Un tri plus sévère à l’entrée suffit à relever le taux.',
  ],
  [
    'En séance vidéo, les joueuses prennent souvent la parole, mais seul l’entraîneur décide de ce que l’image prouve. Quelle observation montrerait qu’elles ont aussi une influence sur l’interprétation ?',
    'Repère un désaccord précis. Une joueuse peut-elle proposer une autre lecture, la justifier par les images et obtenir une modification du diagnostic ou de la tâche suivante ? Le temps de parole seul ne permet pas de le savoir.',
  ],
  [
    'Un staff abandonne une combinaison après deux échecs. En fin de saison, il affirme n’avoir jamais vu cette combinaison réussir. Pourquoi sa conviction risque-t-elle de se renforcer toute seule ?',
    'La décision d’arrêter supprime les essais qui pourraient la contredire. Une série d’essais planifiés dans des conditions comparables permettrait de distinguer une faiblesse durable de deux échecs initiaux.',
  ],
  [
    'Une entreprise réserve les missions difficiles aux personnes jugées à haut potentiel. Elles réussissent mieux six mois plus tard. Comment distinguer la qualité du pronostic des effets de la mission ?',
    'Mesure le niveau initial, puis donne aussi à une partie des personnes écartées une mission comparable, avec le même accompagnement. Une différence après six mois peut venir du potentiel initial, de l’entraînement reçu ou des deux.',
  ],
  [
    'Un recruteur retrouve presque tous les futurs professionnels parmi les joueurs qu’il avait retenus. Il ne suit ensuite que les joueurs admis. Quelle erreur risque de rester invisible ?',
    'Les joueurs refusés qui réussissent ailleurs échappent au suivi. Il faut retrouver les trajectoires des admis et des refusés. Même alors, les différences d’occasions reçues après la décision compliquent la comparaison.',
  ],
  [
    'Un club affirme que ses tests repèrent les futurs titulaires. Les joueurs les mieux notés reçoivent aussi davantage de minutes dès leur arrivée. Quelle comparaison pourrait mettre le test en défaut ?',
    'Observe des joueurs de part et d’autre du seuil de sélection dans une même tâche avec un temps d’essai comparable. Si le classement change, le bilan des titularisations reflétait peut-être aussi les occasions accordées après le test.',
  ],
  [
    'Un programme d’aide à la reconversion affiche un bon taux d’emploi chez les anciens sportifs qui ont terminé le suivi. Qui manque à ce bilan et pourquoi cela compte-t-il ?',
    'Il manque les personnes qui ont interrompu le suivi ou n’ont pas répondu. Si les transitions les plus difficiles entraînent davantage d’abandons, le bilan paraît trop favorable. Retrouve les trajectoires de la cohorte de départ.',
  ],
  [
    'Le conseil d’une fédération valide tous les projets proposés par la direction. Comment distinguer un accord réel d’un pouvoir de décision limité ?',
    'Remonte à la préparation de l’ordre du jour. Observe qui peut présenter une autre option, quelles propositions ont été retirées et si une objection du conseil change le projet. Le résultat du vote est compatible avec les deux explications.',
  ],
  [
    'Une entraîneuse choisit une gardienne qui commet ensuite une erreur décisive. Sur quelles informations jugerais-tu la qualité du choix initial ?',
    'Reconstitue les options, les critères et les observations disponibles avant le match. Demande si une autre option paraissait préférable à ce moment-là. L’erreur finale ne renseigne pas sur ce que l’autre gardienne aurait fait.',
  ],
  [
    'Une joueuse réussit un exercice avec les consignes du coach. Comment vérifier qu’elle saura prendre la décision seule en match ?',
    'Propose plus tard une tâche proche, sans rappel du coach, puis change la position des adversaires. La réussite immédiate peut dépendre de l’aide reçue. Le maintien et le transfert donnent deux indices d’apprentissage.',
  ],
  [
    'Un club compte autant de femmes que d’hommes parmi ses cadres, mais les budgets sont presque tous arbitrés par les mêmes personnes. Comment évaluer le partage du pouvoir ?',
    'Repère qui peut proposer une dépense, la modifier et refuser son adoption. Compare ces droits et leur usage effectif à poste équivalent. Le nombre de sièges ne mesure pas la capacité d’agir sur les choix.',
  ],
  [
    'Après l’ouverture d’un service d’écoute, davantage d’athlètes déclarent des difficultés. Comment distinguer une dégradation du bien-être d’une parole devenue plus facile ?',
    'Compare les demandes au service avec des mesures anonymes répétées dans les mêmes conditions. Si les demandes augmentent alors que les difficultés déclarées anonymement restent stables, une réduction des obstacles au signalement devient plausible.',
  ],
  [
    'Les titulaires se blessent plus souvent que les remplaçants sur une saison. Pourquoi rapporter les blessures à la durée de pratique avant de conclure ?',
    'Les titulaires peuvent cumuler beaucoup plus de minutes à risque. Compare les blessures par heure d’exposition en distinguant compétition et entraînement. Un plus grand nombre de blessures peut coexister avec un risque horaire identique.',
  ],
  [
    'Deux mesures du même geste diffèrent après une séance d’entraînement. Comment vérifier que le changement dépasse la variabilité habituelle de la mesure ?',
    'Répète la mesure sans intervention dans des conditions comparables pour estimer la variabilité habituelle. Compare ensuite le changement observé à cette variation et vérifie que le protocole et l’appareil sont restés identiques.',
  ],
  [
    'Deux équipes dirigées successivement par la même personne obtiennent de bons résultats. Comment examiner ce qui tient au leadership et ce qui tient aux moyens des clubs ?',
    'Observe chaque équipe avant et après son arrivée, les changements de ressources et ce que deviennent ses anciennes équipes après son départ. Cherche aussi quelles pratiques ont été reproduites dans les deux clubs.',
  ],
  [
    'Les ventes de billets augmentent après une campagne de communication lancée juste avant un derby. Comment isoler l’effet de la campagne ?',
    'Compare des rencontres d’attrait similaire, à tarif et capacité comparables. Si possible, compare aussi des publics exposés ou non à la campagne. L’importance de la rencontre peut suffire à faire monter les ventes.',
  ],
  [
    'Une attaquante marque deux fois plus après avoir changé de rôle. Comment distinguer une meilleure finition d’un accès à de meilleures occasions ?',
    'Compare le volume de tirs par minute, leur difficulté et la réussite à difficulté comparable. Une joueuse qui reçoit le ballon plus près du but peut marquer davantage sans mieux finir les mêmes occasions.',
  ],
  [
    'Une méta-analyse trouve un effet moyen positif. Que faudrait-il vérifier pour l’appliquer à une équipe universitaire précise ?',
    'Examine la dispersion des effets et les populations étudiées. Si les résultats varient selon le niveau de pratique, la moyenne générale peut mal décrire une équipe universitaire, même lorsqu’elle est estimée avec précision.',
  ],
  [
    'Une revue trouve très peu d’études sur les sportives. Comment distinguer un manque de recherches d’un effet des critères de la revue ?',
    'Reprends les bases consultées, les termes, les langues et les motifs d’exclusion. Vérifie si des travaux pertinents apparaissent avec une recherche élargie. Un corpus restreint peut résulter de la manière dont il a été constitué.',
  ],
  [
    'Dans un essai randomisé, les personnes les moins à l’aise quittent surtout le groupe expérimental. Pourquoi la comparaison finale est-elle fragile ?',
    'Le tirage au sort rend les groupes comparables en moyenne au départ. Les abandons sélectifs peuvent rompre cet équilibre. Compare le profil initial des sortants et des personnes suivies et examine la sensibilité du résultat aux données manquantes.',
  ],
  [
    'Des entraîneurs expliquent après la sélection qu’ils ont tous suivi les mêmes critères. Quelle trace permettrait de confronter leur récit à la décision prise ?',
    'Compare les critères annoncés à des évaluations datées rédigées avant la sélection, puis aux choix effectifs. Un entretien recueille un récit rétrospectif qui peut aussi intégrer ce que l’entraîneur a appris depuis.',
  ],
  [
    'Une enquête transversale relie confiance et temps de jeu. Donne deux explications compatibles avec ce constat. Quand faudrait-il mesurer chaque variable pour les départager ?',
    'La confiance peut encourager la prise de responsabilités, et jouer davantage peut renforcer la confiance. Mesure les deux avant puis après plusieurs décisions de sélection. L’ordre temporel aide à départager les pistes, sans exclure un facteur commun.',
  ],
  [
    'Dans un suivi longitudinal, la moyenne augmente chaque saison. Comment vérifier si les mêmes personnes progressent vraiment ?',
    'Compare les mesures successives de chaque personne, puis le profil des entrants et des sortants. Le départ des personnes les moins performantes peut relever la moyenne sans aucune progression individuelle.',
  ],
  [
    'Un questionnaire sur l’équité d’une sélection reçoit surtout des réponses de personnes retenues. Dans quel sens le bilan pourrait-il être biaisé ?',
    'Si les personnes écartées jugent la sélection moins équitable, leur faible participation surestime la satisfaction. Le sens du biais dépend de leurs avis. Compare les taux de réponse par statut et relance les personnes sous-représentées.',
  ],
  [
    'Un changement fonctionne dans un club professionnel. Quel second cas choisirais-tu pour savoir si le même raisonnement tient avec moins de moyens ?',
    'Choisis un club comparable sur le problème traité et l’organisation du travail, mais disposant de moins de ressources. Vérifie si l’étape qui relie le changement au résultat reste possible. Un résultat identique peut aussi venir d’un autre processus.',
  ],
  [
    'Deux théories expliquent le même résultat final. Comment construire une observation qui permette de les départager ?',
    'Cherche un moment où leurs prédictions divergent. Par exemple, la confiance accordée à un joueur peut suivre sa progression ou la précéder. Des évaluations datées avant et après l’attribution du rôle peuvent distinguer ces séquences.',
  ],
  [
    'Un thème revient très souvent dans les entretiens. Suffit-il de compter ses mentions pour conclure qu’il dirige les décisions ?',
    'Une même personne peut répéter une idée et les questions de l’enquêteur peuvent la susciter. Repère les cas où la décision contredit le discours, puis compare les explications aux traces disponibles.',
  ],
  [
    'Quel écart l’article cherche-t-il à mettre en évidence ? En quoi serait-il risqué de parler d’équivalence ?',
    'Distingue un écart non détecté d’un écart assez faible pour être négligeable. Pour défendre l’équivalence, il faudrait fixer une marge acceptable et vérifier si les estimations sont suffisamment précises.',
  ],
  [
    'Quelle étape du parcours sportif l’extrait décrit-il ? Que manque-t-il pour passer d’un écart entre mois de naissance à une explication de cet écart ?',
    'Situe le groupe observé dans le parcours. La répartition des naissances parmi les retenus peut dépendre des candidatures, du tri à l’entrée ou des abandons. Il faudrait observer le passage entre deux étapes pour déterminer quand le déséquilibre apparaît.',
  ],
  [
    'Qu’est-ce qui a effectivement été observé dans le parcours de transfert ? Quelles conclusions sur la suite du parcours seraient prématurées ?',
    'Une intention de partir, une inscription au portail, une arrivée dans une autre équipe et un accès au jeu décrivent des étapes distinctes. N’attribue à une joueuse que l’étape documentée dans l’extrait.',
  ],
  [
    'Quel lien est décrit dans ce passage de l’article ? Donne une explication compatible avec ce lien qui ne suppose pas un effet direct.',
    'Retrouve les deux phénomènes et le sens du lien s’il est précisé. Une cause commune peut faire varier les deux. Par exemple, l’expérience peut jouer à la fois sur la confiance et sur la réussite. Une association seule ne tranche pas entre ces explications.',
  ],
  [
    'De quel point de vue l’article rend-il compte ? Quel élément observable compléterait ce témoignage ?',
    'Précise qui s’exprime et ce qui est rapporté. Un témoignage documente l’expérience déclarée. Pour vérifier comment une décision s’est déroulée, confronte le récit à une trace datée de cette même décision.',
  ],
  [
    'Quelle idée les auteurs proposent-ils ? Quelle prédiction te permettrait de la confronter à une autre explication ?',
    'Reformule la proposition avec tes mots. Une prédiction utile précise où les explications divergent. Par exemple, si une décision modifie les occasions d’apprendre, l’écart de progression devrait apparaître après la décision, tandis qu’un avantage initial devrait être visible avant.',
  ],
  [
    'Que veut dire « réussir » dans cet extrait ? Comment le critère choisi modifie-t-il ce que l’on peut dire du potentiel ?',
    'Être sélectionné, jouer et réussir une tâche relèvent de critères différents. Un outil peut reproduire les choix des entraîneurs sans prédire la progression à occasions égales. Si le critère reste implicite, cette distinction est à vérifier dans l’article.',
  ],
  [
    'À quel niveau l’apprentissage est-il observable ici ? Quelle trace montrerait que le changement survit au départ des personnes concernées ?',
    'Une connaissance acquise par une personne et une modification des pratiques collectives sont deux résultats différents. Une routine encore appliquée après le remplacement du responsable constituerait un indice de transmission.',
  ],
  [
    'Que mesure-t-on dans cet extrait ? Quelle autre observation permettrait de savoir si le service rendu évolue dans le même sens ?',
    'Relie la mesure au résultat recherché pour les bénéficiaires. Par exemple, raccourcir les délais en refusant les cas complexes améliore le délai moyen des dossiers traités. Le nombre et le profil des personnes refusées complètent le bilan.',
  ],
  [
    'Que compare l’article, et qu’est-ce qui change d’un groupe ou d’une période à l’autre ? Quelle interprétation irait trop loin ?',
    'Ta réponse doit restituer l’indicateur, le point de comparaison et le sens de l’écart quand il est donné. L’écart seul ne permet pas d’en désigner la cause. Les groupes pouvaient déjà différer au départ ou avoir changé de composition.',
  ],
  [
    'Que suggèrent les auteurs et quel élément de leur raisonnement resterait à vérifier avant de changer une pratique ?',
    'Sépare le constat formulé dans l’extrait de la conséquence envisagée. Une piste d’action devient testable quand on précise à qui elle s’applique et quel changement on devrait observer si elle fonctionne.',
  ],
  [
    'À quelle question ce travail tente-t-il de répondre ? Quelle observation permettrait d’y répondre ?',
    'Distingue l’objet étudié de la conclusion. Une phrase qui annonce un objectif ne dit pas ce que les auteurs ont trouvé. Pour passer de la question à la preuve, précise l’unité observée et le résultat qui ferait pencher le jugement.',
  ],
  [
    'Quelle distinction l’article établit-il ? Comment expliquerais-tu à un collègue l’intérêt de cette distinction sur le terrain ?',
    'Reprends une distinction effectivement présente dans le passage. Pour montrer son intérêt, décris deux situations qui appellent des décisions différentes selon cette distinction. Repérer des catégories ne suffit pas à les hiérarchiser.',
  ],
  [
    'Comment expliquerais-tu ce passage à un collègue ? Quelle précision lui donnerais-tu pour éviter de généraliser ?',
    'Compare ton explication au passage. Elle doit conserver le sujet, le sens de la proposition et ses conditions. Si la population ou le contexte restent inconnus, vérifie-les avant de transposer l’idée à une autre équipe.',
  ],
]);
