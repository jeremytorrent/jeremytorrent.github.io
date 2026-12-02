import { profile } from '../src/data/profile.ts';

const attemptLimit = 3;

export async function getJson<T>(url: string, allowMissing = false): Promise<T | undefined> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': `JeremyTorrentAcademicSite/1.0 (mailto:${profile.email})`,
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (response.status === 404 && allowMissing) return undefined;
      if (response.ok) return await response.json() as T;
      throw new Error(`HTTP ${response.status} for ${url}`);
    } catch (error) {
      if (attempt === attemptLimit) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)));
    }
  }
}
