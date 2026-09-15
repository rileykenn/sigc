import type { Metadata } from 'next';
import PageHeader from '@/components/PageHeader';
import MembershipForm from '@/components/MembershipForm';
import { getMembershipTypes } from '@/lib/content';
import { getSettings } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Membership | Sussex Inlet Golf Club',
  description:
    "Join Sussex Inlet Golf Club as a full, veteran, women's, junior or social member. Apply online in a few minutes.",
};

export const revalidate = 300;

export default async function MembershipPage() {
  const [membershipTypes, settings] = await Promise.all([getMembershipTypes(), getSettings()]);
  return (
    <>
      <PageHeader title="Membership" intro={settings.membership_intro} />
      <MembershipForm membershipTypes={membershipTypes} settings={settings} />
      {settings.membership_note.trim() !== '' && (
        <section className="bg-sand-50 py-12">
          <p className="mx-auto max-w-3xl px-6 leading-relaxed text-navy-900/75">{settings.membership_note}</p>
        </section>
      )}
    </>
  );
}
