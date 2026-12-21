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
export function isLegacyQuestion(question: string): boolean {
  const q = normalized(question);
  return (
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
    'En U15, 60 % des joueurs retenus sont nés au premier semestre. C’était aussi le cas de 60 % des candidats. À quelle étape chercherais-tu un biais de sélection ?',
    'Si tous les candidats ont été évalués, les deux groupes ont le même taux de réussite à cette étape. L’écart peut déjà exister à l’entrée. Compare les licenciés éligibles, les invités aux essais puis les retenus, en calculant un taux de passage par semestre de naissance.',
  ],
  [
    /bio banding|peak height velocity|maturat|biological age|maturity/,
    'Deux joueurs de 14 ans ont six mois d’écart. Le plus jeune domine les duels et a déjà connu son pic de croissance. Pourquoi regrouper les joueurs par année de naissance ne règle-t-il pas le problème ?',
    'L’âge civil et l’avancement de la maturation peuvent classer les mêmes joueurs dans un ordre différent. Pour évaluer la prise de décision, observe aussi des situations où l’avantage physique pèse peu, puis répète les observations pendant la croissance.',
  ],
  [
    /transfer portal|athlete (?:transfer|mobility)|player transfer|transfert de joueurs?|mobilite des athletes/,
    'Une joueuse double son temps de jeu après un transfert. La titulaire de sa nouvelle équipe vient de partir. Comment départager progression et place disponible ?',
    'Compare les joueuses arrivées à un poste vacant à celles qui ont rejoint un poste déjà occupé, à niveau initial comparable. Examine aussi leur réussite sur une même tâche avant et après le transfert. Une hausse des seules minutes reste compatible avec la vacance du poste.',
  ],
  [
    /name image|name, image|\bnil\b|student athlete compensation/,
    'Après une réforme des droits à l’image, les recrues les plus cotées signent davantage dans une poignée d’universités. Comment vérifier que cette concentration ne précédait pas la réforme ?',
    'Reconstitue les tendances de recrutement avant le changement, puis compare des programmes dont les possibilités de contrats ont évolué différemment. Les budgets sportifs et les résultats passés peuvent aussi attirer les recrues.',
  ],
  [
    /\bncaa\b|colleg(?:e|iate) athletics|sport universitaire|intercollegiate/,
    'Deux équipes universitaires appliquent le même règlement. Une seule donne des responsabilités aux premières années. Où chercher l’origine de cet écart ?',
    'Distingue l’éligibilité prévue par le règlement des décisions du staff. À effectif et concurrence comparables, relève qui propose les candidates, qui attribue le rôle et à quel moment la décision peut être revue.',
  ],
  [
    /coach(?:ing)? (?:turnover|replacement|dismissal|succession|change)|managerial (?:change|turnover|succession)|succession|licenciement|changement d.entraineur|sacking/,
    'Une équipe change d’entraîneur après six défaites et retrouve son niveau habituel. À quoi comparer ce rebond pour estimer l’effet du remplacement ?',
    'Cherche des équipes de niveau voisin sorties d’une série aussi mauvaise avec le même entraîneur. Tiens compte des adversaires et des retours de blessure. Un simple retour au niveau habituel peut produire un rebond sans effet du remplacement.',
  ],
  [
    /gaming|cream skimming|creaming|management public|performance (?:regime|measurement|indicator|target|management|information)|accountability|indicateurs? de performance|public management/,
    'Une fédération finance les centres selon leur taux de passage en équipe première. Le taux augmente, mais les centres recrutent moins de débutants. Comment savoir si la formation s’est améliorée ?',
    'Sépare le changement du public admis des progrès réalisés une fois admis. Compare des jeunes de niveau initial similaire et vérifie aussi qui n’a plus accès au centre. Un tri plus sévère à l’entrée suffit à relever le taux.',
  ],
  [
    /epistemic|epistemique|professional vision|video (?:analysis|feedback)|analyse video|autorite pedagogique/,
    'En séance vidéo, les joueuses prennent souvent la parole, mais seul l’entraîneur décide de ce que l’image prouve. Quelle observation montrerait qu’elles ont aussi une influence sur l’interprétation ?',
    'Repère un désaccord précis. Une joueuse peut-elle proposer une autre lecture, la justifier par les images et obtenir une modification du diagnostic ou de la tâche suivante ? Le temps de parole seul ne permet pas de le savoir.',
  ],
  [
    /hot stove|exploration|exploitation|myopia of learning|learning trap|apprentissage organisationnel|organi[sz]ational learning|learning from/,
    'Un staff abandonne une combinaison après deux échecs. En fin de saison, il affirme n’avoir jamais vu cette combinaison réussir. Pourquoi sa conviction risque-t-elle de se renforcer toute seule ?',
    'La décision d’arrêter supprime les essais qui pourraient la contredire. Une série d’essais planifiés dans des conditions comparables permettrait de distinguer une faiblesse durable de deux échecs initiaux.',
  ],
  [
    /talent management|gestion des talents|high potential|human resources?|talent pool|promotability|acces aux responsabilites|internal mobility|opportunity allocation/,
    'Une entreprise réserve les missions difficiles aux personnes jugées à haut potentiel. Elles réussissent mieux six mois plus tard. Comment distinguer la qualité du pronostic des effets de la mission ?',
    'Mesure le niveau initial, puis donne aussi à une partie des personnes écartées une mission comparable, avec le même accompagnement. Une différence après six mois peut venir du potentiel initial, de l’entraînement reçu ou des deux.',
  ],
  [
    /sampling bias|selection bias|self confirming|selective labels|selection des preuves|confirmation bias|biais de selection|survivorship/,
    'Un recruteur retrouve presque tous les futurs professionnels parmi les joueurs qu’il avait retenus. Il ne suit ensuite que les joueurs admis. Quelle erreur risque de rester invisible ?',
    'Les joueurs refusés qui réussissent ailleurs échappent au suivi. Il faut retrouver les trajectoires des admis et des refusés. Même alors, les différences d’occasions reçues après la décision compliquent la comparaison.',
  ],
  [
    /talent|player development|athlete development|selection|scouting|academ(?:y|ies)\b|centre[s]? de formation|parcours et selection/,
    'Un club affirme que ses tests repèrent les futurs titulaires. Les joueurs les mieux notés reçoivent aussi davantage de minutes dès leur arrivée. Quelle comparaison pourrait mettre le test en défaut ?',
    'Observe des joueurs de part et d’autre du seuil de sélection dans une même tâche avec un temps d’essai comparable. Si le classement change, le bilan des titularisations reflétait peut-être aussi les occasions accordées après le test.',
  ],
  [
    /dual career|double carriere|career transition|retraite sportive|career end|dropout|transition|reconversion|retiremen/,
    'Un programme d’aide à la reconversion affiche un bon taux d’emploi chez les anciens sportifs qui ont terminé le suivi. Qui manque à ce bilan et pourquoi cela compte-t-il ?',
    'Il manque les personnes qui ont interrompu le suivi ou n’ont pas répondu. Si les transitions les plus difficiles entraînent davantage d’abandons, le bilan paraît trop favorable. Retrouve les trajectoires de la cohorte de départ.',
  ],
  [
    /governance|gouvernance|federation|board of directors|governing bod|sport polic|resource dependence/,
    'Le conseil d’une fédération valide tous les projets proposés par la direction. Comment distinguer un accord réel d’un pouvoir de décision limité ?',
    'Remonte à la préparation de l’ordre du jour. Observe qui peut présenter une autre option, quelles propositions ont été retirées et si une objection du conseil change le projet. Le résultat du vote est compatible avec les deux explications.',
  ],
  [
    /decision|judg(?:e)?ment|heuristic|uncertaint|jugement|rationality|incertitude/,
    'Une entraîneuse choisit une gardienne qui commet ensuite une erreur décisive. Sur quelles informations jugerais-tu la qualité du choix initial ?',
    'Reconstitue les options, les critères et les observations disponibles avant le match. Demande si une autre option paraissait préférable à ce moment-là. L’erreur finale ne renseigne pas sur ce que l’autre gardienne aurait fait.',
  ],
  [
    /encadrement sportif|coach|entraineur|feedback|enseignement|pedagog|motor learning|apprentissage et autorite/,
    'Une joueuse réussit un exercice avec les consignes du coach. Comment vérifier qu’elle saura prendre la décision seule en match ?',
    'Propose plus tard une tâche proche, sans rappel du coach, puis change la position des adversaires. La réussite immédiate peut dépendre de l’aide reçue. Le maintien et le transfert donnent deux indices d’apprentissage.',
  ],
  [
    /social justice|diversit|gender|racism|discrimination|inequalit|inegalit|equity|equite|sociologie et ethique|inclusion/,
    'Un club compte autant de femmes que d’hommes parmi ses cadres, mais les budgets sont presque tous arbitrés par les mêmes personnes. Comment évaluer le partage du pouvoir ?',
    'Repère qui peut proposer une dépense, la modifier et refuser son adoption. Compare ces droits et leur usage effectif à poste équivalent. Le nombre de sièges ne mesure pas la capacité d’agir sur les choix.',
  ],
  [
    /mental health|mental illness|sante mentale|anxiet|burnout|wellbeing|well being|psycholog|motivation/,
    'Après l’ouverture d’un service d’écoute, davantage d’athlètes déclarent des difficultés. Comment distinguer une dégradation du bien-être d’une parole devenue plus facile ?',
    'Compare les demandes au service avec des mesures anonymes répétées dans les mêmes conditions. Si les demandes augmentent alors que les difficultés déclarées anonymement restent stables, une réduction des obstacles au signalement devient plausible.',
  ],
  [
    /injur|blessure|concussion|rehabilitation|training load|charge d.entrainement/,
    'Les titulaires se blessent plus souvent que les remplaçants sur une saison. Pourquoi rapporter les blessures à la durée de pratique avant de conclure ?',
    'Les titulaires peuvent cumuler beaucoup plus de minutes à risque. Compare les blessures par heure d’exposition en distinguant compétition et entraînement. Un plus grand nombre de blessures peut coexister avec un risque horaire identique.',
  ],
  [
    /biomechan|gait|kinematic|mouvement|motor control|divergence exponent|reliability|fiabilite/,
    'Deux mesures du même geste diffèrent après une séance d’entraînement. Comment vérifier que le changement dépasse la variabilité habituelle de la mesure ?',
    'Répète la mesure sans intervention dans des conditions comparables pour estimer la variabilité habituelle. Compare ensuite le changement observé à cette variation et vérifie que le protocole et l’appareil sont restés identiques.',
  ],
  [
    /leadership|team captain|head coach|capitaine/,
    'Deux équipes dirigées successivement par la même personne obtiennent de bons résultats. Comment examiner ce qui tient au leadership et ce qui tient aux moyens des clubs ?',
    'Observe chaque équipe avant et après son arrivée, les changements de ressources et ce que deviennent ses anciennes équipes après son départ. Cherche aussi quelles pratiques ont été reproduites dans les deux clubs.',
  ],
  [
    /marketing|economi[ce]s? du sport|sponsor|ticket sales|attendance|sports? econom|spectator|fan engagement/,
    'Les ventes de billets augmentent après une campagne de communication lancée juste avant un derby. Comment isoler l’effet de la campagne ?',
    'Compare des rencontres d’attrait similaire, à tarif et capacité comparables. Si possible, compare aussi des publics exposés ou non à la campagne. L’importance de la rencontre peut suffire à faire monter les ventes.',
  ],
  [
    /performance sportive|match (?:analysis|performance)|playing time|temps de jeu|expected goals|goal threat/,
    'Une attaquante marque deux fois plus après avoir changé de rôle. Comment distinguer une meilleure finition d’un accès à de meilleures occasions ?',
    'Compare le volume de tirs par minute, leur difficulté et la réussite à difficulté comparable. Une joueuse qui reçoit le ballon plus près du but peut marquer davantage sans mieux finir les mêmes occasions.',
  ],
];

