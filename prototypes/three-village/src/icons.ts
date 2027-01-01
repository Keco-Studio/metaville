const svg = (body: string, box = '0 0 24 24') =>
  '<svg aria-hidden="true" focusable="false" viewBox="' +
  box +
  '" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
  body +
  '</svg>';
const line = (d: string) => svg('<path d="' + d + '"/>');
const filled = (d: string, color = 'currentColor') => svg('<path fill="' + color + '" stroke="none" d="' + d + '"/>');
const ink = '#643922';
const paint = (body: string) => svg('<g stroke="' + ink + '" stroke-width="1.5">' + body + '</g>', '0 0 36 36');

export const crest = svg(
  `
<g stroke="none">
<defs>
  <linearGradient id="crestsky" x2="0" y2="1"><stop stop-color="#74cec8"/><stop offset="1" stop-color="#bee9c8"/></linearGradient>
  <clipPath id="unit"><circle cx="40" cy="40" r="40"/></clipPath>
</defs>
<g clip-path="url(#unit)">
<rect width="80" height="80" fill="url(#crestsky)"/>
<circle cx="57" cy="20" r="11.5" fill="#ffda64"/>
<path fill="#fff5d7" d="M-5 25Q-3 18 7 19C10 7 22 9 24 17C32 14 36 20 39 25ZM47 31Q48 25 56 26C58 21 65 21 68 24Q76 22 81 31"/>
<path fill="#71ac7f" d="M-2 51L12 32L24 46L35 38L46 47L61 33L77 48L86 35V82H-3Z"/>
<path fill="#3d8570" d="M-2 55L16 37L26 49L51 46L70 37L86 49V82H-3Z"/>
<path fill="#b4d14a" d="M-2 64Q50 39 86 51V84H-2"/>
<path fill="#537c31" d="M0 50Q51 50 82 75V85H-2"/>
<path fill="#7eb540" d="M0 51Q34 51 71 74L36 87H-2"/>
<path fill="#ffdd83" d="M26 56Q12 61 31 68T33 82H54Q51 73 33 66Q17 60 32 56"/>
<path fill="#804021" d="M12 44L34 26L53 43V55L12 58Z"/>
<path fill="#ffd596" d="M17 43L29 30L42 43V56H17Z"/>
<path fill="#d49556" d="M42 44H58V55H42Z"/>
<path fill="#904129" d="M48 25H54V39H48Z"/>
<path fill="#d84d23" d="M28 29H50L62 45H40Z"/>
<path fill="#ff8750" d="M27 27H51L54 31H31Z"/>
<path fill="none" stroke="#7d3621" stroke-width="4" d="M12 45L29 28L44 45H61"/>
<path fill="none" stroke="#ffdf89" stroke-width="1.7" d="M12 44L29 27L44 44"/>
<path fill="#774125" d="M24 56V49A5 5 0 0 1 34 49V56M49 48H54V53H49"/>
<circle cx="29" cy="38" r="2.8" fill="#995836"/>
<path fill="#184f42" d="M6 57L12 41L19 57ZM53 55L64 28L75 55ZM71 53L77 35L86 53Z"/>
<path fill="#2d7554" d="M56 45L64 28V45ZM74 46L77 35V46Z"/>
<path fill="#ffdf79" d="M56 60l4 -2 -1 4ZM63 62l4 -2 -1 4ZM47 64l4 -2 -1 4ZM13 64l4 -2 -1 4Z"/>
</g></g>`,
  '0 0 80 80'
);
export const icon = {
  close: line('M6 6l12 12M6 18L18 6'),
  back: line('M14.5 5L7.5 12L14.5 19'),
  next: line('M9 5L16 12L9 19'),
  pause: svg(
    '<rect fill="currentColor" stroke="none" x="5" y="4" width="5" height="16" rx="1.4"/><rect fill="currentColor" stroke="none" x="14" y="4" width="5" height="16" rx="1.4"/>'
  ),
  play: filled('M5.8 4.4Q5.8 2.1 8.2 3.5L20.6 10.5Q23 12 20.6 13.5L8.2 20.5Q5.8 21.9 5.8 19.6Z'),
  fast: filled(
    'M2 5Q2 4 3 4.6L11.8 11.2Q12.6 12 11.8 12.8L3 19.4Q2 20 2 19ZM12.4 5Q12.4 4 13.4 4.6L22.2 11.2Q23 12 22.2 12.8L13.4 19.4Q12.4 20 12.4 19Z'
  ),
  plus: line('M5 12H19M12 5V19'),
  minus: line('M5 12H19'),
  sun: svg(
    '<g stroke="#ffcd64"><circle cx="12" cy="12" r="4.6" fill="#ffdc67" stroke-width="1.7"/><path d="M12 1v2M12 21v2M1 12h2M21 12h2M4.3 4.3l1.4 1.4M18.3 18.3l1.4 1.4M19.7 4.3l-1.4 1.4M5.7 18.3l-1.4 1.4"/></g>'
  ),
  moon: svg(
    '<path fill="#ffda77" stroke="none" d="M13.4 1.5a10.5 10.5 0 1 0 9.3 13.6c-8 3.6-15-6.1-9.3-13.6Z"/><path stroke="none" fill="#fff5cd" d="M18.6 2L20 5.8 23.2 7 20 8.3 18.6 12l-1.3-3.7L14 7l3.3-1.2Z"/>'
  ),
  guide: svg('<path d="M3 4Q8 3 12 6Q16 3 21 4V19Q16 18 12 21Q8 18 3 19ZM12 6V21"/>'),
  eye: svg('<path d="M1.5 12Q12 -3.5 22.5 12Q12 27.5 1.5 12Z"/><circle cx="12" cy="12" r="3"/>'),
  follow: svg(
    '<circle cx="12" cy="12" r="7.5"/><path d="M12 1V5M12 19V23M1 12H5M19 12H23"/><circle fill="currentColor" cx="12" cy="12" r="1.5"/>'
  ),
  hand: svg(
    '<path d="M7.9 12V3a1.7 1.7 0 0 1 3.4 0v7M11.3 8q2-3 3.5 0v2M14.8 9q2-3 3.5.1V11M18.3 10q3.5-1.5 3.5 2.5V15A7 7 0 0 1 15 22h-2q-4 0-6-3l-4.5-6Q2 9.8 5 10L8 13" stroke-width="1.9"/>'
  ),
  actions: svg('<path d="M3 7L12 2L21 7L12 12ZM3 12L12 17L21 12M3 17L12 22L21 17"/>'),
  coin: paint(
    '<circle fill="#da8324" cx="18" cy="19" r="14"/><circle fill="#ffcc49" cx="18" cy="17" r="14"/><circle fill="#ffb332" stroke="#d87a20" cx="18" cy="17" r="10"/><path fill="#fff6af" stroke="none" d="M18 9L24 17L18 25L12 17Z"/>'
  ),
  bolt: filled('M14 1L3 14H10L8 23L21 9H14L16 1Z', '#f9bd33'),
  bag: paint(
    '<path fill="#c47734" d="M7 10C8 2 28 2 29 10L32 26Q30 32 18 32Q6 32 4 26ZM12 7V6Q12 1 18 1T24 6V7"/><path fill="#edaf4e" d="M6 11L5 18Q18 26 31 18L30 11Z"/><rect x="15" y="16" width="6" height="8" rx="1" fill="#ffeb9d"/>'
  ),
  compass: svg(
    `<g stroke="#783818" stroke-width="1.2" stroke-linejoin="round">
    <circle fill="#fcecba" cx="20" cy="20" r="18.5"/>
    <path stroke="#a06d35" fill="none" d="M20 3V6M20 34V37M3 20H6M34 20H37M9 9L11 11M31 31L29 29M31 9L29 11M9 31L11 29"/>
    <path fill="#337375" d="M20 35L14.5 20L20 14L25.5 20Z"/>
    <path fill="#ec5331" d="M20 5L14.5 20L20 22L25.5 20Z"/><path stroke="none" fill="#fff" opacity=".3" d="M20 6L15 20L20 34Z"/>
    <circle fill="#ffe981" cx="20" cy="20" r="2.65"/>
  </g>`,
    '0 0 40 40'
  ),
  market: paint(`<path fill="#9b5127" d="M6 12H9V30H6ZM27 12H30V30H27Z"/>
   <path fill="#c77b38" d="M4 23H32V32H4Z"/><path fill="#ffd478" d="M3 22H33V25H3Z"/>
   <path fill="#f35234" d="M7 5H29L34 14Q34 20 27.7 16.5Q24 20 21 16.5Q18 20 15 16.5Q12 20 8.5 16.5Q2 20 2 14Z"/>
   <path fill="#fff6dc" stroke="none" d="M12 6H16L15 15Q12.4 19 9.1 16ZM20 6H24L27 16Q24 19 21 15Z"/>
   <path stroke="#ab622a" d="M10 26V31M18 26V31M26 26V31"/>`),
  grain: paint(`<path stroke-width="3" stroke="#be7526" d="M7 32L24 11"/>
  <g fill="#ffc742"><path d="M19 16Q13 11 20 4Q26 11 19 16ZM13 23Q7 19 13 11Q18 17 13 23ZM7 29Q1 25 6 18Q12 22 7 29Z"/>
  <path d="M22 14Q21 5 32 3Q31 14 22 14ZM20 18Q27 12 32 17Q28 24 20 18ZM14 25Q21 19 26 24Q22 30 14 25ZM9 30Q15 26 20 30Q16 36 9 30Z"/></g>`),
  flour: paint(
    '<path fill="#f7da99" d="M13 10L10 3H25L23 10Q43 33 18 33Q-6 33 13 10Z"/><path d="M12 10H24" stroke-width="3"/><ellipse cx="18" cy="22" rx="6" ry="7" stroke="none" fill="#bc7236"/><path d="M18 27V18M16 19L18 22L20 20M16 23L18 25L20 23" stroke="#ffdf88"/>'
  ),
  bread: paint(
    '<path fill="#ee922d" d="M3 27Q-1 12 18 6Q34 1 33 16Q29 28 10 31Q4 31 3 27Z"/><path fill="#ffe09a" stroke="none" d="M7 13Q14 9 17 24L9 17ZM14 9Q22 6 23 20L16 13ZM21 6Q29 6 29 17L24 11Z"/>'
  ),
  apple: paint(
    '<path fill="#eb452b" d="M18 11C-2 1 1 38 18 31C35 38 38 1 18 11Z"/><path stroke="#ffa885" stroke-width="3.5" d="M9 18L11 15"/><path stroke-width="2.5" d="M18 12Q19 6 15 3"/><path fill="#81b638" d="M18 8Q22 0 30 4Q24 11 18 8Z"/>'
  ),
  fish: paint(
    '<path fill="#65b9c5" d="M23 15L32 9L30 18L32 27L23 22Q10 31 2 18Q8 5 23 15Z"/><path fill="#38849b" d="M12 11L15 6L22 14M16 25L19 29L22 23"/><circle fill="#442b20" cx="9" cy="17" r="1.2"/><path d="M13 13Q17 18 13 23"/>'
  ),
  sleep: svg('<path d="M3 11H11L3 21H11M13 3H21L13 13H21"/>'),
  water: svg(
    '<path fill="#53afc2" stroke="#306c71" d="M12 1Q-3 21 12 22Q27 21 12 1Z"/><path stroke="#c0f8ff" d="M8 15Q8 18 11 18"/>'
  ),
};
