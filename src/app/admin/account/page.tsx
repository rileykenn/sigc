'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AdminHeader, Card, Field, SaveButton, input } from '@/components/admin/ui';
import { createClient } from '@/lib/supabase/client';

const MIN_LENGTH = 8;

export default function AccountPage() {
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (next.length < MIN_LENGTH) {
      toast.error(`Use at least ${MIN_LENGTH} characters for the new password`);
      return;
    }
    if (next !== confirm) {
      toast.error('The new passwords do not match');
      return;
    }

    setSaving(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.email) {
      toast.error('Your session has expired', { description: 'Sign in again and retry.' });
      setSaving(false);
      return;
    }

    // Prove it is really them before changing the password, so a browser left
    // open on the CMS cannot be used to lock the club out of its own account.
    // A failed sign-in leaves the existing session untouched.
    const { error: reauthError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: current,
    });
    if (reauthError) {
      toast.error('That current password is not right');
      setSaving(false);
      return;
    }

    const { error: updateError } = await supabase.auth.updateUser({ password: next });
    setSaving(false);
    if (updateError) {
      toast.error('Could not change your password', {
        description:
          updateError.code === 'same_password'
            ? 'Choose a password you have not used before.'
            : updateError.message,
      });
      return;
    }

    setCurrent('');
    setNext('');
    setConfirm('');
    toast.success('Password changed', { description: 'Use the new one next time you sign in.' });
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-2xl space-y-8 pb-12">
      <AdminHeader title="Your account" description="Change the password you use to sign in to the CMS." />

      <Card title="Change password" description="You will stay signed in on this device.">
        <div className="space-y-5">
          <Field label="Current password">
            <input
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className={input}
            />
          </Field>
          <Field label="New password" hint={`At least ${MIN_LENGTH} characters.`}>
            <input
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              className={input}
            />
          </Field>
          <Field label="Confirm new password">
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={input}
            />
          </Field>
          <div className="flex justify-end pt-1">
            <SaveButton saving={saving} onClick={handleSave} />
          </div>
        </div>
      </Card>

      <Card title="Forgotten password" description="If you are ever locked out.">
        <p className="text-sm leading-relaxed text-gray-600">
          Sign out, then use the &ldquo;Forgot your password?&rdquo; link on the sign-in page. A reset
          link is emailed to your address, and opening it lets you set a new password.
        </p>
      </Card>
    </div>
  );
}
