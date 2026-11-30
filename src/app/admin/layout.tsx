'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Calendar,
  CircleDollarSign,
  Users,
  Home,
  Flag,
  Newspaper,
  Images,
  Handshake,
  UsersRound,
  Trophy,
  IdCard,
  Settings,
  KeyRound,
  LogOut,
  Menu,
  X
} from 'lucide-react';
import Image from 'next/image';
import { Toaster } from 'sonner';
import { createClient } from '@/lib/supabase/client';

// Grouped so a screen is easy to find: what visitors read, then what the club
// runs, then the details that appear on every page.
const navigation = [
  {
    heading: null,
    items: [{ name: 'Dashboard', href: '/admin', icon: LayoutDashboard }],
  },
  {
    heading: 'Website content',
    items: [
      { name: 'Homepage', href: '/admin/homepage', icon: Home },
      { name: 'Course guide', href: '/admin/course', icon: Flag },
      { name: 'News', href: '/admin/news', icon: Newspaper },
      { name: 'Gallery', href: '/admin/gallery', icon: Images },
      { name: 'Sponsors', href: '/admin/sponsors', icon: Handshake },
      { name: 'Directors', href: '/admin/directors', icon: UsersRound },
    ],
  },
  {
    heading: 'The club',
    items: [
      { name: 'Pricing & rates', href: '/admin/pricing', icon: CircleDollarSign },
      { name: 'Membership', href: '/admin/membership', icon: IdCard },
      { name: 'Events calendar', href: '/admin/events', icon: Calendar },
      { name: 'Competition days', href: '/admin/competitions', icon: Trophy },
      { name: 'Member applications', href: '/admin/members', icon: Users },
    ],
  },
  {
    heading: 'Settings',
    items: [
      { name: 'Site details', href: '/admin/site', icon: Settings },
      { name: 'Your account', href: '/admin/account', icon: KeyRound },
    ],
  },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  const handleSignOut = async () => {
    await createClient().auth.signOut();
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-gray-900/80 backdrop-blur-sm md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={`
        fixed inset-y-0 left-0 z-50 w-72 bg-white shadow-xl transition-transform duration-300 ease-in-out md:translate-x-0 md:static md:flex-shrink-0
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
      `}>
        <div className="h-full flex flex-col">
          {/* Sidebar Header */}
          <div className="h-20 flex items-center justify-between px-6 border-b border-gray-100">
            <Link href="/" className="flex items-center gap-3">
              <Image src="/images/SIGC-crest.webp" alt="SIGC" width={40} height={40} className="object-contain" />
              <span className="text-xs font-bold text-gray-500 uppercase tracking-widest mt-1">CMS</span>
            </Link>
            <button
              className="md:hidden p-2 rounded-lg text-gray-400 hover:bg-gray-100"
              onClick={() => setSidebarOpen(false)}
            >
              <X size={20} />
            </button>
          </div>

          {/* Navigation */}
          <div className="flex-1 overflow-y-auto py-6 px-4 space-y-6">
            {navigation.map((section, i) => (
              <div key={section.heading ?? i} className="space-y-1">
                {section.heading && (
                  <p className="px-4 pb-1 text-xs font-semibold uppercase tracking-widest text-gray-400">
                    {section.heading}
                  </p>
                )}
                {section.items.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={`
                        flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200
                        ${isActive
                          ? 'bg-fairway-50 text-fairway-700 shadow-sm ring-1 ring-fairway-100'
                          : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'}
                      `}
                    >
                      <item.icon size={20} className={isActive ? 'text-fairway-600' : 'text-gray-400'} />
                      {item.name}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>

          {/* User & Logout */}
          <div className="p-4 border-t border-gray-100">
            <div className="flex items-center gap-3 px-4 py-3 mb-2">
              <div className="h-10 w-10 rounded-full bg-fairway-100 flex items-center justify-center text-fairway-700 font-bold">
                {(email?.[0] ?? 'A').toUpperCase()}
              </div>
              <div className="flex-1 overflow-hidden">
                <p className="text-sm font-medium text-gray-900 truncate">Admin User</p>
                <p className="text-xs text-gray-500 truncate">{email ?? 'Signed in'}</p>
              </div>
            </div>
            <button
              onClick={handleSignOut}
              className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 transition-colors w-full cursor-pointer"
            >
              <LogOut size={20} className="text-red-500" />
              Sign out
            </button>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header (Mobile) */}
        <div className="md:hidden h-20 flex items-center px-6 bg-white border-b border-gray-100">
          <button
            className="p-2 -ml-2 rounded-lg text-gray-500 hover:bg-gray-100"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={24} />
          </button>
          <span className="ml-4 font-bold text-gray-900">SIGC CMS</span>
        </div>

        {/* Content Area */}
        <main className="flex-1 overflow-y-auto p-6 md:p-10">
          {children}
        </main>
      </div>
      <Toaster position="top-right" richColors />
    </div>
  );
}
