import type { APIRoute } from 'astro';
import { navigation, profilePaths } from '../data/profile';
import { publicationPages } from '../lib/publications';

export const GET: APIRoute = ({ site }) => {
  const paths = [...navigation.map(({ path }) => path), profilePaths.fr, ...publicationPages.map(({ slug }) => `/publications/${slug}/`)];
  const urls = paths.map((path) => `  <url><loc>${new URL(path, site).href}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, {
    headers: { 'content-type': 'application/xml; charset=utf-8' },
  });
};
