import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { getSettings } from '@/lib/content';

// Contact details, opening hours and the booking pop-up come from the CMS and
// appear in the header and footer of every page, so the whole site refreshes on
// the same five-minute cycle as the pages that read content directly.
export const revalidate = 300;

// The public site's shared chrome. Mounted once here so the header persists
// across client-side navigation instead of remounting on every page.
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  // Navbar is a client component, so its copy has to be handed down as props.
  // Footer is a server component and reads the same cached settings itself.
  const settings = await getSettings();
  return (
    <>
      <Navbar settings={settings} />
      <main>{children}</main>
      <Footer />
    </>
  );
}
