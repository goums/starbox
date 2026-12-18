import type { ProviderId } from "./types";

const cubeSteps = "h-1v1".repeat(7);
const fan = Array.from({ length: 8 }, (_, i) =>
  `<path transform="rotate(${i * 45})" d="M-9.5-166h19v66h-19zM29-164l19 5v44l31-31 17 10-48 48-19-7z"/>`).join("");
const stripes = [
  ...Array.from({ length: 4 }, (_, i) => `M${15.38 + 3.23 * i} ${1.875 * i}l-13.42 8.88a.97.97 0 1 1-.96-1.68z`),
  ...Array.from({ length: 5 }, (_, i) => `M28.54 ${7.4 + 3.725 * i}l-13 9.13a1.41 1.41 0 1 1-1.42-2.45z`),
  ...Array.from({ length: 7 }, (_, i) => {
    const x = 3.81 + 3.24 * Math.min(3, i), y = 10.43 + 1.87 * (i + Math.max(0, i - 3));
    const length = 3.06 + 3.22 * (3 - Math.abs(3 - i));
    return `M${x} ${y}l-${length} ${2.29 + (length - 3.06) * .59}a.5.5 0 1 1-.49-.86z`;
  }),
].join("");
const cloud = "M79 1.4a8 8 0 0 0-8 8v55a8 8 0 0 1-8 8H8a8 8 0 0 0-8 8v56a8 8 0 0 0 8 8h56a8 8 0 0 0 8-8v-55a8 8 0 0 1 8-8h55a8 8 0 0 0 8-8 64 64 0 0 0-64-64Z";

