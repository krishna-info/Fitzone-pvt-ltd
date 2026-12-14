'use server';

import { getDb, getBucket } from '@/lib/db';
import { getUser } from '@/lib/auth';
import { revalidatePath } from 'next/cache';

async function requireAdmin(): Promise<{ error?: string }> {
  const session = await getUser();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!session?.user || (role && role !== 'admin')) {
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
    if (isUpdate) {
      const existingPost = await db
        .prepare('SELECT slug FROM posts WHERE id = ?')
        .bind(id)
        .first();
      previousSlug = (existingPost as { slug?: string } | null)?.slug || null;

      await db
        .prepare(
          `UPDATE posts SET 
            title = ?, slug = ?, excerpt = ?, content = ?, image = ?, 
            category = ?, author_name = ?, author_role = ?, author_avatar = ?, author_slug = ?,
            promo_product_slug = ?, promo_category_slug = ?,
            is_published = ?, published_at = ?, updated_at = ?
          WHERE id = ?`
        )
        .bind(
          title,
          slug,
          excerpt,
          content,
          imageUrl,
          category,
          author_name,
          author_role,
          author_avatar,
          author_slug,
          promo_product_slug,
          promo_category_slug,
          is_published,
          published_at,
          nowIso,
          id
        )
        .run();
    } else {
      await db
        .prepare(
          `INSERT INTO posts (
            id, title, slug, excerpt, content, image, 
            category, author_name, author_role, author_avatar, author_slug,
            promo_product_slug, promo_category_slug,
            is_published, published_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          title,
          slug,
          excerpt,
          content,
          imageUrl,
          category,
          author_name,
          author_role,
          author_avatar,
          author_slug,
          promo_product_slug,
          promo_category_slug,
          is_published,
          published_at,
          nowIso
        )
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
    const existingPost = await db
      .prepare('SELECT slug FROM posts WHERE id = ?')
      .bind(id)
      .first();
    postSlug = (existingPost as { slug?: string } | null)?.slug || null;

    await db
      .prepare('UPDATE posts SET is_published = ?, updated_at = ? WHERE id = ?')
      .bind(is_published ? 1 : 0, new Date().toISOString(), id)
      .run();
  } catch (error: any) {
    console.error('Error toggling post status:', error);
    return { error: error?.message || 'Failed to update status.' };
  }

  revalidateBlogPaths(postSlug);
  return { success: true };
}
