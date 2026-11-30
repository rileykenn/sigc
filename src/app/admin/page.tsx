import { Calendar, Users, CircleDollarSign, Newspaper, ArrowRight, Database } from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

export default async function AdminDashboard() {
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);

  const [upcomingEvents, greenFees, cartHire, newApplications, posts] = await Promise.all([
    supabase.from('events').select('*', { count: 'exact', head: true }).gte('date', today),
    supabase.from('green_fees').select('*', { count: 'exact', head: true }),
    supabase.from('cart_hire').select('*', { count: 'exact', head: true }),
    supabase.from('membership_applications').select('*', { count: 'exact', head: true }).eq('status', 'new'),
    supabase.from('news').select('*', { count: 'exact', head: true }).eq('published', true),
  ]);

  const stats = [
    { name: 'Upcoming events', value: String(upcomingEvents.count ?? 0), icon: Calendar, color: 'bg-blue-50 text-blue-700 ring-blue-100' },
    { name: 'Pricing rows', value: String((greenFees.count ?? 0) + (cartHire.count ?? 0)), icon: CircleDollarSign, color: 'bg-green-50 text-green-700 ring-green-100' },
    { name: 'News posts live', value: String(posts.count ?? 0), icon: Newspaper, color: 'bg-amber-50 text-amber-700 ring-amber-100' },
    { name: 'New applications', value: String(newApplications.count ?? 0), icon: Users, color: 'bg-purple-50 text-purple-700 ring-purple-100' },
  ];

  const quickLinks = [
    { name: 'Post news', href: '/admin/news', description: 'Competition results and club notices' },
    { name: 'Update green fees', href: '/admin/pricing', description: 'Green fee and cart hire rates' },
    { name: 'Add an event', href: '/admin/events', description: 'Put a date on the calendar' },
    { name: 'Change homepage photos', href: '/admin/homepage', description: 'The rotating photos and welcome text' },
    { name: 'Review applications', href: '/admin/members', description: 'New membership sign-ups' },
    { name: 'Phone, email and hours', href: '/admin/site', description: 'Contact details across the whole site' },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Dashboard</h1>
        <p className="mt-2 text-gray-500">Everything on the Sussex Inlet Golf Club website is managed from here.</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.name} className="bg-white rounded-2xl p-6 shadow-sm ring-1 ring-gray-100 flex items-center gap-4">
            <div className={`p-4 rounded-xl ring-1 ${stat.color}`}>
              <stat.icon size={24} />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">{stat.name}</p>
              <p className="text-3xl font-bold text-gray-900 mt-1">{stat.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Quick Actions */}
        <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
          <div className="px-6 py-5 border-b border-gray-100">
            <h3 className="text-lg font-semibold text-gray-900">Quick actions</h3>
          </div>
          <div className="divide-y divide-gray-50">
            {quickLinks.map((link) => (
              <Link
                key={link.name}
                href={link.href}
                className="flex items-center justify-between px-6 py-4 hover:bg-gray-50 transition-colors group"
              >
                <div>
                  <p className="text-sm font-medium text-gray-900 group-hover:text-fairway-700 transition-colors">{link.name}</p>
                  <p className="text-sm text-gray-500 mt-0.5">{link.description}</p>
                </div>
                <ArrowRight size={18} className="text-gray-400 group-hover:text-fairway-600 group-hover:translate-x-1 transition-all" />
              </Link>
            ))}
          </div>
        </div>

        {/* Info Panel */}
        <div className="bg-gradient-to-br from-fairway-800 to-fairway-950 rounded-2xl p-8 text-white shadow-xl">
          <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
            <Database size={20} />
            Connected to the live website
          </h3>
          <p className="text-fairway-100 text-sm leading-relaxed mb-4">
            Everything here feeds the public website: homepage photos and text, the course guide,
            news, the gallery, sponsors, the board of directors, rates, the events calendar and membership. Applications
            people submit online arrive under Member applications.
          </p>
          <p className="text-fairway-100 text-sm leading-relaxed mb-6">
            Saved changes appear on the website within five minutes.
          </p>
          <div className="inline-block rounded-lg bg-white/10 backdrop-blur px-4 py-2 text-sm font-medium text-white border border-white/20">
            Connected
          </div>
        </div>
      </div>
    </div>
  );
}
