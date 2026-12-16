/** Group colors, each at least 3:1 against white and paired with its own dash pattern. */
export const GROUP_COLORS = [
  '#c2304d',
  '#0b6fa4',
  '#7a3fb5',
  '#a65300',
  '#2c7a3f',
  '#3d4fb8',
  '#96306f',
  '#5f6b00',
];
export const GROUP_DASHES = ['', '9 4', '3 3', '12 3 3 3', '6 2', '2 4', '14 4', '5 5 1 5'];
export const groupColor = (i: number) => GROUP_COLORS[i % GROUP_COLORS.length];
export const groupDash = (i: number) => GROUP_DASHES[i % GROUP_DASHES.length];
