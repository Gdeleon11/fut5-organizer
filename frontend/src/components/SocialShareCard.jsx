import { useMemo, useState } from "react";
import { copyToClipboard, formatMatchDate } from "../utils.js";

function escapeXml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function initials(title) {
  return (title || "F5Manager")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export default function SocialShareCard({ match, confirmedCount, waitlistCount = 0 }) {
  const [copied, setCopied] = useState(false);
  const title = match?.title || "Partido";
  const venue = match?.venue || "Cancha pendiente";
  const slots = match?.max_players ? `${confirmedCount}/${match.max_players}` : `${confirmedCount}`;

  const svg = useMemo(() => {
    const safeTitle = escapeXml(title);
    const safeDate = escapeXml(formatMatchDate(match));
    const safeVenue = escapeXml(venue);
    const safeSlots = escapeXml(slots);
    const safeInitials = escapeXml(initials(title));

    return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0%" stop-color="#07130a"/>
      <stop offset="58%" stop-color="#123019"/>
      <stop offset="100%" stop-color="#39e55a"/>
    </linearGradient>
    <linearGradient id="panel" x1="0" x2="1">
      <stop offset="0%" stop-color="#111f15" stop-opacity="0.96"/>
      <stop offset="100%" stop-color="#1e3625" stop-opacity="0.92"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1350" fill="url(#bg)"/>
  <circle cx="890" cy="120" r="240" fill="#6fd97b" opacity="0.12"/>
  <circle cx="170" cy="1190" r="280" fill="#ffffff" opacity="0.07"/>
  <rect x="70" y="86" width="940" height="1178" rx="34" fill="url(#panel)" stroke="#6fd97b" stroke-opacity="0.35" stroke-width="3"/>
  <g transform="translate(110 124) scale(0.14)">
    <path fill="#39E55A" fill-rule="evenodd" d="M208 122 L142 122 L135 137 L135 139 L132 144 L131 149 L125 161 L125 163 L120 173 L116 185 L113 190 L111 197 L108 202 L106 209 L96 231 L98 235 L114 256 L116 255 L118 251 L119 246 L122 241 L122 239 L131 220 L135 208 L138 203 L176 203 L179 198 L183 186 L186 181 L187 176 L186 177 L185 176 L150 176 L149 175 L156 159 L156 157 L159 152 L159 150 L160 149 L199 149 L201 142 L209 125 Z M369 93 L330 119 L329 122 L329 127 L328 128 L328 133 L326 140 L326 147 L324 153 L322 170 L320 176 L320 183 L318 189 L317 201 L336 188 L337 189 L337 193 L336 194 L336 200 L335 201 L335 206 L333 212 L333 218 L332 219 L330 237 L329 238 L329 243 L328 244 L328 249 L327 250 L325 264 L315 273 L302 282 L297 287 L292 290 L268 309 L267 308 L269 285 L208 332 L207 334 L207 343 L206 344 L204 380 L207 379 L216 371 L225 365 L248 346 L341 274 L344 252 L345 251 L345 246 L346 245 L346 240 L347 239 L347 233 L348 232 L348 227 L349 226 L349 221 L351 214 L351 208 L352 207 L353 196 L354 195 L354 190 L356 183 L357 170 L358 169 L360 152 L362 146 L365 120 L366 119 L366 114 L367 113 L367 108 L369 101 Z M29 93 L58 274 L195 381 L195 370 L194 369 L194 359 L193 358 L192 334 L187 329 L130 285 L131 303 L132 304 L132 308 L130 309 L79 269 L74 264 L73 262 L72 250 L70 244 L68 226 L67 225 L66 213 L64 207 L63 194 L62 193 L62 189 L63 188 L66 191 L82 201 L82 196 L81 195 L81 190 L79 183 L79 177 L78 176 L76 160 L75 159 L75 153 L73 147 L73 140 L72 139 L71 129 L70 128 L70 122 L69 119 L62 114 L56 111 L53 108 L47 105 L32 94 Z M33 85 L77 106 L150 76 L151 75 L139 69 L137 69 L130 65 L132 63 L134 63 L146 57 L161 52 L166 49 L188 41 L198 36 L201 36 L216 43 L243 53 L255 59 L267 63 L269 65 L268 66 L247 75 L250 77 L255 78 L260 81 L272 85 L277 88 L279 88 L322 106 L366 85 L352 79 L350 79 L345 76 L340 75 L325 68 L323 68 L320 66 L318 66 L313 63 L308 62 L296 56 L286 53 L281 50 L279 50 L276 48 L274 48 L271 46 L244 36 L237 32 L235 32 L202 18 L197 18 L194 20 L172 28 L167 31 L162 32 L140 42 L138 42 L135 44 L108 54 L91 62 L86 63 L76 68 L74 68 Z"/>
    <path fill="#F3F8F4" fill-rule="evenodd" d="M277 195 L263 177 L233 177 L232 174 L238 160 L210 160 L202 177 L202 179 L197 189 L192 203 L244 203 L245 205 L242 211 L242 213 L239 218 L236 227 L233 231 L180 231 L169 257 L251 257 L255 250 L255 248 L262 233 L264 226 L267 221 L267 219 Z M214 148 L216 149 L223 149 L224 148 L231 148 L232 149 L286 149 L302 123 L225 123 L221 131 L217 143 Z"/>
  </g>
  <text x="180" y="164" fill="#39e55a" font-family="Arial, Helvetica, sans-serif" font-size="32" font-weight="800" letter-spacing="6">F5 MANAGER</text>
  <text x="110" y="305" fill="#e8f5ea" font-family="Arial Black, Impact, sans-serif" font-size="86" font-weight="900">${safeTitle}</text>
  <text x="110" y="365" fill="#b8f0be" font-family="Arial, Helvetica, sans-serif" font-size="36">${safeDate}</text>
  <rect x="110" y="445" width="860" height="240" rx="26" fill="#0d1b10" stroke="#2e5237"/>
  <text x="150" y="525" fill="#8eb896" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="800" letter-spacing="4">CANCHA</text>
  <text x="150" y="585" fill="#e8f5ea" font-family="Arial, Helvetica, sans-serif" font-size="44" font-weight="800">${safeVenue}</text>
  <text x="150" y="645" fill="#8eb896" font-family="Arial, Helvetica, sans-serif" font-size="28">Confirmá para ver todos los detalles</text>
  <rect x="110" y="735" width="260" height="210" rx="24" fill="#e8faea" fill-opacity="0.1" stroke="#6fd97b" stroke-opacity="0.35"/>
  <text x="145" y="805" fill="#8eb896" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="800" letter-spacing="3">CUPOS</text>
  <text x="145" y="890" fill="#39e55a" font-family="Arial Black, Impact, sans-serif" font-size="68">${safeSlots}</text>
  <rect x="410" y="735" width="260" height="210" rx="24" fill="#e8faea" fill-opacity="0.1" stroke="#6fd97b" stroke-opacity="0.35"/>
  <text x="445" y="805" fill="#8eb896" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="800" letter-spacing="3">ESPERA</text>
  <text x="445" y="890" fill="#f5c842" font-family="Arial Black, Impact, sans-serif" font-size="68">${waitlistCount}</text>
  <rect x="710" y="735" width="260" height="210" rx="24" fill="#39e55a" fill-opacity="0.16" stroke="#6fd97b" stroke-opacity="0.45"/>
  <text x="745" y="805" fill="#b8f0be" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="800" letter-spacing="3">GRUPO</text>
  <text x="745" y="890" fill="#e8f5ea" font-family="Arial Black, Impact, sans-serif" font-size="62">${safeInitials}</text>
  <text x="110" y="1065" fill="#e8f5ea" font-family="Arial Black, Impact, sans-serif" font-size="64">¿Jugás?</text>
  <text x="110" y="1130" fill="#b8f0be" font-family="Arial, Helvetica, sans-serif" font-size="34">Confirmá asistencia en F5Manager.</text>
  <text x="110" y="1210" fill="#39e55a" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="800">f5manager.lat</text>
</svg>`;
  }, [confirmedCount, match, slots, title, venue, waitlistCount]);

  const dataUrl = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;

  async function copyCaption() {
    await copyToClipboard([
      "F5MANAGER",
      "",
      title,
      formatMatchDate(match),
      `Cancha: ${venue}`,
      `Cupos: ${slots}`,
      waitlistCount > 0 ? `Lista de espera: ${waitlistCount}` : "",
      "",
      "Confirmá en f5manager.lat",
    ].filter(Boolean).join("\n"));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="social-share-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Redes</p>
          <h2>Arte para compartir</h2>
        </div>
        {copied && <span className="count-pill">Copiado</span>}
      </div>
      <img alt={`Arte social de ${title}`} src={dataUrl} />
      <div className="button-row">
        <a className="share-link" download={`fut5-${match?.id || "partido"}.svg`} href={dataUrl}>
          Descargar arte
        </a>
        <button className="secondary-button" type="button" onClick={copyCaption}>
          Copiar caption
        </button>
      </div>
    </div>
  );
}
