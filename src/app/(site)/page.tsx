import Hero from '@/components/Hero';
import Welcome from '@/components/Welcome';
import GreenFeesTable from '@/components/GreenFeesTable';
import UpcomingEvents from '@/components/UpcomingEvents';
import FindUs from '@/components/FindUs';
import { getRates } from '@/lib/rates';
import { getEvents } from '@/lib/events';
import { getHomeSlides } from '@/lib/content';
import { getSettings } from '@/lib/content';

// Everything on this page is managed in /admin (Supabase); refresh the static page every 5 minutes.
export const revalidate = 300;

// Home: hero plus four short sections. The (site) layout supplies the header and footer.
export default async function Home() {
  const [{ greenFees }, events, slides, settings] = await Promise.all([
    getRates(),
    getEvents(),
    getHomeSlides(),
    getSettings(),
  ]);

  return (
    <>
      <Hero slides={slides} settings={settings} />
      <Welcome />
      <GreenFeesTable greenFees={greenFees} />
      <UpcomingEvents events={events} />
      <FindUs />
    </>
  );
}
