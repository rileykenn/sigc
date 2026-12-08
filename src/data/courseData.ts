export type HoleData = {
  number: number;
  par: number;
  strokeIndex: number;
  // Distance from each set of tees, in metres; 0 means not measured yet.
  metresWhite: number;
  metresBlue: number;
  metresRed: number;
  description: string;
  tip: string;
};

export const courseInfo = {
  name: 'Sussex Inlet Golf Club',
  rating: 67,
  slopeRating: 113,
  totalPar: 64,
  holes: 9,
  totalMetresBlue: 3849,
  totalMetresRed: 2340,
  // not rendered publicly; the club says 1953. Confirm with Tracy what 1966 refers to.
  yearEstablished: 1966,
  designer: 'Club Members',
  grassType: 'Couch/Kikuyu fairways, Bent grass greens',
  preferredLies: 'Check the Local Rules board at the clubhouse',
};

// A copy of the hole guide as the club last saved it in the CMS (/admin/course),
// taken on 9 December 2026. The website reads the holes table; this copy only
// shows when Supabase is empty or unreachable, so refresh it after big edits.
// The white tees had not been measured yet.
export const holes: HoleData[] = [
  {
    number: 1,
    par: 4,
    strokeIndex: 2,
    metresWhite: 0,
    metresBlue: 287,
    metresRed: 287,
    description: 'A challenging opening hole that demands accuracy and thoughtful club selection, with a waterway crossing the fairway. The green slopes from back to front, making a well-placed approach essential. Beware of the hazard just beyond the green, which punishes any overhit shot.',
    tip: 'Attempting to drive over the water is a high-risk strategy. A smarter approach is to position your tee shot 10–20 metres short of the waterway, leaving a comfortable and confident shot across. When approaching the green, it is better to finish slightly short than risk overshooting into the hazard lurking just beyond the back of the green.',
  },
  {
    number: 2,
    par: 4,
    strokeIndex: 5,
    metresWhite: 0,
    metresBlue: 341,
    metresRed: 341,
    description: 'The fairway runs uphill for a bit before 208 m down to the green. The putting surface slopes from left to right,',
    tip: 'Once over the crest of the hill, favour the left-hand side of the fairway for a safer approach and a better angle into the green.',
  },
  {
    number: 3,
    par: 4,
    strokeIndex: 6,
    metresWhite: 0,
    metresBlue: 288,
    metresRed: 288,
    description: 'A slight dogleg through native bushland. Wallabies are often spotted grazing along the left side.',
    tip: 'A slight draw off the tee will help cut the corner and leave a shorter approach to the green. Regardless of the pin position, the safest option is to aim between the bunkers guarding either side of the green.',
  },
  {
    number: 4,
    par: 4,
    strokeIndex: 10,
    metresWhite: 0,
    metresBlue: 225,
    metresRed: 225,
    description: 'A shorter hole that rewards a well-placed tee shot. The fairway narrows between two Fairway bunkers and a green that has a challenging bunker at its rear.',
    tip: 'Leave the driver in the bag and opt for a 3-wood or hybrid. A well-placed tee shot between the bunkers, without going too long, will leave a comfortable 40–50 metre approach to the green. Be mindful of the bunkers guarding the back of the green when selecting your approach shot.',
  },
  {
    number: 5,
    par: 3,
    strokeIndex: 18,
    metresWhite: 0,
    metresBlue: 100,
    metresRed: 100,
    description: 'A short but challenging hole. A bunker either sideof the green protecting it.',
    tip: 'Regardless of the pin position, aim between the bunkers. Finishing just short of the green still leaves a manageable up-and-down opportunity. Avoid the bunkers guarding either side, as they have been known to derail an otherwise great round.',
  },
  {
    number: 6,
    par: 3,
    strokeIndex: 7,
    metresWhite: 0,
    metresBlue: 150,
    metresRed: 150,
    description: 'Nice wide green with garden and water hazard behind.',
    tip: '',
  },
  {
    number: 7,
    par: 4,
    strokeIndex: 11,
    metresWhite: 0,
    metresBlue: 230,
    metresRed: 230,
    description: 'A slight dog leg to the right with bunkers protecting right side and hazard on left/right and back of green',
    tip: 'Take advantage of the generous fairway to the left before it sweeps around to the right. A well-positioned tee shot will leave a comfortable 40–60 metre approach to the green. Once again, avoid overshooting the green, as it can quickly unravel an otherwise solid round.',
  },
  {
    number: 8,
    par: 3,
    strokeIndex: 15,
    metresWhite: 0,
    metresBlue: 165,
    metresRed: 165,
    description: 'A challenging hole with out of bounds left and right to a long green which has bunkers left and right of the middle.',
    tip: 'Check the pin position. Front pin plays a full club shorter than back pin.',
  },
  {
    number: 9,
    par: 3,
    strokeIndex: 16,
    metresWhite: 0,
    metresBlue: 133,
    metresRed: 133,
    description: 'A fitting finish that brings you back toward the clubhouse. \nIt takes a good tee shot to hit the green. With a deep bunkers to the right, step back to roll the ball into the rough on the right.',
    tip: 'Aim for the flag. The green accepts shots well and putting is true. And if you are going to miss, miss short as the bunker on the right is deep, and the rough at the left hard to get our of.',
  },
];

export const courseRules = [
  'Play off the white tees.',
  'Playing groups are limited to a maximum of four players.',
  'Each player must have a set of golf clubs. Hire clubs are available.',
  'Golf carts carry a maximum of two people and two sets of clubs.',
  'Drivers of golf carts must be at least 18 years of age.',
  'No children are permitted to drive golf carts.',
  'Golf carts must stick to cart paths where available and must not be driven within 5 metres of greens, dams or bunkers.',
  'Where cart paths are not available, all carts must be driven on the high side of the fairways in wet weather.',
  'All bunkers must be raked before you leave the area.',
  'Rakes should be placed back inside the bunker.',
  'The 6th tee is located across the bridge and to the right of the fairway, near the bunker and houses.',
  'If your ball goes into a resident\'s yard, please do not enter the property. This is considered trespassing.',
  'Please report any damage you may cause to a resident\'s property to the clubhouse staff.',
  'Any alcohol consumed on the course must be purchased from our golf shop.',
];
