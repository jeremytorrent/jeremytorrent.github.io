import type { APIRoute } from 'astro';
import { navigation, profilePaths } from '../data/profile';
import { lastModified } from '../lib/last-modified';
import { publicationPages } from '../lib/publications';

const profile = 'src/data/profile.ts';
const career = 'src/components/Career.astro';
const notes = 'src/data/publication-notes.ts';
const bibliography = ['src/data/publications.json', 'src/data/publications.config.json', notes];
const contentSources: Record<string, string[]> = {
  '/': ['src/pages/index.astro', profile, ...bibliography],
  '/fr/': ['src/pages/fr/index.astro', profile, career, ...bibliography],
  '/research/': ['src/pages/research.astro', profile, 'src/components/StomFeature.astro', notes],
  '/publications/': ['src/pages/publications/index.astro', 'src/components/PublicationEntry.astro', ...bibliography],
  '/about/': ['src/pages/about.astro', profile, career, 'src/data/peer-reviews.json'],
  '/contact/': ['src/pages/contact.astro', profile],
};

export const GET: APIRoute = ({ site }) => {
  const pages = [...navigation.map(({ path }) => path), profilePaths.fr].map((path) => ({
    path,
    modified: lastModified(contentSources[path]),
  }));
  for (const { slug, lastModified: editorialDate } of publicationPages) {
    pages.push({
      path: `/publications/${slug}/`,
      modified: lastModified(['src/pages/publications/[slug].astro', 'src/lib/citation.ts'], editorialDate),
    });
  }
  const urls = pages.map(({ path, modified }) => {
    const date = modified ? `<lastmod>${modified}</lastmod>` : '';
    return `  <url><loc>${new URL(path, site).href}</loc>${date}</url>`;
  }).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, {
    headers: { 'content-type': 'application/xml; charset=utf-8' },
  });
};
