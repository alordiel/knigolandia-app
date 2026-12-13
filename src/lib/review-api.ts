import { ApiError, apiJson } from '@/lib/api';
import type { BrowseKind } from '@/lib/browse';
import { API_URL } from '@/lib/config';

export type ReviewPost = {
  id: number;
  html: string;
  /** Unix seconds. */
  modified: number;
  /** ISO date of publication, when known. */
  date?: string;
  link?: string;
};

/** Review body + metadata (`app/v1/reviews/{id}`, docs/WORDPRESS.md §3). */
export async function fetchReview(id: number): Promise<ReviewPost> {
  return apiJson<ReviewPost>(`reviews/${id}`);
}

/** Resolves an internal review link; null when the slug isn't a review in the app (404). */
export async function fetchPostIdBySlug(slug: string): Promise<number | null> {
  try {
    // The path segment may still be percent-encoded; encode it exactly once.
    const { id } = await apiJson<{ id: number }>(`reviews?slug=${encodeURIComponent(decodeURIComponent(slug))}`);
    return id;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export type Related = { sameAuthor: number[]; similar: number[] };

export async function fetchRelated(id: number): Promise<Related> {
  return apiJson<Related>(`related/${id}`);
}

/** Site term archives (`/book-author/{slug}/` …) → WP taxonomy and the catalogue lookup it maps to. */
const TERM_ARCHIVES: Record<string, { taxonomy: string; kind: BrowseKind }> = {
  'book-author': { taxonomy: 'book_author', kind: 'authors' },
  'book-translator': { taxonomy: 'book_translator', kind: 'translators' },
  'book-genre': { taxonomy: 'book_genre', kind: 'genres' },
  'book-publisher': { taxonomy: 'book_publisher', kind: 'publishers' },
};

/**
 * Resolves a term archive link to `{ kind, id }`; null when the path isn't a term archive or the term
 * isn't found. Term IDs are the catalogue lookup keys (docs/WORDPRESS.md). Cyrillic slugs are stored
 * percent-encoded and `?slug=` doesn't match them, so fall back to a name search and compare slugs.
 */
export async function resolveTermLink(pathname: string): Promise<{ kind: BrowseKind; id: number } | null> {
  const [base, rawSlug] = pathname.split('/').filter(Boolean);
  const archive = TERM_ARCHIVES[base];
  if (!archive || !rawSlug) return null;
  const slug = safeDecode(rawSlug);
  const url = `${API_URL}/wp/v2/${archive.taxonomy}?_fields=id,slug&`;
  type Term = { id: number; slug: string };
  let terms = await apiJson<Term[]>(url + `slug=${encodeURIComponent(slug)}`);
  if (!terms.length) {
    const found = await apiJson<Term[]>(url + `per_page=20&search=${encodeURIComponent(slug.replace(/-/g, ' '))}`);
    terms = found.filter((t) => safeDecode(t.slug).toLowerCase() === slug.toLowerCase());
  }
  return terms[0] ? { kind: archive.kind, id: terms[0].id } : null;
}

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
