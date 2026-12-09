import type { StoryFrame } from "@/lib/stories";

/**
 * Simple vector placeholder illustrations (600 x 600), in ProxNet blue on a soft background.
 * Used until finished artwork is added through StoryFrame.image.
 */
const BLUE = "#1D4ED8";
const SKY = "#DCE9FF";
const LILAC = "#E9E2FB";
const SKIN = "#F2C9A0";

function person(cx: number, cy: number, shirt: string, hair: string): string {
  return `<g>
    <ellipse cx="${cx}" cy="${cy + 120}" rx="62" ry="78" fill="${shirt}"/>
    <circle cx="${cx}" cy="${cy}" r="48" fill="${SKIN}"/>
    <path d="M${cx - 50} ${cy - 6} Q${cx - 40} ${cy - 62} ${cx} ${cy - 56} Q${cx + 44} ${cy - 62} ${cx + 50} ${cy - 6} Q${cx + 20} ${cy - 30} ${cx - 50} ${cy - 6}Z" fill="${hair}"/>
    <circle cx="${cx - 16}" cy="${cy + 4}" r="4" fill="#1f2937"/><circle cx="${cx + 16}" cy="${cy + 4}" r="4" fill="#1f2937"/>
    <path d="M${cx - 14} ${cy + 22} Q${cx} ${cy + 34} ${cx + 14} ${cy + 22}" stroke="#1f2937" stroke-width="4" fill="none" stroke-linecap="round"/>
  </g>`;
}

const tick = (cx: number, cy: number, r: number) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${BLUE}"/><path d="M${cx - r * 0.45} ${cy + r * 0.02} L${cx - r * 0.1} ${cy + r * 0.38} L${cx + r * 0.5} ${cy - r * 0.32}" stroke="#fff" stroke-width="${r * 0.2}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

