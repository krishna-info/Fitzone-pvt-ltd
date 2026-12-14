import { Metadata } from 'next';
import { getDb } from '@/lib/db';
import { parseProduct, Product } from '@/lib/products';
import {
  renderArticleContent,
  stripToPlainText,
  estimateReadingTime,
} from '@/lib/article-content';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Calendar, ChevronLeft, Clock } from 'lucide-react';
import { ProductNativeAd } from '@/components/blog/ProductNativeAd';

interface Props {
  params: { slug: string };
}

function formatArticleDate(dateValue?: string | null): string | null {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const db = getDb();
  if (!db) {
    return { title: 'FitZone Insights' };
  }

  let post: any = null;
  try {
    post = await db
      .prepare('SELECT title, excerpt, image FROM posts WHERE slug = ? AND is_published = 1')
      .bind(params.slug)
      .first();
  } catch (error) {
    console.error('Failed to generate metadata for blog post:', error);
    throw error;
  }

  if (!post) return { title: 'Post Not Found' };

  const canonicalUrl = `https://www.fitzoneapparels.com/article/${params.slug}`;
  const ogImages = post.image ? [post.image] : [];

  return {
    title: `${post.title} | FitZone Insights`,
    description: post.excerpt || undefined,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: post.title,
      description: post.excerpt || undefined,
      url: canonicalUrl,
      images: ogImages,
      type: 'article',
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description: post.excerpt || undefined,
      images: ogImages.length > 0 ? ogImages : undefined,
    },
  };
}

export const dynamic = 'force-dynamic';

