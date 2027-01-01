const svg = (body: string, box = '0 0 24 24') =>
  '<svg aria-hidden="true" focusable="false" viewBox="' +
  box +
  '" fill="none" stroke="currentColor" stroke-width="1.68" stroke-linecap="square" stroke-linejoin="miter">' +
  body +
  '</svg>';
const line = (d: string) => svg('<path d="' + d + '"/>');
const filled = (d: string, color = 'currentColor') => svg('<path fill="' + color + '" stroke="none" d="' + d + '"/>');
const ink = '#503f2e';
const paint = (body: string) => svg('<g stroke="' + ink + '" stroke-width="1.5">' + body + '</g>', '0 0 36 36');

export const crest = '<img src="/crest.svg" width="76" height="76" alt="" draggable="false">';
export const icon = {
  close: line('M6 6l12 12M6 18L18 6'),
  back: line('M14.5 5L7.5 12L14.5 19'),
  next: line('M9 5L16 12L9 19'),
  pause: svg(
    '<rect fill="currentColor" stroke="none" x="5" y="4" width="4" height="16" rx="0"/><rect fill="currentColor" stroke="none" x="14" y="4" width="4" height="16" rx="0"/>'
  ),
  play: filled('M6 3.2L21 12 6 20.8Z'),
  fast: filled('M2 5v14l10-7Zm10 0v14l10-7Z'),
  plus: line('M5 12H19M12 5V19'),
  minus: line('M5 12H19'),
  sun: svg(
    '<g stroke="#d9b571"><circle cx="12" cy="12" r="4.6" fill="#eed197" stroke-width="1.7"/><path d="M12 1v2M12 21v2M1 12h2M21 12h2M4.3 4.3l1.4 1.4M18.3 18.3l1.4 1.4M19.7 4.3l-1.4 1.4M5.7 18.3l-1.4 1.4"/></g>'
  ),
  moon: svg(
    '<path fill="#e6c88c" stroke="none" d="M13.4 1.5a10.5 10.5 0 1 0 9.3 13.6c-8 3.6-15-6.1-9.3-13.6Z"/><path stroke="none" fill="#fff5cd" d="M18.6 2L20 5.8 23.2 7 20 8.3 18.6 12l-1.3-3.7L14 7l3.3-1.2Z"/>'
  ),
  guide: svg(
    '<path d="M1.8 4Q8 3 12 6Q16 3 22.2 4V19Q16 18 12 21Q8 18 1.8 19ZM12 6V21 M5 8l3 .5M5 11l3 .5m7-3L19 8m-4 3.5 4-.5"/>'
  ),
  eye: svg('<path d="M1.5 12Q12 -3.5 22.5 12Q12 27.5 1.5 12Z"/><circle cx="12" cy="12" r="3"/>'),
  follow: svg(
    '<circle cx="12" cy="12" r="7.5"/><path d="M12 1V5M12 19V23M1 12H5M19 12H23"/><circle fill="currentColor" cx="12" cy="12" r="1.5"/>'
  ),
  hand: svg(
    '<path d="M7.9 12V3a1.7 1.7 0 0 1 3.4 0v7M11.3 8q2-3 3.5 0v2M14.8 9q2-3 3.5.1V11M18.3 10q3.5-1.5 3.5 2.5V15A7 7 0 0 1 15 22h-2q-4 0-6-3l-4.5-6Q2 9.8 5 10L8 13" stroke-width="1.9"/>'
  ),
  actions: svg('<path d="M3 7L12 2L21 7L12 12ZM3 12L12 17L21 12M3 17L12 22L21 17"/>'),
  coin: paint(
    '<circle fill="#99643f" cx="18" cy="19" r="14"/><circle fill="#dbb570" cx="18" cy="17" r="14"/><circle fill="#c39456" stroke="#805834" cx="18" cy="17" r="10"/><path fill="#f5e0a5" stroke="none" d="M18 9L24 17L18 25L12 17Z"/>'
  ),
  heart: paint(
    '<path d="M18 31C9 24 3 19 3 12c0-8 10-11 15-4 6-7 15-4 15 4 0 7-7 14-15 19Z" fill="#e35242"/><path d="M8 14Q8 9 12 9" stroke="#ffdeb3" stroke-width="3"/>'
  ),
  bolt: filled('M14 1L3 14H10L8 23L21 9H14L16 1Z', '#bc762a'),
  bag: paint(
    '<path fill="#c47734" d="M7 10C8 2 28 2 29 10L32 26Q30 32 18 32Q6 32 4 26ZM12 7V6Q12 1 18 1T24 6V7"/><path fill="#edaf4e" d="M6 11L5 18Q18 26 31 18L30 11Z"/><rect x="15" y="16" width="6" height="8" rx="1" fill="#ffeb9d"/>'
  ),
  compass: svg(
    `<g stroke="#c5aa74" stroke-width="1">
  <circle cx="20" cy="20" r="17.5"/><path d="M20 1v4m0 30v4M1 20h4m30 0h4M8 8l3 3m18 18 3 3M8 32l3-3m18-18 3-3"/>
  <path fill="#c5aa74" d="m20 16 14 4-14 4-14-4Z"/><path fill="#8e4a37" d="m20 3 5 17-5 17-5-17Z"/>
  <path fill="#f7edcd" d="m20 3 5 17-5-1-5 1Z"/><path fill="#deb676" d="m20 37-5-17 5 1V3l5 17Z"/>
  <circle cx="20" cy="20" r="2" fill="#2b2a23"/>
  </g>`,
    '0 0 40 40'
  ),
  market: svg(
    `<g stroke="#b99159" stroke-width="1.6">
    <path fill="#40392c" d="M6 14v16h24V14Zm-2 8h28v3H4z"/>
    <path fill="#894130" d="M7 5h22l5 8v4l-3 1-3-2-3 2-3-2-4 2-4-2-3 2-3-2-3 2-3-1v-4Z"/>
    <path fill="#dfc59a" d="M8 16v-3l4-8h3l-1 8v3l-3 2Zm14 0v-3l-1-8h3l4 8v3l-3 2Z"/>
    <path d="M2 13h32M11 25v5m14-5v5M7 8h22"/>
  </g>`,
    '0 0 36 36'
  ),
  grain: paint(`<g fill="#d0a04e" stroke-width="1.42">
    <path stroke="#6b4e30" d="m8 34 15-28M10 31 6 12m5 17 12-15" stroke-width="2"/>
    <path d="M10 24 6 17l1-6 5 6Zm2-3 6-5 7 1-7 4Zm2-5-3-8 2-5 4 7Zm4-3 6-4 7 1-7 4Zm1-4 1-6 5-2-1 5ZM9 27l6-3 7 1-8 4Z"/>
  </g>`),
  flour: paint(`<path fill="#dbc8a3" d="m11 4 4 1 2-2 3 2 5-1-3 7 5 7 3 12-6 2H9l-3-3 1-9 6-9Z"/>
   <path fill="#a78453" d="M11 10h13v2H11zm9 2 6 4m-5-3 1 6"/><path d="M14 14 9 25l-1 3m15-8 3 9M9 29l9 1"/>
   <path fill="#a37c46" d="m18 17-4 5 4 5 4-5Z"/>`),
  bread: paint(`<path fill="#a96b39" d="M2 22q2-9 16-14l9-1q8 2 6 10-4 9-22 12-10 0-9-7Z"/>
  <path fill="#d99b57" d="M3 21Q6 9 23 6q7-1 9 4-4 11-23 15Z"/>
  <path fill="#f0d6a2" d="M7 16l3-3 7 8-6-1Zm7-5 3-2 6 8-5-1Zm7-3h4l3 5-4-1Z"/>`),
  apple: paint(`<path fill="#a8432c" d="M17 11q-5-4-10 1-6 8 3 18l4 2 4-1 5 1q8-4 8-16-2-9-14-5Z"/>
    <path fill="#687542" d="M17 9Q9 10 6 3l7 1Zm2 0q3-7 11-6-3 6-11 6Z"/>
    <path d="m18 13 2-11M21 21l-1 6"/><path stroke="#dc9261" d="m9 16-1 3v3"/>`),
  fish: paint(`<path fill="#71817a" d="M2 17q5-7 14-5l3-3 2 5 6 3 6-5-1 6 1 6-6-4-9 3-3 3-1-2Q4 23 2 17Z"/>
    <path fill="#ddc7a1" d="M2 17q11 4 25 1l-8 4-6 1-7-2Z"/><path d="m11 13 2 4-2 5m3-3 4 2"/>
    <circle fill="#231f1a" cx="7" cy="16" r="1"/>`),
  sleep: svg('<path d="M3 11H11L3 21H11M13 3H21L13 13H21"/>'),
  water: paint(`<path fill="#64858b" d="M18 2q-9 12-10 20a10 10 0 1 0 20 0Q27 14 18 2Z"/>
    <path stroke="#ccddd2" d="M15 14q-5 8-2 11m2 2 1 1" stroke-width="2.2"/>`),
};
