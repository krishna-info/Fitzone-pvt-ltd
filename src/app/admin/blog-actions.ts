'use server';

import { getDb, getBucket } from '@/lib/db';
import { getUser } from '@/lib/auth';
import { revalidatePath } from 'next/cache';

const OPTIONAL_POSTS_COLUMNS: Array<{ name: string; definition: string }> = [
  { name: 'author_slug', definition: 'TEXT' },
  { name: 'promo_product_slug', definition: 'TEXT' },
  { name: 'promo_category_slug', definition: 'TEXT' },
  { name: 'updated_at', definition: 'DATETIME DEFAULT CURRENT_TIMESTAMP' },
];

async function requireAdmin(): Promise<{ error?: string }> {
  const session = await getUser();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!session?.user || role !== 'admin') {
    return { error: 'Unauthorized: admin access required.' };
  }
  return {};
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function revalidateBlogPaths(slug?: string | null, previousSlug?: string | null) {
  revalidatePath('/article');
  revalidatePath('/admin/blog');
  revalidatePath('/sitemaps/dynamic/sitemap.xml');
  if (slug) {
    revalidatePath(`/article/${slug}`);
  }
  if (previousSlug && previousSlug !== slug) {
    revalidatePath(`/article/${previousSlug}`);
  }
}

/**
 * Inspect live `posts` table columns and auto-add any missing optional columns
 * so D1 databases created before schema updates never fail with SQLITE_ERROR.
 */
async function ensurePostsColumns(db: NonNullable<ReturnType<typeof getDb>>): Promise<Set<string>> {
  const columns = new Set<string>();

  try {
    const { results } = await db.prepare('PRAGMA table_info(posts)').all();
    for (const row of results || []) {
      const name = (row as { name?: string }).name;
      if (name) columns.add(name);
    }
  } catch (err) {
    console.error('Failed to inspect posts table schema:', err);
    return columns;
  }

  for (const col of OPTIONAL_POSTS_COLUMNS) {
    if (!columns.has(col.name)) {
      try {
        await db.prepare(`ALTER TABLE posts ADD COLUMN ${col.name} ${col.definition}`).run();
        columns.add(col.name);
      } catch (err) {
        // Non-fatal: if ALTER fails (e.g., concurrent migration), column stays excluded from writes
        console.warn(`Could not auto-add column posts.${col.name}:`, err);
      }
    }
  }

  return columns;
}

