import Image from 'next/image';
import type { DirectorRow } from '@/lib/types';

// Every board member is a director, so a blank role still reads truthfully.
const roleOf = (d: DirectorRow) => d.role || 'Director';

// "Jan van der Berg" gives "JB". Normalising first keeps an accented letter
// whole whichever way it was typed, and Array.from keeps it as one character.
function initials(name: string) {
  const words = name.normalize('NFC').split(' ').filter(Boolean);
  const first = Array.from(words[0] ?? '')[0] ?? '';
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? '') : '';
  return (first + last).toUpperCase();
}

// The board on the About page, below its heading. Server component; nothing
// here is interactive. Rows arrive tidied by getDirectors: names are never
// blank and photo addresses are always ones next/image can load.
export default function BoardMembers({ directors }: { directors: DirectorRow[] }) {
  // Until anyone has a photo the board is a list of roles and names, so the
  // page never shows a wall of empty frames.
  if (!directors.some((d) => d.photo_url)) {
    return (
      <dl className="mt-10 border-t border-navy-950/15 [overflow-wrap:anywhere]">
        {directors.map((d) => (
          <div
            key={d.id}
            className="grid grid-cols-1 gap-1 border-b border-navy-950/10 py-4 sm:grid-cols-[10rem_1fr] sm:gap-4"
          >
            <dt className="text-navy-900/70">{roleOf(d)}</dt>
            <dd className="font-medium text-navy-950">{d.name}</dd>
          </div>
        ))}
      </dl>
    );
  }

  return (
    <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-8 border-t border-navy-950/15 pt-8 [overflow-wrap:anywhere] sm:grid-cols-3 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-4">
      {directors.map((d) => (
        <li key={d.id}>
          <div className="relative aspect-[4/5] overflow-hidden border border-navy-950/10 bg-sand-100">
            {d.photo_url ? (
              // The name is printed directly underneath, so the photo adds
              // nothing for a screen reader to announce.
              <Image
                src={d.photo_url}
                alt=""
                fill
                sizes="(min-width: 1024px) 162px, (min-width: 640px) 224px, 50vw"
                className="object-cover object-[50%_30%]"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-full items-center justify-center font-display text-3xl font-semibold text-navy-900/70"
              >
                {initials(d.name)}
              </span>
            )}
          </div>
          <p className="mt-3 font-medium leading-snug text-navy-950">{d.name}</p>
          <p className="mt-0.5 text-sm text-navy-900/70">{roleOf(d)}</p>
        </li>
      ))}
    </ul>
  );
}
