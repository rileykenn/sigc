'use client';

import SettingsForm from '@/components/admin/SettingsForm';
import { AdminHeader } from '@/components/admin/ui';

export default function SiteDetailsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <AdminHeader
        title="Site details"
        description="Phone, email, address, opening hours and the booking pop-up. These appear across the whole website."
      />
      <SettingsForm groups={['contact', 'hours', 'booking']} />
    </div>
  );
}