export default async function BlogPostPage({ params }: Props) {
  const db = getDb();
  if (!db) {
    throw new Error('Database context unavailable');
  }

  let post: any = null;
  let recentPosts: any[] = [];
  let promoProducts: Product[] = [];

  try {
    post = await db
      .prepare('SELECT * FROM posts WHERE slug = ? AND is_published = 1')
      .bind(params.slug)
      .first();
  } catch (error) {
    console.error('Failed to fetch blog post:', error);
    throw error;
  }

  if (!post) {
    notFound();
  }

  try {
    const { results: rPosts } = await db
      .prepare(
        'SELECT id, slug, title, image, published_at FROM posts WHERE is_published = 1 AND slug != ? ORDER BY published_at DESC LIMIT 3'
      )
      .bind(params.slug)
      .all();
    recentPosts = rPosts || [];

    const { results: pProducts } = await db
      .prepare('SELECT * FROM products WHERE is_active = 1')
      .all();
    promoProducts = (pProducts || []).map(parseProduct);
  } catch (error) {
    console.error('Failed to fetch secondary post details:', error);
  }

  // Determine which product to promote
  let promoProduct: Product | null = null;

  if (post.promo_product_slug) {
    promoProduct =
      promoProducts.find((p) => p.slug === post.promo_product_slug) || null;
  }

  if (!promoProduct && post.promo_category_slug) {
    const categoryProducts = promoProducts.filter(
      (p) => p.category_slug === post.promo_category_slug
    );
    if (categoryProducts.length > 0) {
      promoProduct =
        categoryProducts[Math.floor(Math.random() * categoryProducts.length)];
    }
  }

  if (!promoProduct && promoProducts.length > 0) {
    const postCategory = (post.category || '').toLowerCase();
    promoProduct =
      (postCategory
        ? promoProducts.find((p) => {
            const prodCategory = (p.category || '').toLowerCase();
            return (
              prodCategory.includes(postCategory) ||
              postCategory.includes(prodCategory)
            );
          })
        : undefined) ||
      promoProducts[Math.floor(Math.random() * promoProducts.length)];
  }

  const renderedHtml = renderArticleContent(post.content);
  const readingTimeMinutes = estimateReadingTime(post.content);
  const formattedPublishedDate = formatArticleDate(
    post.published_at || post.created_at
  );

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.excerpt || '',
    ...(post.image
      ? {
          image: {
            '@type': 'ImageObject',
            url: post.image,
            width: 1200,
            height: 630,
          },
        }
      : {}),
    ...(post.published_at || post.created_at
      ? { datePublished: post.published_at || post.created_at }
      : {}),
    ...(post.updated_at || post.published_at || post.created_at
      ? { dateModified: post.updated_at || post.published_at || post.created_at }
      : {}),
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `https://www.fitzoneapparels.com/article/${post.slug}`,
    },
    articleBody: stripToPlainText(post.content),
    author: {
      '@type': 'Person',
      name: post.author_name || 'FitZone Editorial',
      ...(post.author_slug
        ? { url: `https://www.fitzoneapparels.com/author/${post.author_slug}` }
        : {}),
      ...(post.author_avatar ? { image: post.author_avatar } : {}),
    },
    publisher: {
      '@type': 'Organization',
      name: 'FitZone Apparels',
      logo: {
        '@type': 'ImageObject',
        url: 'https://www.fitzoneapparels.com/logo.png',
      },
    },
  };

  const safeJsonLd = JSON.stringify(jsonLd).replace(/</g, '\\u003c');

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd }}
      />
      <article className="bg-white min-h-screen">
        {/* Article Header */}
        <header className="relative w-full h-[50vh] min-h-[400px] flex items-end bg-brand-dark">
          <div className="absolute inset-0">
            {post.image && (
              <Image
                src={post.image}
                alt={post.title}
                fill
                className="object-cover"
                priority
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-brand-dark via-brand-dark/40 to-transparent" />
          </div>

          <div className="relative z-10 max-w-screen-xl mx-auto px-4 pb-12 w-full">
            <Link
              href="/article"
              className="inline-flex items-center text-brand-secondary hover:text-white transition-colors mb-6 font-semibold uppercase text-sm tracking-widest"
            >
              <ChevronLeft className="w-4 h-4 mr-2" /> Back to Blog
            </Link>
            <div className="space-y-4 max-w-4xl">
              {post.category && (
                <span className="bg-brand-primary text-white text-xs font-bold uppercase px-3 py-1 rounded-full">
                  {post.category}
                </span>
              )}
              <h1 className="text-3xl md:text-5xl lg:text-6xl font-extrabold text-white leading-tight uppercase tracking-tight">
                {post.title}
              </h1>
              <div className="flex flex-wrap items-center text-gray-300 gap-6 pt-4">
                {formattedPublishedDate && (
                  <div className="flex items-center">
                    <Calendar className="w-4 h-4 mr-2 text-brand-secondary" />
                    {formattedPublishedDate}
                  </div>
                )}
                <div className="flex items-center">
                  <Clock className="w-4 h-4 mr-2 text-brand-secondary" />
                  {readingTimeMinutes} min read
                </div>
                <div className="flex items-center">
                  {post.author_avatar && (
                    <div className="relative w-8 h-8 rounded-full overflow-hidden mr-3 border border-white/20">
                      <Image
                        src={post.author_avatar}
                        alt={post.author_name || 'Author'}
                        fill
                        className="object-cover"
                      />
                    </div>
                  )}
                  <div>
                    <p className="font-bold text-white text-sm">
                      {post.author_name || 'FitZone Editorial'}
                    </p>
                    {post.author_role && (
                      <p className="text-xs text-gray-400">{post.author_role}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Article Content */}
        <section className="py-20">
          <div className="max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-16">
              {/* Main Content */}
              <div className="lg:col-span-8">
                {renderedHtml ? (
                  <div
                    className="prose prose-lg max-w-none prose-headings:text-brand-dark prose-headings:font-extrabold prose-headings:uppercase prose-p:text-brand-muted prose-p:leading-relaxed prose-strong:text-brand-dark prose-li:text-brand-muted prose-a:text-brand-primary prose-a:underline prose-img:rounded-brand-lg"
                    dangerouslySetInnerHTML={{ __html: renderedHtml }}
                  />
                ) : (
                  <p className="text-brand-muted italic">
                    Article content is currently unavailable.
                  </p>
                )}

                {/* Internal Promotion (Native Ad Style) */}
                {promoProduct && <ProductNativeAd product={promoProduct} />}

                {/* Social Share / Tags */}
                <div className="mt-16 pt-8 border-t border-gray-100 flex flex-wrap items-center justify-between gap-6">
                  <div className="flex items-center gap-4">
                    <span className="text-sm font-bold text-brand-dark uppercase">
                      Tags:
                    </span>
                    <div className="flex gap-2">
                      <span className="px-3 py-1 bg-brand-surface text-brand-muted text-xs rounded-full">
                        #Manufacturing
                      </span>
                      <span className="px-3 py-1 bg-brand-surface text-brand-muted text-xs rounded-full">
                        #Sportswear
                      </span>
                      <span className="px-3 py-1 bg-brand-surface text-brand-muted text-xs rounded-full">
                        #India
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sidebar */}
              <aside className="lg:col-span-4 space-y-12">
                {/* About FitZone */}
                <div className="p-8 bg-brand-dark text-white rounded-brand-lg shadow-float">
                  <h4 className="text-xl font-bold uppercase tracking-tight mb-4">
                    FitZone Manufacturing
                  </h4>
                  <p className="text-gray-400 text-sm leading-relaxed mb-6">
                    We are India&apos;s leading high-performance athletic wear
                    manufacturers, combining decades of experience with
                    cutting-edge technology.
                  </p>
                  <Link
                    href="/manufacturing"
                    className="text-brand-secondary font-bold text-sm uppercase tracking-wider hover:underline"
                  >
                    Tour Our Facility &rarr;
                  </Link>
                </div>

                {/* Recent Posts (Simplified) */}
                <div className="space-y-6">
                  <h4 className="text-lg font-bold text-brand-dark uppercase border-b border-brand-primary pb-2 inline-block">
                    More Insights
                  </h4>
                  <div className="space-y-6">
                    {recentPosts &&
                      recentPosts.map((p: any) => {
                        const recentDate = formatArticleDate(p.published_at);
                        return (
                          <Link
                            key={p.id}
                            href={`/article/${p.slug}`}
                            className="group flex gap-4"
                          >
                            <div className="relative w-20 h-20 flex-shrink-0 rounded-brand overflow-hidden bg-gray-100">
                              {p.image && (
                                <Image
                                  src={p.image}
                                  alt={p.title}
                                  fill
                                  className="object-cover group-hover:scale-110 transition-transform"
                                />
                              )}
                            </div>
                            <div className="space-y-1">
                              <h5 className="font-bold text-brand-dark group-hover:text-brand-primary transition-colors line-clamp-2 text-sm leading-snug">
                                {p.title}
                              </h5>
                              {recentDate && (
                                <span className="text-[10px] text-brand-muted uppercase tracking-widest">
                                  {recentDate}
                                </span>
                              )}
                            </div>
                          </Link>
                        );
                      })}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>
      </article>
    </>
  );
}