// A method mentioned in a guide may belong to another paper. Keep every
// methodological challenge conditional or hypothetical.
const methods: Exercise[] = [
  [
    /meta ?analys/,
    'Une méta-analyse trouve un effet moyen positif. Que faudrait-il vérifier pour l’appliquer à une équipe universitaire précise ?',
    'Examine la dispersion des effets et les populations étudiées. Si les résultats varient selon le niveau de pratique, la moyenne générale peut mal décrire une équipe universitaire, même lorsqu’elle est estimée avec précision.',
  ],
  [
    /systematic review|scoping review|revue (?:systematique|de litterature)/,
    'Une revue trouve très peu d’études sur les sportives. Comment distinguer un manque de recherches d’un effet des critères de la revue ?',
    'Reprends les bases consultées, les termes, les langues et les motifs d’exclusion. Vérifie si des travaux pertinents apparaissent avec une recherche élargie. Un corpus restreint peut résulter de la manière dont il a été constitué.',
  ],
  [
    /randomi[zs]ed|randomise/,
    'Dans un essai randomisé, les personnes les moins à l’aise quittent surtout le groupe expérimental. Pourquoi la comparaison finale est-elle fragile ?',
    'Le tirage au sort rend les groupes comparables en moyenne au départ. Les abandons sélectifs peuvent rompre cet équilibre. Compare le profil initial des sortants et des personnes suivies et examine la sensibilité du résultat aux données manquantes.',
  ],
  [
    /interviews?|entretiens?|entrevues?/,
    'Des entraîneurs expliquent après la sélection qu’ils ont tous suivi les mêmes critères. Quelle trace permettrait de confronter leur récit à la décision prise ?',
    'Compare les critères annoncés à des évaluations datées rédigées avant la sélection, puis aux choix effectifs. Un entretien recueille un récit rétrospectif qui peut aussi intégrer ce que l’entraîneur a appris depuis.',
  ],
  [
    /cross sectional|etude transversale/,
    'Une enquête transversale relie confiance et temps de jeu. Donne deux explications compatibles avec ce constat. Quand faudrait-il mesurer chaque variable pour les départager ?',
    'La confiance peut encourager la prise de responsabilités, et jouer davantage peut renforcer la confiance. Mesure les deux avant puis après plusieurs décisions de sélection. L’ordre temporel aide à départager les pistes, sans exclure un facteur commun.',
  ],
  [
    /longitudinal|cohort study|etude de cohorte/,
    'Dans un suivi longitudinal, la moyenne augmente chaque saison. Comment vérifier si les mêmes personnes progressent vraiment ?',
    'Compare les mesures successives de chaque personne, puis le profil des entrants et des sortants. Le départ des personnes les moins performantes peut relever la moyenne sans aucune progression individuelle.',
  ],
  [
    /surveys?|questionnaires?|enquete/,
    'Un questionnaire sur l’équité d’une sélection reçoit surtout des réponses de personnes retenues. Dans quel sens le bilan pourrait-il être biaisé ?',
    'Si les personnes écartées jugent la sélection moins équitable, leur faible participation surestime la satisfaction. Le sens du biais dépend de leurs avis. Compare les taux de réponse par statut et relance les personnes sous-représentées.',
  ],
  [
    /case stud(?:y|ies)|etudes? de cas/,
    'Un changement fonctionne dans un club professionnel. Quel second cas choisirais-tu pour savoir si le même raisonnement tient avec moins de moyens ?',
    'Choisis un club comparable sur le problème traité et l’organisation du travail, mais disposant de moins de ressources. Vérifie si l’étape qui relie le changement au résultat reste possible. Un résultat identique peut aussi venir d’un autre processus.',
  ],
  [
    /conceptual|theoretical|theorique|conceptuel/,
    'Deux théories expliquent le même résultat final. Comment construire une observation qui permette de les départager ?',
    'Cherche un moment où leurs prédictions divergent. Par exemple, la confiance accordée à un joueur peut suivre sa progression ou la précéder. Des évaluations datées avant et après l’attribution du rôle peuvent distinguer ces séquences.',
  ],
  [
    /thematic analysis|analyse thematique|coding|codage/,
    'Un thème revient très souvent dans les entretiens. Suffit-il de compter ses mentions pour conclure qu’il dirige les décisions ?',
    'Une même personne peut répéter une idée et les questions de l’enquêteur peuvent la susciter. Repère les cas où la décision contredit le discours, puis compare les explications aux traces disponibles.',
  ],
];