const marks: Record<ProviderId, [viewBox: string, art: string]> = {
  boat: ["0 0 498 462", `<path fill="#263fa9" d="M8 361h482q8 0 8 8v35q0 8-8 8h-17q-8 0-8 8v34q0 8-8 8H84c-31-39-32-39-76-50q-8-2-8-8v-35q0-8 8-8M234 5c4-7 15-7 18 2l70 233-78 98H52c-8 0-13-8-9-15zm219 127c-2-8-12-10-17-4L282 322c-5 7 0 16 8 16h198c6 0 11-6 10-12Z"/>`],
  munito: ["0 0 32 32", `<g shape-rendering="crispEdges">
    <path fill="#9a68fa" d="M8 0h24v1${cubeSteps}H1v-1${"h1v-1".repeat(7)}Z"/>
    <path fill="#702cf6" d="M0 8h24v24H0z"/><path fill="#d7fa4a" d="M6 16h4v6H6zM14 16h4v6h-4z"/>
    <path fill="#4a1fa8" d="M32 1v23${cubeSteps}h-1V8${"h1v-1".repeat(7)}Z"/>
    <path fill="#b8d93a" d="M30 8h1v10h-1zM28 10h1v10h-1v-3h-1v5h-1V12h1v-1h1zM27 13v2h1v-2z" fill-rule="evenodd"/>
  </g>`],
  briq: ["0 0 16 16", `<g fill="#f06a3c">
    <rect x="1" y="2" width="4" height="12" rx=".4"/><rect x="6" y="2" width="7" height="5" rx=".4"/><rect x="6" y="8" width="9" height="6" rx=".4"/>
  </g>`],
  instabox: ["0 0 32 32", `<rect width="32" height="32" rx="7" fill="black"/><path transform="translate(4.39 2.92) scale(.82)" d="${stripes}" fill="white"/>`],
  luxor: ["0 0 32 32", `<path fill="#ffc547" d="M12.9 5.3a3.83 3.83 0 0 1 6.5 0l10.7 17.3a3.82 3.82 0 0 1-3.3 5.9h-7.6a5.52 5.52 0 0 0 .6-6.6l-5.1-8.5a5.37 5.37 0 0 0-5.3-2.6ZM5 28.5h8.6a3.73 3.73 0 0 0 3.2-5.8l-4.3-7a3.73 3.73 0 0 0-6.4 0l-4.3 7A3.74 3.74 0 0 0 5 28.5Z"/>`],
  agents37: ["0 0 192 192", `<path fill="none" stroke="#000" stroke-width="4.9" stroke-linejoin="round" d="M26 85 85 26h20l61 60v18l-60 60H86l-60-60zM26 85l60 58 47-47M105 26 47 85l52 51M166 104l-61-58-49 49M86 164l57-57-50-50"/>`],
  runcloud: ["0 0 384 384", `<rect width="384" height="384" fill="white"/><g transform="translate(49.5 119)" fill="#041c31">
    <path d="${cloud}"/><path transform="translate(142)" d="${cloud}"/>
  </g>`],
  lizard: ["0 0 245 245", `<g fill="#10b981">
    <path d="M69 241C25 197 23 126 65 87Q82 69 112 57L124 60Q142 67 168 59L188 56Q189 45 201 40Q221 34 231 7Q210 8 198 22Q190 33 180 33L156 38Q126 38 106 50C23 82 6 184 69 241Z"/>
    <path d="M102 57q3-15 9-23l-6-6 1-18 4 12 7-17-3 19 13-8-11 11 7 2-5 16 5 3Zm19 3 12 1-4 20 6 1 5-11-1 10 9-8-4 8 12 1-14 4 12 7-15-4 3 8-5-8-14-6Zm46-22q0-12 10-14l-4-14 6 9 8-16-4 16 13-8-12 11 12 1-15 4q-13 7-1 7Zm14 14 14-2q-5 11 7 10l2-8 3 8 10-5-6 7 14 1-14 3 9 10-14-8-1 9-3-10q-19-2-21-15"/>
    <path d="M34 138Q44 89 94 65q5-1 10-7t12-3q5 3 10-3t11-1q4 3 9-3t10-1q5 4 10-2t10-3q3 0 7-5" stroke="#d5fff0" stroke-width="1.45" fill="none"/>
    <path fill="#d5fff0" d="M132 46h2v2h-2zm17 5h2v2h-2zm11-10h2v2h-2zm11 6h2v2h-2z"/>
  </g>`],
  celesto: ["0 0 240 240", `<defs><linearGradient id="flare-@"><stop stop-color="#ff2e20"/><stop offset=".51" stop-color="#ff501e"/><stop offset="1" stop-color="#ffb63d"/></linearGradient></defs>
    <path fill="url(#flare-@)" d="M118 23q2-7 4 0l9 52q2 11 12 5l47-32q6-3 2 3l-31 46q-6 10 5 12l52 10q7 2 0 4l-52 9q-11 2-5 12l30 44q4 6-2 2l-45-30q-10-6-12 6l-10 49q-2 7-4 0l-9-49q-2-12-12-6l-46 31q-6 3-2-3l31-44q6-10-6-12l-52-9q-7-2 0-4l52-10q12-2 6-12L48 51q-4-6 2-3l47 32q10 6 12-5Z"/>`],
  superserve: ["0 0 512 512", `<rect width="512" height="512" rx="80" fill="#141414"/><g fill="#b2fab4" transform="translate(256 256)">${fan}</g>`],
  orble: ["0 0 320 320", `<defs>
    <linearGradient id="left-@" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#DFDFE2"/><stop offset="1" stop-color="#C8C8CC"/></linearGradient>
    <linearGradient id="right-@" x1="0" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="#B4B4B9"/><stop offset="1" stop-color="#99999F"/></linearGradient>
    </defs>
    <path d="M35 141 L78 115 L92 153 L45 152 Z" fill="#D5D5D8" stroke="#27282B" stroke-width="19" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M241 115 L283 139 L274 155 L230 153 Z" fill="#D5D5D8" stroke="#27282B" stroke-width="19" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M79 146 C73 115 80 81 103 56 C121 37 141 32 159 32 C204 31 237 64 244 109 C247 124 245 141 242 150 L165 178 Q157 181 150 178 L79 151 Z" fill="#FBFBFC"/>
    <path d="M79 148 C73 115 80 81 103 56 C121 37 141 32 159 32 C204 31 237 64 244 109 C247 124 245 141 242 148" fill="none" stroke="#27282B" stroke-width="19" stroke-linejoin="round" stroke-linecap="round"/>
    <ellipse cx="168.0" cy="105.0" rx="11" ry="14.8" transform="rotate(-12 168 105)" fill="#252629"/>
    <ellipse cx="208.5" cy="99.5" rx="10.5" ry="13.5" transform="rotate(-12 208.5 99.5)" fill="#252629"/>
    <path d="M34 139 L149 173 Q157 178 161 176 L161 281 Q152 284 145 281 L51 239 Q34 232 34 211 Z" fill="url(#left-@)"/>
    <path d="M160 176 Q165 176 171 173 L284 139 L284 211 Q284 230 268 239 L174 281 Q164 287 160 281 Z" fill="url(#right-@)"/>
    <path d="M160 181 L160 265 Q160 276 167 281" fill="none" stroke="#DFDFE2" stroke-width="2.3" opacity="0.23"/>
    <path d="M35 139 L149 173 Q159 179 170 173 L283 139 Q286 142 286 151 L286 210 Q286 231 269 240 L174 281 Q159 288 145 281 L52 239 Q34 232 34 211 L34 151 Q34 143 35 139 Z" fill="none" stroke="#27282B" stroke-width="19" stroke-linejoin="round" stroke-linecap="round"/>`],
  depot: ["0 0 512 512", `<path fill="#eaecf0" d="M0 0h293q63 0 102 52 16 21 44 21h73v72H402q-26 0-43-22-39-51-103-51H0zM0 148h219q64 0 102 51 17 22 45 22h146v70H329q-26 0-43-21-39-52-103-52H0zm0 146h172q41 0 62 35-21 35-62 35H0zm0 146h183q64 0 103-52 17-21 43-21h183v72H366q-28 0-44 21-39 52-103 52H0z"/>`],
  styne: ["-7.3 -7.3 277 277", `<path fill="white" fill-rule="evenodd" d="M94.7 18.1A62 62 0 0 1 200.4 62a62 62 0 0 1 43.8 105.7l-76.5 76.5A62 62 0 0 1 62 200.4 62 62 0 0 1 18.1 94.7ZM62 62h138.4v138.4H62z"/>`],
  avrea: ["0 0 245 245", `<path fill="#d88d26" d="M82 44Q72 9 95 6q20-2 30 15l28 1q11-22 25-17 17 3 13 25l39 27q13 20 1 52-6 17-14 10-7 10-29 11l-15 89q-2 16-22 6-2 25-30 10-2 8-17 3l-55-6Q0 223 8 165q5-38 69-72z"/>
    <path fill="#dea752" d="M85 55q8-29 32-29 31-8 72 5l41 29-17 19-14 6q0 24-13 42-21 2-48-19 10 36-24 7Q98 98 78 97zM12 160q15-38 59-23 30 10 29 45 1 22-34 30l49 11 2 14-68-7Q-2 220 12 160"/>
    <path fill="#e6be86" d="M124 25q45 5 78 38 14 8 27-3-33-33-70-33z"/>
    <g stroke="#5d3b20" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M88 42C75 10 105-8 125 21l29 1c10-26 40-24 36 8q26 13 39 27c14 11 5 69-10 62l-2-3q-11 15-32 14 1 47-32 68l-5 36q-1 9-13 7-10 0-13-6l-3-11-1 8q-1 9-15 6l-51-6Q3 224 9 167q5-42 69-73c7-11 2-35 10-52Z"/>
      <path d="m182 159-8 63q-2 11-24 3M217 116l3-17M193 74l6 1m31-6 4-2"/>
    </g>
    <path fill="#5d3b20" d="M122 55q10-24 29 0-17-10-29 0m16 51q29 22 51 20l-4 8q-28-2-47-28M62 213q44-5 39-32 5 17-12 31 17 0 33-5l4 24q-11-12-64-18"/>
  `],
  archil: ["0 0 64 64", `<rect width="64" height="64" fill="#1e1918"/><path stroke="white" stroke-width="3.5" fill="none" d="M4 4h56v56H4z"/>
    <path fill="white" fill-rule="evenodd" d="M52.8 52.2h-2.7V40q0-2.3-2.3-2.3h-8.2q-1.8 0-2.8 1.6l-7.5 13H12.3l22.6-39.1 17.9-.1ZM50 20.4q-.3-2.1-2.3-.6l-8 13q-.9 2.1 1.1 2.1h6.8q2.4 0 2.4-2.4Z"/>`],
  groundbox: ["0 0 32 32", `<rect width="32" height="32" rx="7" fill="#23211f" stroke="#36322e"/>
    <g fill="none" stroke="#faf9f7" stroke-width="1.6" stroke-linejoin="round">
      <polygon points="16,7.5 22,11 22,18 16,21.5 10,18 10,11"/>
      <path d="M10 11 16 14.5 22 11M16 14.5V21.5"/>
    </g><rect x="7" y="25" width="18" height="2" rx="1" fill="#e27d4e"/>`],
};

let instance = 0;
export function logoSvg(id: ProviderId, size = 20): string {
  const [box, art] = marks[id];
  const backing = id === "agents37" || id === "boat" ? ' style="background:#f4f6fc;border-radius:3px"' : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" class="logo" width="${size}" height="${size}" viewBox="${box}" aria-hidden="true"${backing}>${art.replaceAll("@", String(++instance))}</svg>`;
}
