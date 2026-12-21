# Jeremy Torrent

Site académique statique de Jeremy Torrent, construit avec Astro et TypeScript pour [jeremytorrent.com](https://jeremytorrent.com/). La langue du site est l’anglais. Les pages anglaises conservent leurs URL si une version française est ajoutée sous `/fr/`.

## Travailler en local

Utiliser Node.js 24 et npm. Le dépôt contient les dernières métadonnées validées, ce qui permet de travailler sans appeler les API bibliographiques.

```sh
npm ci
npm run dev
```

```sh
npm run check
npm test
npm run build
npm run check:dist
```

## Modifier le contenu

| Modification | Fichier |
| --- | --- |
| Biographie courte, adresse professionnelle, profils | `src/data/profile.ts` |
| Parcours et qualifications en anglais et en français | `src/components/Career.astro` |
| Fonctions éditoriales et CV en ligne | `src/pages/about.astro`, `src/pages/fr/index.astro` |
| Axes de recherche | `src/pages/research.astro` |
| Sélection à l’accueil et corrections de la bibliographie | `src/data/publications.config.json` |
| Notes originales des pages de publication | `src/data/publication-notes.ts` |

Pour proposer un CV PDF, déposer la version publique dans `public/cv.pdf` et donner à `profile.cvPdf` la valeur `'/cv.pdf'`. La page About affiche alors le lien.

Le portrait s’affiche à l’accueil et sur les pages de profil anglaise et française. Pour le remplacer, déposer un fichier optimisé dans `public/` et renseigner `profile.portrait` avec son chemin public, ses descriptions alternatives et ses dimensions réelles.

## Bibliographie

Le script commence par les DOI du dossier ORCID public `0000-0003-3545-5788`. Il les complète avec la recherche Crossref dont les auteurs portent exactement ce même ORCID. Les DOI sont normalisés et dédupliqués. Les métadonnées proviennent de Crossref ou, si le DOI y est absent, de DataCite. Les listes ne sont jamais construites à partir d’une recherche par nom.

La date affichée correspond à la première publication disponible, généralement la mise en ligne. Le moteur CSL peut employer la date du numéro pour la référence APA 7 lorsque l’éditeur affecte l’article à un volume ou un numéro. Les notices en ligne par anticipation sont identifiées comme telles. Les résumés des éditeurs ne sont pas importés.

Dans `src/data/publications.config.json` :

| Champ | Usage |
| --- | --- |
| `featured` | DOI à afficher à l’accueil, dans l’ordre souhaité |
| `extraDois` | DOI dont l’attribution a été vérifiée et que les sources ne découvrent pas encore |
| `exclude` | DOI ou identifiant interne à retirer |
| `corrections` | Champs à corriger, en utilisant `null` pour supprimer un champ |
| `manualWorks` | Travaux vérifiés sans DOI, avec un identifiant stable et un lien public |

Le champ `citationTitle` permet d’ajuster la casse du titre pour l’APA en gardant intact le titre affiché. Les corrections actuelles documentent notamment la pagination d’Applied Sciences, les titres déposés en casse anglaise de titre et la date de mise en ligne de l’article de Resuscitation Plus ([PubMed](https://pubmed.ncbi.nlm.nih.gov/?term=10.1016%2Fj.resplu.2026.101400)).

Pour lancer l’actualisation en local, exécuter `npm run sync:publications`. Le workflow **Sync publications and deploy** s’exécute lors d’un push sur `main`, toutes les six heures (04 h 17, 10 h 17, 16 h 17 et 22 h 17 UTC) et à la demande dans **Actions → Sync publications and deploy → Run workflow → main**. Aucun secret API n’est nécessaire.

Le workflow conserve la dernière version valide des notices qu’il n’arrive pas à actualiser et enregistre une nouvelle version de `src/data/publications.json` seulement si des métadonnées ont changé et que la compilation et les vérifications réussissent. Utiliser `exclude` pour retirer définitivement un DOI déjà présent dans la version validée. GitHub peut désactiver le déclenchement planifié d’un dépôt public après 60 jours d’inactivité. Pour le réactiver, ouvrir le workflow dans Actions et choisir **Enable workflow**. [Documentation GitHub](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)

Les fichiers dans `vendor/csl/` conservent les mentions de licence des dépôts [CSL Styles](https://github.com/citation-style-language/styles) et [CSL Locales](https://github.com/citation-style-language/locales). Les références sont calculées à la compilation avec citeproc-js. Le navigateur ne contacte aucune API de publications.

## Évaluations par les pairs

Le workflow actualise aussi la rubrique « Ad-hoc reviewer » lors de chaque exécution. Pour la mettre à jour en local, exécuter `npm run sync:peer-reviews`. Le script compte chaque évaluation publique du dossier ORCID une seule fois, même si plusieurs organismes l’ont attestée. Il retient le rôle de reviewer et utilise les ISSN pour retrouver les titres de revues dans Crossref. Seuls les effectifs par revue sont publiés. Une révision retirée du dossier public disparaît après la prochaine synchronisation réussie. Si ORCID est indisponible, le site conserve les données de `src/data/peer-reviews.json`.

## Publier sur GitHub Pages

Dans les [réglages Pages du dépôt](https://github.com/jeremytorrent/jeremytorrent.github.io/settings/pages), choisir **GitHub Actions** comme source. Le workflow compile le site, publie l’artefact et indique l’adresse du déploiement. [Documentation GitHub](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

### Relier jeremytorrent.com

1. Dans les [réglages Pages du compte GitHub](https://github.com/settings/pages), lancer la vérification de `jeremytorrent.com`. Dans Infomaniak, ajouter le TXT donné par GitHub pour `_github-pages-challenge-jeremytorrent`. Vérifier le domaine dans GitHub et conserver le TXT. [Vérification GitHub](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages)
2. Dans les réglages Pages du dépôt, enregistrer `jeremytorrent.com` sous **Custom domain**. Dans **Infomaniak Manager → Domaine → jeremytorrent.com → Zone DNS**, ajouter les enregistrements ci-dessous avec le TTL par défaut. Remplacer uniquement les enregistrements web incompatibles et conserver les entrées de messagerie et de vérification. [GitHub](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) · [Infomaniak](https://www.infomaniak.com/fr/support/faq/2051/modifier-la-zone-dns-mode-avance-dun-domaine-gere-par-infomaniak)
3. Après validation du DNS et émission du certificat, activer **Enforce HTTPS** dans le dépôt. Vérifier que `www.jeremytorrent.com` redirige vers `https://jeremytorrent.com/`. [GitHub](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site)

| Nom | Type | Valeur |
| --- | --- | --- |
| `@` | A | `185.199.108.153` |
| `@` | A | `185.199.109.153` |
| `@` | A | `185.199.110.153` |
| `@` | A | `185.199.111.153` |
| `www` | CNAME | `jeremytorrent.github.io` |

### Soumettre le site à Google

Dans [Google Search Console](https://search.google.com/search-console), ajouter une propriété de type **Domaine** pour `jeremytorrent.com`. Publier le TXT de Google à la racine chez Infomaniak et cliquer sur **Vérifier**. Dans **Sitemaps**, soumettre `https://jeremytorrent.com/sitemap.xml` une fois le domaine public. Utiliser **Inspection de l’URL** pour vérifier l’accueil et demander son indexation. [Vérification](https://support.google.com/webmasters/answer/9008080) · [Sitemaps](https://support.google.com/webmasters/answer/7451001)

Les pages sont prérendues, avec des URL canoniques sur le domaine principal, des métadonnées Open Graph et les données structurées de l’entité `https://jeremytorrent.com/#person`. Le sitemap et robots.txt sont générés à chaque compilation.
