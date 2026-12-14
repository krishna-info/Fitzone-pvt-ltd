-- Migration: 0002_add_posts_columns.sql
-- Description: Add missing author_slug, promo, and updated_at columns to posts for existing Cloudflare D1 databases.

ALTER TABLE posts ADD COLUMN author_slug TEXT;
ALTER TABLE posts ADD COLUMN promo_product_slug TEXT;
ALTER TABLE posts ADD COLUMN promo_category_slug TEXT;
ALTER TABLE posts ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP;