const SCENES: Record<StoryFrame["art"], string> = {
  colleague: `
    <circle cx="300" cy="300" r="250" fill="${SKY}"/>
    ${person(200, 270, "#3B82F6", "#1f2937")}
    ${person(400, 270, "#8B5CF6", "#7c4a1e")}
    <rect x="250" y="90" width="150" height="86" rx="26" fill="#fff" stroke="${BLUE}" stroke-width="5"/>
    <path d="M280 176 L262 206 L310 176Z" fill="#fff" stroke="${BLUE}" stroke-width="5" stroke-linejoin="round"/>
    <text x="325" y="150" font-family="sans-serif" font-size="56" font-weight="700" fill="${BLUE}" text-anchor="middle">?</text>`,
  email: `
    <circle cx="300" cy="300" r="250" fill="${SKY}"/>
    <rect x="130" y="190" width="340" height="230" rx="28" fill="#fff" stroke="${BLUE}" stroke-width="6"/>
    <path d="M140 205 L300 330 L460 205" stroke="${BLUE}" stroke-width="6" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
    <rect x="180" y="400" width="240" height="96" rx="22" fill="${BLUE}"/>
    ${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${212 + i * 35}" cy="448" r="9" fill="#fff"/>`).join("")}`,
  private: `
    <circle cx="300" cy="300" r="250" fill="${LILAC}"/>
    <rect x="140" y="170" width="320" height="250" rx="30" fill="#fff" stroke="${BLUE}" stroke-width="6"/>
    <circle cx="225" cy="258" r="40" fill="${SKIN}"/>
    <rect x="285" y="238" width="140" height="18" rx="9" fill="#CBD5E1"/>
    <rect x="285" y="268" width="100" height="14" rx="7" fill="#E2E8F0"/>
    <rect x="170" y="340" width="260" height="46" rx="23" fill="${SKY}"/>
    <text x="300" y="372" font-family="sans-serif" font-size="26" font-weight="700" fill="${BLUE}" text-anchor="middle">•••••••@••••.com</text>
    ${tick(430, 190, 40)}
    <rect x="262" y="440" width="76" height="62" rx="14" fill="${BLUE}"/>
    <path d="M276 440 V420 a24 24 0 0 1 48 0 V440" stroke="${BLUE}" stroke-width="10" fill="none"/>`,
  door: `
    <circle cx="300" cy="300" r="250" fill="${SKY}"/>
    <path d="M200 470 V190 a100 100 0 0 1 200 0 V470Z" fill="#FDE68A"/>
    <path d="M200 470 V190 a100 100 0 0 1 100 -96 V470Z" fill="${BLUE}"/>
    <circle cx="272" cy="300" r="9" fill="#FDE68A"/>
    ${person(450, 290, "#10B981", "#1f2937")}
    <path d="M360 480 H520" stroke="${BLUE}" stroke-width="6" stroke-linecap="round"/>`,
  search: `
    <circle cx="300" cy="300" r="250" fill="${SKY}"/>
    <rect x="130" y="150" width="340" height="86" rx="24" fill="#fff" stroke="${BLUE}" stroke-width="6"/>
    <circle cx="190" cy="193" r="20" fill="none" stroke="${BLUE}" stroke-width="7"/>
    <path d="M205 208 L226 229" stroke="${BLUE}" stroke-width="7" stroke-linecap="round"/>
    <rect x="248" y="183" width="150" height="20" rx="10" fill="#CBD5E1"/>
    ${[0, 1].map((i) => `<g><rect x="130" y="${270 + i * 110}" width="340" height="90" rx="24" fill="#fff" stroke="#BFD3F5" stroke-width="4"/>
    <circle cx="188" cy="${315 + i * 110}" r="26" fill="${SKIN}"/>
    <rect x="232" y="${298 + i * 110}" width="130" height="16" rx="8" fill="#CBD5E1"/>
    <rect x="232" y="${324 + i * 110}" width="90" height="12" rx="6" fill="#E2E8F0"/>
    ${tick(430, 315 + i * 110, 22)}</g>`).join("")}`,
  mask: `
    <circle cx="300" cy="300" r="250" fill="${LILAC}"/>
    <circle cx="300" cy="230" r="74" fill="#CBD5E1"/>
    <ellipse cx="300" cy="420" rx="120" ry="92" fill="#CBD5E1"/>
    <text x="300" y="262" font-family="sans-serif" font-size="96" font-weight="700" fill="#fff" text-anchor="middle">?</text>
    <rect x="170" y="470" width="260" height="44" rx="22" fill="#fff" stroke="${BLUE}" stroke-width="5"/>
    <text x="300" y="501" font-family="sans-serif" font-size="24" font-weight="700" fill="${BLUE}" text-anchor="middle">Name hidden</text>`,
  join: `
    <circle cx="300" cy="300" r="250" fill="${SKY}"/>
    ${person(150, 290, "#3B82F6", "#1f2937")}
    ${person(300, 250, "#8B5CF6", "#7c4a1e")}
    ${person(450, 290, "#10B981", "#4b2e83")}
    ${tick(300, 130, 40)}
    <circle cx="500" cy="140" r="9" fill="#F59E0B"/><circle cx="100" cy="160" r="8" fill="#F59E0B"/>`,
  start: `
    <circle cx="300" cy="300" r="250" fill="${SKY}"/>
    ${person(190, 250, "#3B82F6", "#1f2937")}
    ${person(410, 250, "#10B981", "#4b2e83")}
    <path d="M250 360 Q300 410 350 360" stroke="${BLUE}" stroke-width="8" fill="none" stroke-linecap="round"/>
    ${tick(300, 170, 44)}
    <circle cx="470" cy="150" r="10" fill="#F59E0B"/><circle cx="120" cy="170" r="8" fill="#F59E0B"/><circle cx="330" cy="470" r="9" fill="#8B5CF6"/>`,
};

/** SVG markup for a frame's placeholder illustration. */
export function artSvg(art: StoryFrame["art"]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">${SCENES[art]}</svg>`;
}

export function artDataUri(art: StoryFrame["art"]): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(artSvg(art))}`;
}