function reading(passage: string, title: string): Recall {
  // The excerpt is an answer key, never a source for a fabricated translation.
  const evidence = '« ' + passage + ' »';
  const s = normalized(passage);
  const make = (question: string, answer: string): Recall => ({
    kind: 'Compréhension',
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
      'Quel écart l’article cherche-t-il à mettre en évidence ? En quoi serait-il risqué de parler d’équivalence ?',
      'Distingue un écart non détecté d’un écart assez faible pour être négligeable. Pour défendre l’équivalence, il faudrait fixer une marge acceptable et vérifier si les estimations sont suffisamment précises.',
    );
  if (
    /relative age|age relatif|birth quarter|trimestre de naissance/.test(title) &&
    /born|birth|older|younger|trimestre|selection|surrepresen|overrepresen/.test(s)
  )
    return make(
      'Quelle étape du parcours sportif l’extrait décrit-il ? Que manque-t-il pour passer d’un écart entre mois de naissance à une explication de cet écart ?',
      'Situe le groupe observé dans le parcours. La répartition des naissances parmi les retenus peut dépendre des candidatures, du tri à l’entrée ou des abandons. Il faudrait observer le passage entre deux étapes pour déterminer quand le déséquilibre apparaît.',
    );
  if (
    /transfer portal|transfer student|athlete transfer|transfert de joueurs?/.test(title) &&
    /portal|transfer|transfert|mobilit/.test(s)
  )
    return make(
      'Qu’est-ce qui a effectivement été observé dans le parcours de transfert ? Quelles conclusions sur la suite du parcours seraient prématurées ?',
      'Une intention de partir, une inscription au portail, une arrivée dans une autre équipe et un accès au jeu décrivent des étapes distinctes. N’attribue à une joueuse que l’étape documentée dans l’extrait.',
    );
  if (
    /\b(associated|association between|correlat|relation between|relationship between|linked to|associe|lien entre)/.test(
      s,
    )
  )
    return make(
      'Quel lien est décrit dans ce passage de l’article ? Donne une explication compatible avec ce lien qui ne suppose pas un effet direct.',
      'Retrouve les deux phénomènes et le sens du lien s’il est précisé. Une cause commune peut faire varier les deux. Par exemple, l’expérience peut jouer à la fois sur la confiance et sur la réussite. Une association seule ne tranche pas entre ces explications.',
    );
  if (
    /\b(perceptions?|perceived|believ|interview|respondents?|entretiens?|discours|declarent|percoivent|estiment|self report)/.test(
      s,
    )
  )
    return make(
      'De quel point de vue l’article rend-il compte ? Quel élément observable compléterait ce témoignage ?',
      'Précise qui s’exprime et ce qui est rapporté. Un témoignage documente l’expérience déclarée. Pour vérifier comment une décision s’est déroulée, confronte le récit à une trace datée de cette même décision.',
    );
  if (
    /\b(propose|proposent|argue|postulat|hypothesi|hypothes[ez]|theoretical|conceptual|conceptuel|theorique|we develop|we present)/.test(
      s,
    )
  )
    return make(
      'Quelle idée les auteurs proposent-ils ? Quelle prédiction te permettrait de la confronter à une autre explication ?',
      'Reformule la proposition avec tes mots. Une prédiction utile précise où les explications divergent. Par exemple, si une décision modifie les occasions d’apprendre, l’écart de progression devrait apparaître après la décision, tandis qu’un avantage initial devrait être visible avant.',
    );
  if (
    /selection|development|talent|recruit|recrutement/.test(title) &&
    /predict|potential|success|succeed|reussite|avenir|future|performance/.test(s)
  )
    return make(
      'Que veut dire « réussir » dans cet extrait ? Comment le critère choisi modifie-t-il ce que l’on peut dire du potentiel ?',
      'Être sélectionné, jouer et réussir une tâche relèvent de critères différents. Un outil peut reproduire les choix des entraîneurs sans prédire la progression à occasions égales. Si le critère reste implicite, cette distinction est à vérifier dans l’article.',
    );
  if (
    /organi[sz]ational learning|apprentissage organisationnel|organizational change/.test(title) &&
    /learning|routines?|knowledge|experience|apprenti|connaissance/.test(s)
  )
    return make(
      'À quel niveau l’apprentissage est-il observable ici ? Quelle trace montrerait que le changement survit au départ des personnes concernées ?',
      'Une connaissance acquise par une personne et une modification des pratiques collectives sont deux résultats différents. Une routine encore appliquée après le remplacement du responsable constituerait un indice de transmission.',
    );
  if (
    /performance management|performance information|performance indicators?|public management/.test(
      title,
    ) &&
    /targets?|performance|measur|outcomes?|indicators?|mesure|indicateur/.test(s)
  )
    return make(
      'Que mesure-t-on dans cet extrait ? Quelle autre observation permettrait de savoir si le service rendu évolue dans le même sens ?',
      'Relie la mesure au résultat recherché pour les bénéficiaires. Par exemple, raccourcir les délais en refusant les cas complexes améliore le délai moyen des dossiers traités. Le nombre et le profil des personnes refusées complètent le bilan.',
    );
  if (
    /\b(higher|lower|compared|greater|more likely|less likely|than|difference|decrease|increase|change over|superieur|inferieur|davantage|plus eleve|plus faible|comparaison|evolution)/.test(
      s,
    )
  )
    return make(
      'Que compare l’article, et qu’est-ce qui change d’un groupe ou d’une période à l’autre ? Quelle interprétation irait trop loin ?',
      'Ta réponse doit restituer l’indicateur, le point de comparaison et le sens de l’écart quand il est donné. L’écart seul ne permet pas d’en désigner la cause. Les groupes pouvaient déjà différer au départ ou avoir changé de composition.',
    );
  if (
    /\b(may|could|might|suggest|suggests|suggere|pourrait|implications?|recommend|should|recommand)/.test(
      s,
    )
  )
    return make(
      'Que suggèrent les auteurs et quel élément de leur raisonnement resterait à vérifier avant de changer une pratique ?',
      'Sépare le constat formulé dans l’extrait de la conséquence envisagée. Une piste d’action devient testable quand on précise à qui elle s’applique et quel changement on devrait observer si elle fonctionne.',
    );
  if (
    /\b(aim|objective|purpose|we examine|we explore|investigat|objectif|nous examinons|cherche a|vise a)/.test(
      s,
    )
  )
    return make(
      'À quelle question ce travail tente-t-il de répondre ? Quelle observation permettrait d’y répondre ?',
      'Distingue l’objet étudié de la conclusion. Une phrase qui annonce un objectif ne dit pas ce que les auteurs ont trouvé. Pour passer de la question à la preuve, précise l’unité observée et le résultat qui ferait pencher le jugement.',
    );
  if (
    /\b(themes?|patterns?|identified|emerged|categories|dimensions?|barriers?|factors?|facteurs?|identifie|degagent)/.test(
      s,
    )
  )
    return make(
      'Quelle distinction l’article établit-il ? Comment expliquerais-tu à un collègue l’intérêt de cette distinction sur le terrain ?',
      'Reprends une distinction effectivement présente dans le passage. Pour montrer son intérêt, décris deux situations qui appellent des décisions différentes selon cette distinction. Repérer des catégories ne suffit pas à les hiérarchiser.',
    );
  return make(
    'Comment expliquerais-tu ce passage à un collègue ? Quelle précision lui donnerais-tu pour éviter de généraliser ?',
    'Compare ton explication au passage. Elle doit conserver le sujet, le sens de la proposition et ses conditions. Si la population ou le contexte restent inconnus, vérifie-les avant de transposer l’idée à une autre équipe.',
  );
}

const findExercise = (bank: Exercise[], clues: string[]) => {
  for (const clue of clues) {
    if (!clue) continue;
    const exercise = bank.find(([pattern]) => pattern.test(clue));
    if (exercise) return exercise;
  }
};

// Shared with the DOI reader. Restrict matching to scientific content. The
// notice appended by the importer and the invented example must stay separate.
export function guideQuestions(
  title: string,
  body: string,
  domain = '',
  tags: string[] = [],
): Recall[] {
  const guide = body.slice(0, 9000).split(/^## (?:Exemple fictif|Notice d’origine)/m, 1)[0]!;
  const quote =
    /Extrait en langue originale\s*«\s*([^\n]{10,900}?)\s*»(?:\s*$|\s*\n)/m
      .exec(guide)?.[1]
      ?.trim() ?? '';
  const labels = [...guide.matchAll(/\*\*([^*\n]{2,80})\*\*/g)].map((match) => match[1]).join(' ');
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
  if (quote) questions.push(reading(quote, heading));
  if (topic) questions.push({ kind: 'Mise en situation', question: topic[1], answer: topic[2] });
  if (method) questions.push({ kind: 'Esprit critique', question: method[1], answer: method[2] });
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
    if (list.length >= 3 || !question?.trim() || !answer?.trim() || isLegacyQuestion(question))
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
      ? 'Analyse OpenAI'
      : study?.engine === 'gemini'
        ? 'Analyse Gemini'
        : study?.engine === 'chatgpt'
          ? 'Analyse ChatGPT'
          : 'Question de la fiche';
  const auto = study?.engine === 'extract' || study?.engine === 'fallback';
  const guideBody = study?.body || item.body || '';
  const guide = auto || (!item.study && /Extrait en langue originale\s*«/.test(guideBody));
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
      kind: study && !study.question ? origin : 'Question de la fiche',
      question: item.question,
      answer: item.answer,
    });
  if (chat?.question && chat.answer)
    append({ kind: 'Analyse ChatGPT', question: chat.question, answer: chat.answer });
  if (study?.question && study.answer && !fromGuide(study.question, study.answer))
    append({ kind: origin, question: study.question, answer: study.answer });
  for (const exercise of exercises) append(exercise);
  // A reference may have a complete abstract but no study (e.g. a RIS
  // import). Use only an explicit abstract, never a note or a citation.
  if (!list.length && !item.study && !item.watch && !item.paper && item.kind === 'Article') {
    const abstract =
      item.body?.match(/^## Résumé intégral\s+([\s\S]{50,5000})/m)?.[1] ??
      (item.links?.some((link) => /doi\.org\//i.test(link.url)) ? item.summary : '');
    if (abstract?.length >= 100 && !/^(?:Repères dans |## )/.test(abstract)) {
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
          'Extrait en langue originale\n\n« ' + line + ' »',
          item.domain,
          item.tags,
        ))
          append(q);
    }
  }
  cache.set(item, list);
  return list;
}
