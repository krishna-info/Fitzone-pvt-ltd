import { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronLeft, FileText, Search, Calendar, User, Tag, Link2 } from 'lucide-react';
import { getDb } from '@/lib/db';
import { PostFormModal } from '@/components/admin/PostFormModal';
import { DeletePostButton } from '@/components/admin/DeletePostButton';
import { TogglePostStatusButton } from '@/components/admin/TogglePostStatusButton';
import { Pagination } from '@/components/ui/Pagination';

export const metadata: Metadata = {
  title: 'Blog Management | FitZone Admin',
};

export const dynamic = 'force-dynamic';

export default async function BlogManagementPage({
  searchParams,
}: {
  searchParams: { page?: string; q?: string; status?: string };
}) {
  const db = getDb();

  const page = Math.max(1, Number(searchParams?.page) || 1);
  const query = (searchParams?.q || '').trim();
  const status = searchParams?.status === 'published' || searchParams?.status === 'draft'
    ? searchParams.status
    : 'all';
  const limit = 12;
  const offset = (page - 1) * limit;

  let posts: any[] = [];
  let totalPosts = 0;

  try {
    if (db) {
      const conditions: string[] = [];
      const bindings: (string | number)[] = [];

      if (query) {
        conditions.push('(title LIKE ? OR slug LIKE ? OR category LIKE ?)');
        const likePattern = `%${query}%`;
        bindings.push(likePattern, likePattern, likePattern);
      }

      if (status === 'published') {
        conditions.push('is_published = 1');
      } else if (status === 'draft') {
        conditions.push('is_published = 0');
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const { results: countResults } = await db
        .prepare(`SELECT COUNT(*) as count FROM posts ${whereClause}`)
        .bind(...bindings)
        .all();
      totalPosts =
        countResults && countResults[0]?.count ? Number(countResults[0].count) : 0;

      const { results } = await db
        .prepare(
          `SELECT * FROM posts ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`
        )
        .bind(...bindings, limit, offset)
        .all();
      posts = results || [];
    }
  } catch (error: any) {
    console.error('Error fetching posts:', error?.message || error);
  }

  const totalPages = Math.ceil(totalPosts / limit);

  return (
    <div className="bg-brand-surface min-h-screen pb-20">
      {/* Header */}
      <div className="bg-brand-dark py-8 px-8">
        <div className="max-w-screen-xl mx-auto flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <Link
              href="/admin"
              className="text-brand-secondary text-sm font-bold flex items-center gap-2 hover:translate-x-1 transition-transform mb-4"
            >
              <ChevronLeft className="w-4 h-4" /> Back to Dashboard
            </Link>
            <h1 className="text-3xl font-black text-white tracking-tight">
              Blog Management
            </h1>
          </div>
          <PostFormModal />
        </div>
      </div>

      <div className="max-w-screen-xl mx-auto px-8 -mt-6">
        <div className="bg-white rounded-[2rem] shadow-card border border-gray-100 overflow-hidden">
          {/* Toolbar */}
          <div className="p-6 border-b border-gray-50 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gray-50/50">
            <form method="GET" action="/admin/blog" className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-muted" />
                <input
                  type="text"
                  name="q"
                  defaultValue={query}
                  placeholder="Search title, slug, or category..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-brand-primary outline-none bg-white text-sm"
                />
              </div>
              <select
                name="status"
                defaultValue={status}
                className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-medium text-brand-dark focus:ring-2 focus:ring-brand-primary outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-brand-primary text-white text-sm font-bold hover:opacity-90 transition-opacity"
              >
                Filter
              </button>
              {(query || status !== 'all') && (
                <Link
                  href="/admin/blog"
                  className="px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-medium text-brand-muted hover:text-brand-dark"
                >
                  Clear
                </Link>
              )}
            </form>
            <div className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-bold text-brand-dark flex items-center gap-2">
              <FileText className="w-4 h-4 text-brand-primary" />
              {totalPosts} Articles Total
            </div>
          </div>

          <div className="p-8">
            <div className="space-y-4">
              {posts && posts.length > 0 ? (
                posts.map((post) => (
                  <div
                    key={post.id}
                    className="flex flex-col md:flex-row gap-6 p-6 bg-white rounded-[1.5rem] border border-gray-100 hover:border-brand-primary/20 hover:shadow-float transition-all group"
                  >
                    <div className="w-full md:w-48 h-32 relative rounded-xl overflow-hidden bg-gray-100 flex-shrink-0">
                      <Image
                        src={
                          post.image ||
                          'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?q=80&w=1740'
                        }
                        alt={post.title}
                        fill
                        className="object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    </div>

                    <div className="flex-1 flex flex-col justify-between py-1">
                      <div>
                        <div className="flex flex-wrap items-center gap-3 mb-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest ${
                              post.is_published
                                ? 'bg-green-100 text-green-700'
                                : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {post.is_published ? 'Published' : 'Draft'}
                          </span>
                          <span className="text-[10px] font-bold text-brand-primary uppercase tracking-widest">
                            {post.category}
                          </span>
                          {post.promo_product_slug && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold">
                              <Tag className="w-3 h-3" /> {post.promo_product_slug}
                            </span>
                          )}
                          {!post.promo_product_slug && post.promo_category_slug && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[10px] font-bold">
                              <Tag className="w-3 h-3" /> {post.promo_category_slug}
                            </span>
                          )}
                        </div>
                        <h3 className="text-lg font-black text-brand-dark line-clamp-1 group-hover:text-brand-primary transition-colors">
                          {post.title}
                        </h3>
                        <p className="text-sm text-brand-muted line-clamp-2 mt-2 leading-relaxed">
                          {post.excerpt}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-6 mt-4 pt-4 border-t border-gray-50">
                        <div className="flex items-center gap-2 text-xs font-bold text-brand-muted">
                          <User className="w-3 h-3" /> {post.author_name}
                        </div>
                        <div className="flex items-center gap-2 text-xs font-bold text-brand-muted">
                          <Calendar className="w-3 h-3" />{' '}
                          {new Date(post.created_at).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-mono text-brand-muted">
                          <Link2 className="w-3 h-3" /> /{post.slug}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-row md:flex-col items-center justify-center gap-3">
                      <PostFormModal post={post} />
                      <TogglePostStatusButton
                        id={post.id}
                        isPublished={Boolean(post.is_published)}
                      />
                      <DeletePostButton id={post.id} title={post.title} />
                      <Link
                        href={`/article/${post.slug}`}
                        target="_blank"
                        className="p-2 bg-gray-50 rounded-lg text-brand-dark hover:bg-brand-secondary transition-colors border border-gray-100"
                        title="View Post"
                      >
                        <Search className="w-4 h-4" />
                      </Link>
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-20 text-center">
                  <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mx-auto text-gray-300 mb-4">
                    <FileText className="w-10 h-10" />
                  </div>
                  <h3 className="text-xl font-bold text-brand-dark">No articles found</h3>
                  <p className="text-brand-muted mt-2">
                    {query || status !== 'all'
                      ? 'Try adjusting your search or status filter.'
                      : 'Start sharing insights with your community.'}
                  </p>
                </div>
              )}
            </div>

            <Pagination
              currentPage={page}
              totalPages={totalPages}
              basePath="/admin/blog"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
