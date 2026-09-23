'use client';

import { useCallback } from 'react';
import SettingsForm from '@/components/admin/SettingsForm';
import {
  AddButton,
  AdminHeader,
  Card,
  DeleteButton,
  EmptyState,
  Field,
  ImageField,
  Loading,
  SaveButton,
  input,
  textarea,
} from '@/components/admin/ui';
import { PRESETS } from '@/lib/admin/imagePresets';
import { useCollection } from '@/lib/admin/useCollection';
import { NEWS_CATEGORIES, NEWS_CATEGORY_LABELS, type NewsCategory, type NewsRow } from '@/lib/types';

// The club's local date, so a post written in the evening is not dated
// tomorrow because the server is on UTC.
function todayInSydney(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Sydney',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

// A web address for the post, derived from its title. Kept unique with a short
// random suffix so two posts called "Monthly medal" cannot collide.
function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'post'}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function NewsAdminPage() {
  const blank = useCallback(
    () => ({
      title: '',
      slug: '',
      category: 'members' as NewsCategory,
      body: '',
      image_url: null,
      published: true,
      published_at: todayInSydney(),
    }),
    []
  );
  const posts = useCollection<NewsRow>({
    table: 'news',
    order: 'published_at',
    blank,
    label: 'post',
  });

  const save = () => {
    // Fill in any missing web addresses before the upsert, since the column has
    // to be unique and cannot be blank.
    const withSlugs = posts.rows.map((post) =>
      post.slug.trim() ? post : { ...post, slug: slugify(post.title) }
    );
    posts.setRows(withSlugs);
    posts.save(withSlugs);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <AdminHeader
        title="News and announcements"
        description="Competition results and notices. Posts appear on the news page under their section, newest first."
      />

      <Card
        title="Posts"
        description="Untick 'Show on the website' to keep a draft out of sight."
        action={<AddButton onClick={posts.add} label="Add post" />}
      >
        {posts.loading ? (
          <Loading what="posts" />
        ) : posts.rows.length === 0 ? (
          <EmptyState>
            Nothing posted yet. The news page shows a short note and a link to Facebook until you add one.
          </EmptyState>
        ) : (
          <div className="space-y-8">
            {posts.rows.map((post) => (
              <div key={post.id} className="border-b border-gray-100 pb-8 last:border-0 last:pb-0">
                <div className="mb-4 flex items-center justify-between gap-4">
                  <h3 className="truncate text-base font-bold text-gray-900">{post.title || 'Untitled post'}</h3>
                  <DeleteButton onClick={() => posts.remove(post, post.title)} label="Delete post" />
                </div>

                <div className="space-y-4">
                  <Field label="Title">
                    <input
                      type="text"
                      value={post.title}
                      onChange={(e) => posts.update(post.id, { title: e.target.value })}
                      className={input}
                    />
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Section">
                      <select
                        value={post.category}
                        onChange={(e) => posts.update(post.id, { category: e.target.value as NewsCategory })}
                        className={input}
                      >
                        {NEWS_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {NEWS_CATEGORY_LABELS[c]}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Date">
                      <input
                        type="date"
                        value={post.published_at}
                        onChange={(e) => posts.update(post.id, { published_at: e.target.value })}
                        className={input}
                      />
                    </Field>
                    <Field label="Visibility">
                      <label className="flex h-[38px] cursor-pointer items-center gap-2 text-sm text-gray-700">
                        <input
                          type="checkbox"
                          checked={post.published}
                          onChange={(e) => posts.update(post.id, { published: e.target.checked })}
                          className="h-4 w-4 accent-fairway-700"
                        />
                        Show on the website
                      </label>
                    </Field>
                  </div>

                  <Field label="Post" hint="Leave a blank line between paragraphs.">
                    <textarea
                      value={post.body}
                      onChange={(e) => posts.update(post.id, { body: e.target.value })}
                      className={`${textarea} min-h-40`}
                    />
                  </Field>

                  <ImageField
                    label="Photo"
                    hint="Optional."
                    value={post.image_url ?? ''}
                    onChange={(url) => posts.update(post.id, { image_url: url || null })}
                    folder="news"
                    preset={PRESETS.wideSm}
                  />
                </div>
              </div>
            ))}
            <div className="flex justify-end">
              <SaveButton saving={posts.saving} onClick={save} />
            </div>
          </div>
        )}
      </Card>

      <SettingsForm groups={['news']} />
    </div>
  );
}
