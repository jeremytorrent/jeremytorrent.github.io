import { navigation, profile, profilePaths } from '../data/profile';
import { displayAuthor, isoDate } from './publication';
import type { Work } from './publication';

export function pageGraph(
  site: URL,
  path: string,
  title: string,
  description: string,
  kind: 'website' | 'profile' | 'page',
  work?: Work,
  language: 'en' | 'fr' = 'en',
): Record<string, unknown> {
  const url = new URL(path, site).href;
  const personId = new URL('/#person', site).href;
  const websiteId = new URL('/#website', site).href;
  const isFrench = language === 'fr';
  const graph: Record<string, unknown>[] = [];

  if (kind === 'website' || kind === 'profile') {
    graph.push({
      '@type': 'Person',
      '@id': personId,
      name: profile.name,
      alternateName: profile.alternateName,
      url: site.href,
      description: isFrench ? description : profile.bio,
      jobTitle: profile.role,
      affiliation: { '@type': 'Organization', name: isFrench ? profile.affiliationFr : profile.affiliation },
      identifier: { '@type': 'PropertyValue', propertyID: 'ORCID', value: profile.orcid },
      image: new URL(profile.portrait.path, site).href,
      sameAs: profile.profiles.map(({ url }) => url),
      knowsAbout: isFrench ? ['Management du sport', 'Gouvernance du sport'] : ['Sport management', 'Sport governance'],
      alumniOf: { '@type': 'CollegeOrUniversity', name: 'University of Neuchâtel' },
      ...(kind === 'profile' ? {
        hasCredential: [{
          '@type': 'EducationalOccupationalCredential',
          name: 'Oxford Executive Leadership Programme',
          credentialCategory: 'Executive education certificate',
        }, {
          '@type': 'EducationalOccupationalCredential',
          name: 'Lean Six Sigma Black Belt (ICBB)',
        }, {
          '@type': 'EducationalOccupationalCredential',
          name: 'Professional Agile Leadership™ I (PAL I)',
        }],
      } : {}),
    });
  }

  if (kind === 'website') {
    graph.push({
      '@type': 'WebSite',
      '@id': websiteId,
      url,
      name: profile.name,
      description,
      inLanguage: language,
      publisher: { '@id': personId },
    }, {
      '@type': 'WebPage',
      '@id': `${url}#page`,
      url,
      name: title,
      description,
      inLanguage: language,
      isPartOf: { '@id': websiteId },
      mainEntity: { '@id': personId },
    });
  } else {
    const breadcrumbId = `${url}#breadcrumb`;
    graph.push({
      '@type': kind === 'profile' ? 'ProfilePage' : 'WebPage',
      '@id': `${url}#page`,
      url,
      name: title,
      description,
      inLanguage: language,
      isPartOf: { '@id': websiteId },
      mainEntity: kind === 'profile' ? { '@id': personId } : work ? { '@id': `${url}#article` } : undefined,
      breadcrumb: { '@id': breadcrumbId },
    });
    const section = work ? navigation.find((link) => link.path === '/publications/') : undefined;
    const home = navigation[0];
    const crumbs = [
      { label: isFrench ? home.labelFr : home.label, path: home.path },
      ...(section ? [section] : []),
      { label: work?.title ?? (isFrench ? 'À propos' : navigation.find((link) => link.path === path)?.label) ?? title, path },
    ];
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': breadcrumbId,
      itemListElement: crumbs.map((item, index) => ({
        '@type': 'ListItem', position: index + 1, name: item.label, item: new URL(item.path, site).href,
      })),
    });
  }

  if (work) {
    graph.push({
      '@type': 'ScholarlyArticle',
      '@id': `${url}#article`,
      url,
      headline: work.title,
      description,
      identifier: { '@type': 'PropertyValue', propertyID: 'DOI', value: work.doi },
      sameAs: work.url,
      datePublished: isoDate(work.published),
      inLanguage: work.language ?? 'en',
      author: work.authors.map((person) => {
        // Some publishers omit ORCID even on these manually curated article pages.
        const name = displayAuthor(person);
        const isSiteAuthor = person.orcid
          ? person.orcid === profile.orcid
          : name === profile.name || name === profile.alternateName;
        const orcid = isSiteAuthor ? profile.orcid : person.orcid;
        return {
          '@type': 'Person',
          '@id': isSiteAuthor ? personId : undefined,
          name,
          url: isSiteAuthor ? new URL(profilePaths.en, site).href : undefined,
          sameAs: orcid ? `https://orcid.org/${orcid}` : undefined,
        };
      }),
      isPartOf: work.venue ? { '@type': 'Periodical', name: work.venue } : undefined,
      mainEntityOfPage: { '@id': `${url}#page` },
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