export async function upsertPost(formData: FormData) {
  const auth = await requireAdmin();
  if (auth.error) return { error: auth.error };

  const db = getDb();
  if (!db) return { error: 'Database connection unavailable.' };

  const bucket = getBucket();

  const existingId = (formData.get('id') as string) || '';
  const isUpdate = Boolean(existingId);
  const id = existingId || crypto.randomUUID();

  const title = ((formData.get('title') as string) || '').trim();
  const rawSlug = ((formData.get('slug') as string) || '').trim();
  const slug = slugify(rawSlug || title);
  const excerpt = ((formData.get('excerpt') as string) || '').trim();
  const content = (formData.get('content') as string) || '';
  const category = ((formData.get('category') as string) || '').trim() || 'Trends';

  const author_name = ((formData.get('author_name') as string) || '').trim() || 'Admin';
  const author_role = ((formData.get('author_role') as string) || '').trim() || 'Executive';
  const author_avatar = ((formData.get('author_avatar') as string) || '').trim();
  const rawAuthorSlug = ((formData.get('author_slug') as string) || '').trim();
  const author_slug = slugify(rawAuthorSlug || author_name) || null;

  const promo_product_slug =
    ((formData.get('promo_product_slug') as string) || '').trim() || null;
  const promo_category_slug =
    ((formData.get('promo_category_slug') as string) || '').trim() || null;

  const is_published = formData.get('is_published') === 'true' ? 1 : 0;
  const rawPublishedAt = ((formData.get('published_at') as string) || '').trim();
  const parsedPublishedAt = rawPublishedAt ? new Date(rawPublishedAt) : new Date();
  const published_at = Number.isNaN(parsedPublishedAt.getTime())
    ? new Date().toISOString()
    : parsedPublishedAt.toISOString();
  const nowIso = new Date().toISOString();

  if (!title) {
    return { error: 'Title is required.' };
  }
  if (!slug) {
    return { error: 'A valid slug or title is required.' };
  }

  // Handle Image Upload
  let imageUrl = ((formData.get('existing_image') as string) || '').trim();
  const imageFile = formData.get('image') as File | null;

  if (imageFile && imageFile.size > 0) {
    if (!bucket) {
      return { error: 'Storage bucket unavailable for image upload.' };
    }
    const buffer = Buffer.from(await imageFile.arrayBuffer());
    const imageKey = `blog/${crypto.randomUUID()}.webp`;
    await bucket.put(imageKey, buffer, {
      httpMetadata: { contentType: 'image/webp' },
    });
    const r2BaseUrl = process.env.NEXT_PUBLIC_R2_PUBLIC_URL || '';
    imageUrl = `${r2BaseUrl.replace(/\/$/, '')}/${imageKey}`;
  }

  let previousSlug: string | null = null;

  try {
    const availableColumns = await ensurePostsColumns(db);

    const fieldValues: Record<string, string | number | null> = {
      title,
      slug,
      excerpt,
      content,
      image: imageUrl,
      category,
      author_name,
      author_role,
      author_avatar,
      author_slug,
      promo_product_slug,
      promo_category_slug,
      is_published,
      published_at,
      updated_at: nowIso,
    };

    const activeEntries = Object.entries(fieldValues).filter(([col]) =>
      availableColumns.size === 0 ? true : availableColumns.has(col)
    );

    if (isUpdate) {
      const existingPost = await db
        .prepare('SELECT slug FROM posts WHERE id = ?')
        .bind(id)
        .first();
      previousSlug = (existingPost as { slug?: string } | null)?.slug || null;

      const setClause = activeEntries.map(([col]) => `${col} = ?`).join(', ');
      const values = activeEntries.map(([, val]) => val);

      await db
        .prepare(`UPDATE posts SET ${setClause} WHERE id = ?`)
        .bind(...values, id)
        .run();
    } else {
      const insertCols = ['id', ...activeEntries.map(([col]) => col)];
      const placeholders = insertCols.map(() => '?').join(', ');
      const values = [id, ...activeEntries.map(([, val]) => val)];

      await db
        .prepare(`INSERT INTO posts (${insertCols.join(', ')}) VALUES (${placeholders})`)
        .bind(...values)
        .run();
    }
  } catch (error: any) {
    console.error('Error upserting post:', error);
    const msg = String(error?.message || '').toLowerCase();
    if (msg.includes('unique') || msg.includes('constraint')) {
      return {
        error: 'An article with this slug already exists. Please choose a unique slug.',
      };
    }
    return { error: error?.message || 'Failed to save article.' };
  }

  revalidateBlogPaths(slug, previousSlug);
  return { success: true };
}

export async function deletePost(id: string) {
  const auth = await requireAdmin();
  if (auth.error) return { error: auth.error };

  const db = getDb();
  if (!db) return { error: 'Database connection unavailable.' };

  let deletedSlug: string | null = null;
  try {
    const existingPost = await db
      .prepare('SELECT slug FROM posts WHERE id = ?')
      .bind(id)
      .first();
    deletedSlug = (existingPost as { slug?: string } | null)?.slug || null;

    await db.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
  } catch (error: any) {
    console.error('Error deleting post:', error);
    return { error: error?.message || 'Failed to delete article.' };
  }

  revalidateBlogPaths(deletedSlug);
  return { success: true };
}

export async function getAvailableProducts() {
  const auth = await requireAdmin();
  if (auth.error) return [];

  const db = getDb();
  if (!db) return [];

  try {
    const { results } = await db
      .prepare('SELECT slug, name, category FROM products WHERE is_active = 1 ORDER BY name')
      .all();
    return results || [];
  } catch (error) {
    console.error('Error fetching available products:', error);
    return [];
  }
}

export async function togglePostStatus(id: string, is_published: boolean) {
  const auth = await requireAdmin();
  if (auth.error) return { error: auth.error };

  const db = getDb();
  if (!db) return { error: 'Database connection unavailable.' };

  let postSlug: string | null = null;
  try {
    const availableColumns = await ensurePostsColumns(db);
    const existingPost = await db
      .prepare('SELECT slug FROM posts WHERE id = ?')
      .bind(id)
      .first();
    postSlug = (existingPost as { slug?: string } | null)?.slug || null;

    if (availableColumns.size === 0 || availableColumns.has('updated_at')) {
      await db
        .prepare('UPDATE posts SET is_published = ?, updated_at = ? WHERE id = ?')
        .bind(is_published ? 1 : 0, new Date().toISOString(), id)
        .run();
    } else {
      await db
        .prepare('UPDATE posts SET is_published = ? WHERE id = ?')
        .bind(is_published ? 1 : 0, id)
        .run();
    }
  } catch (error: any) {
    console.error('Error toggling post status:', error);
    return { error: error?.message || 'Failed to update status.' };
  }

  revalidateBlogPaths(postSlug);
  return { success: true };
}
