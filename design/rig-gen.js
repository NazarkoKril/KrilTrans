// Генератор малюнка автопоїзда для src/components/rig-svg.ts (node design/rig-gen.js → прев’ю в /tmp/truck2).
// Варіант B v2: DAF XF (Super Space Cab) по референсу, BDF-контейнери KRIL TRANS, причіп на 2 осі.
// Масштаб: 1 м ≈ 32 од., земля y=140. Кабіна малюється «обличчям вліво» як на референсі і віддзеркалюється.
const W = (x, r = 17) => `<g class="wh">
  <circle cx="${x}" cy="${140 - r}" r="${r}" fill="url(#tyre)"/>
  <circle cx="${x}" cy="${140 - r}" r="${r * 0.6}" fill="url(#rim)"/>
  <circle cx="${x}" cy="${140 - r}" r="${r * 0.6}" fill="none" stroke="#7d828b" stroke-width=".8"/>
  ${[...Array(10)].map((_, i) => { const a = i * Math.PI / 5; return `<circle cx="${(x + r * 0.42 * Math.cos(a)).toFixed(1)}" cy="${(140 - r + r * 0.42 * Math.sin(a)).toFixed(1)}" r=".9" fill="#5d626b"/>`; }).join("")}
  <circle cx="${x}" cy="${140 - r}" r="${r * 0.22}" fill="#8b9099"/><circle cx="${x}" cy="${140 - r}" r="${r * 0.1}" fill="#4b4f57"/></g>`;

function guard(x1, x2, y = 124) {
  return `<rect x="${x1}" y="${y - 12}" width="${x2 - x1}" height="3.2" rx="1.2" fill="#a3a9b2"/><rect x="${x1}" y="${y - 4}" width="${x2 - x1}" height="3.2" rx="1.2" fill="#a3a9b2"/>
  <path d="M${x1 + 3} ${y - 12}v${11}M${x2 - 3} ${y - 12}v${11}" stroke="#6b717a" stroke-width="1.6"/>`;
}
function body(x, w) {
  const y = 25, h = 75;
  const n = Math.round(w / 12);
  let ribs = ""; for (let i = 1; i < n; i++) ribs += `<path d="M${(x + i * w / n).toFixed(1)} ${y + 4}v${h - 9}" stroke="#000" stroke-opacity=".09" stroke-width="1"/><path d="M${(x + i * w / n + 1).toFixed(1)} ${y + 4}v${h - 9}" stroke="#fff" stroke-opacity=".07" stroke-width="1"/>`;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="url(#red)"/>${ribs}
  <rect x="${x}" y="${y}" width="${w}" height="4" rx="1.5" fill="#f2554b"/>
  <rect x="${x}" y="${y + h - 5}" width="${w}" height="5" fill="#8f1b18"/>
  <rect x="${x}" y="${y}" width="4" height="${h}" fill="#b5221e"/><rect x="${x + w - 4}" y="${y}" width="4" height="${h}" fill="#b5221e"/>
  <g transform="translate(${x + w / 2 - 0.235 * 405} ${y + h / 2 + 8}) scale(0.235)"><g transform="matrix(1 0 -0.105 1 0 0)"><path fill="#fff" d="M27.5 0L2.8 0L14.9-68.8L39.6-68.8L34.3-38.9L72.3-68.8L103.5-68.8L68-40.1L92.2 0L63.9 0L48.4-26.2L29.8-13L27.5 0ZM126.3 0L101.6 0L113.7-68.8L171.3-68.8Q178.7-68.8 183.5-66.3Q188.2-63.7 190.6-59.4Q192.9-55.1 192.9-49.9L192.9-49.9Q192.9-44.3 191.1-39.4Q189.3-34.5 185.8-30.8Q182.3-27 177.1-24.8L177.1-24.8L186 0L159.2 0L152.6-21.5L130.1-21.5L126.3 0ZM135.4-51.7L133.1-38.6L159.3-38.6Q161.3-38.6 163.1-39.6Q164.9-40.5 166.1-42.3Q167.2-44 167.2-46.5L167.2-46.5Q167.2-49.1 165.7-50.4Q164.1-51.7 161.6-51.7L161.6-51.7L135.4-51.7ZM220.6 0L195.9 0L208.0-68.8L232.7-68.8L220.6 0ZM304.7 0L235.4 0L247.5-68.8L272.2-68.8L263.4-18.9L308-18.9L304.7 0ZM381.6 0L356.9 0L365.7-49.9L336.5-49.9L339.8-68.8L422.9-68.8L419.6-49.9L390.4-49.9L381.6 0ZM445.2 0L420.5 0L432.6-68.8L490.2-68.8Q497.6-68.8 502.4-66.3Q507.1-63.7 509.4-59.4Q511.8-55.1 511.8-49.9L511.8-49.9Q511.8-44.3 510-39.4Q508.2-34.5 504.7-30.8Q501.2-27 496-24.8L496-24.8L504.9 0L478.1 0L471.5-21.5L449-21.5L445.2 0ZM454.3-51.7L452-38.6L478.2-38.6Q480.2-38.6 482-39.6Q483.8-40.5 484.9-42.3Q486.1-44 486.1-46.5L486.1-46.5Q486.1-49.1 484.6-50.4Q483-51.7 480.5-51.7L480.5-51.7L454.3-51.7ZM534.1 0L508.2 0L553.5-68.8L580.7-68.8L601.9 0L575.9 0L573.4-9.1L539.7-9.1L534.1 0ZM557-37.8L550.2-26.2L568.9-26.2L566.1-37.8Q565.9-38.6 565.6-40.0Q565.4-41.3 565.1-43Q564.9-44.7 564.6-46.4Q564.3-48.1 564.1-49.5L564.1-49.5L563.4-49.5Q562.5-47.8 561.3-45.6Q560.1-43.4 559.0-41.3Q557.8-39.2 557-37.8L557-37.8ZM633.4 0L610.2 0L622.3-68.8L643.8-68.8L672.6-38.5Q673.1-38 674-37Q674.9-36 675.9-34.9Q677-33.8 677.8-32.9L677.8-32.9L678.8-32.9Q679-34.3 679.4-36.6Q679.8-39 680.2-41.2L680.2-41.2L685-68.8L708.2-68.8L696.1 0L674.8 0L647.3-29Q645.6-30.8 643.6-32.9Q641.7-34.9 640.6-36.2L640.6-36.2L639.7-36.2Q639.5-34.8 639.0-32.3Q638.6-29.7 638.1-27.1L638.1-27.1L633.4 0ZM751.9 1.2L751.9 1.2Q743.2 1.2 735.8 0.3Q728.4-0.6 722.9-2.7Q717.3-4.8 714.2-8.5Q711.1-12.2 711.1-17.9L711.1-17.9Q711.1-19.1 711.3-20.7Q711.4-22.3 711.8-23.3L711.8-23.3L735.9-23.3Q735.6-22.6 735.5-21.9Q735.4-21.2 735.4-20.7L735.4-20.7Q735.4-18.2 737.3-16.9Q739.1-15.5 742.5-15.1Q745.8-14.6 750.2-14.6L750.2-14.6Q752.5-14.6 755.2-14.8Q757.9-14.9 760.4-15.4Q762.8-15.8 764.4-16.8Q765.9-17.8 765.9-19.6L765.9-19.6Q765.9-21.3 763.6-22.3Q761.3-23.2 757.5-23.8Q753.6-24.3 748.9-24.9Q744.1-25.4 739.3-26.3L739.3-26.3Q735-27.1 731-28.5Q727-29.8 723.8-31.9Q720.6-34 718.8-37.1Q716.9-40.3 716.9-44.8L716.9-44.8Q716.9-51.7 720.3-56.5Q723.7-61.3 729.5-64.3Q735.3-67.3 742.6-68.7Q750-70 757.9-70L757.9-70Q765.5-70 772.1-69Q778.8-68 783.8-65.9Q788.8-63.8 791.7-60.4Q794.5-57 794.5-52.1L794.5-52.1Q794.5-51.3 794.4-50.3Q794.3-49.3 794-47.6L794-47.6L770.1-47.6Q770.2-48.1 770.2-48.5Q770.2-48.8 770.2-49L770.2-49Q770.2-51.6 767.5-53.3Q764.7-55 758.3-55L758.3-55Q753.1-55 749.8-54.3Q746.4-53.6 744.8-52.5Q743.1-51.4 743.1-50.1L743.1-50.1Q743.1-48.5 745.0-47.6Q746.8-46.7 750-46.2Q753.2-45.6 757.3-45.2Q761.3-44.7 765.6-44.1L765.6-44.1Q770.4-43.4 775.1-42.3Q779.9-41.1 783.8-39.1Q787.6-37.1 789.9-33.9Q792.2-30.6 792.2-25.7L792.2-25.7Q792.2-18.5 789.0-13.4Q785.7-8.3 780.1-5.1Q774.5-1.8 767.3-0.3Q760 1.2 751.9 1.2Z"/><rect x="336.5" y="13.2" width="458" height="12" fill="#fff"/></g></g>
  <rect x="${x + w - 15}" y="${y + 9}" width="6" height="4" rx="1" fill="#fff" opacity=".85"/><rect x="${x + w - 15}" y="${y + 16}" width="6" height="4" rx="1" fill="#fff" opacity=".85"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="url(#sheen)"/>`;
}

// Кабіна DAF XF Super Space Cab, обведена по кресленню (обличчям вправо). Колесо креслення: центр (222,648), r=86.
// Перетворення: x' = 0.198x + 524, y' = 0.198y - 5.3.
const L = 'fill="none" stroke="#a9afb8" stroke-width="5" stroke-linecap="round"';
const cab = `<g transform="matrix(0.198 0 0 0.198 524 -5.3)">
  <path d="M15 550 L15 140 Q18 120 30 110 L50 50 Q52 44 60 44 L118 50 Q140 56 158 70 L340 78 Q395 82 415 112 L442 168 Q456 205 458 260 L466 560 Q470 600 468 690 L410 690 L404 656 L340 656 L340 640 L104 640 L104 550 Z" fill="url(#white)" stroke="#9aa0a8" stroke-width="7" stroke-linejoin="round"/>
  <path d="M132 62 Q100 82 92 130" ${L}/>
  <path d="M30 132 L258 132 Q286 134 289 168 L289 180 L30 180 Z" fill="#232428"/>
  <path d="M58 156 L268 158" stroke="#c8302b" stroke-width="6" stroke-linecap="round"/>
  <path d="M40 141 L255 141" stroke="#55585f" stroke-width="3"/>
  <path d="M75 192 L436 192" ${L}/>
  <path d="M386 118 Q395 110 406 118 L430 160 Q428 168 419 163 Z" fill="url(#glass)" opacity=".75"/>
  <path d="M396 196 L446 200 L458 262 L459 372 L441 374 Q428 300 402 212 Z" fill="#1f2125"/>
  <rect x="48" y="225" width="32" height="175" rx="14" fill="#eceef1" stroke="#a9afb8" stroke-width="4"/>
  ${[...Array(14)].map((_, i) => `<path d="M54 ${240 + i * 11} L74 ${232 + i * 11}" stroke="#8d939c" stroke-width="3"/>`).join("")}
  <rect x="135" y="235" width="80" height="110" rx="16" ${L}/>
  <path d="M80 225 L80 498 M112 225 L112 498 M245 222 L245 498 M80 225 L245 225 M418 228 L418 540 M80 400 L418 400 M80 480 L418 480" ${L}/>
  <path d="M252 240 Q252 228 264 228 L386 228 Q395 228 395 238 L395 350 L262 350 Q252 350 252 338 Z" fill="url(#glass)"/>
  <path d="M300 224 L300 232" stroke="#1f2125" stroke-width="5"/><ellipse cx="300" cy="240" rx="26" ry="12" fill="#1f2125"/>
  <path d="M395 250 L370 252 M395 370 L372 372" stroke="#1f2125" stroke-width="6"/>
  <rect x="362" y="246" width="38" height="140" rx="14" fill="#1f2125"/><rect x="370" y="256" width="9" height="120" rx="4.5" fill="#4e5561"/>
  <path d="M382 386 L388 410" stroke="#1f2125" stroke-width="7" stroke-linecap="round"/>
  <rect x="250" y="456" width="42" height="14" rx="6" fill="#4a4d55"/>
  ${[410, 428, 446, 464, 482, 500, 518].map((y) => `<path d="M436 ${y} L462 ${y}" stroke="#b3b9c1" stroke-width="4"/>`).join("")}
  <path d="M15 500 L232 500 Q302 503 330 552 L15 552 Z" fill="#3a3d43"/>
  <path d="M104 640 A118 118 0 0 1 340 640 Z" fill="#141518"/>
  <path d="M100 642 A122 122 0 0 1 344 642" fill="none" stroke="#1d1e22" stroke-width="18"/>
  <!-- перед знизу, обведений по кресленню (координати крупного плану, колесо (240,580) r=165) -->
  <g transform="matrix(0.521 0 0 0.521 105 346)">
    <path d="M436 376 Q452 361 500 360 L598 360" fill="none" stroke="#9aa0a8" stroke-width="6"/>
    <rect x="558" y="388" width="30" height="252" rx="8" fill="#e4e7eb" stroke="#9aa0a8" stroke-width="5"/>
    <rect x="418" y="506" width="154" height="136" rx="12" fill="url(#white)" stroke="#8f959e" stroke-width="6"/>
    <rect x="424" y="511" width="142" height="17" rx="5" fill="#8d939c"/>
    <rect x="430" y="538" width="132" height="36" rx="6" fill="#f1f3f5" stroke="#a9afb8" stroke-width="4"/>
    <rect x="424" y="580" width="142" height="28" rx="7" fill="#aab0b8"/>
    <rect x="470" y="590" width="80" height="9" rx="4.5" fill="#1f2125"/>
    <rect x="426" y="616" width="140" height="20" rx="6" fill="#d7dbe0"/>
    <g transform="translate(646 530) scale(1.3) translate(-646 -530)">
    <path d="M606 446 Q610 434 632 436 L660 439 Q675 443 676 462 L677 538 Q677 558 659 552 Q638 540 623 506 Q606 472 606 446 Z" fill="#e9ecf0" stroke="#6b717a" stroke-width="6"/>
    <path d="M620 452 L662 455 Q666 456 666 462 L667 530 Q650 518 638 496 Q624 472 620 452 Z" fill="#cdd3db"/>
    <path d="M640 460 L642 506 M652 458 L654 520 M662 460 L663 526" stroke="#5b616b" stroke-width="3"/>
    <path d="M622 456 Q628 486 648 514" fill="none" stroke="url(#lamp)" stroke-width="6" stroke-linecap="round"/>
    <g transform="translate(660 584) scale(0.68) translate(-660 -584)">
    <path d="M626 568 L670 562 Q681 561 681 573 L681 604 Q681 618 668 612 Q648 601 637 588 Q626 578 626 568 Z" fill="#e9ecf0" stroke="#6b717a" stroke-width="6"/>
    <path d="M646 574 L648 596 M660 571 L662 604" stroke="#5b616b" stroke-width="3"/>
    </g>
    </g>
    <rect x="558" y="626" width="130" height="16" rx="6" fill="#cfd3d9" stroke="#9aa0a8" stroke-width="4"/>
  </g>
  <path d="M70 56 L122 60 M150 72 L330 82" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".9"/>
</g>`;

const svg = (beam) => `<svg viewBox="0 -2 650 152" xmlns="http://www.w3.org/2000/svg"><defs>
<linearGradient id="red" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ea3a33"/><stop offset=".6" stop-color="#d22a25"/><stop offset="1" stop-color="#a5201c"/></linearGradient>
<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".07"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="white" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".65" stop-color="#eef0f3"/><stop offset="1" stop-color="#d3d7dd"/></linearGradient>
<linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6a7a90"/><stop offset=".45" stop-color="#2b3441"/><stop offset=".52" stop-color="#7c8ca3"/><stop offset="1" stop-color="#1d232c"/></linearGradient>
<radialGradient id="tyre"><stop offset=".6" stop-color="#2b2c30"/><stop offset="1" stop-color="#0f0f11"/></radialGradient>
<radialGradient id="rim" cx=".4" cy=".35"><stop offset="0" stop-color="#f7f8fa"/><stop offset="1" stop-color="#a3a9b3"/></radialGradient>
<linearGradient id="lamp" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff7d6"/><stop offset="1" stop-color="#ffd36b"/></linearGradient>
<radialGradient id="beam" cx="0" cy=".5" r="1"><stop offset="0" stop-color="#fff3c4" stop-opacity=".85"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></radialGradient>
</defs>
<ellipse cx="320" cy="140" rx="310" ry="5" fill="#000" opacity=".25"/>
<!-- причіп: центральновісний, 2 осі -->
${body(14, 246)}
<rect x="18" y="100" width="238" height="9" fill="#24262b"/>
<!-- бокові захисні планки причепа -->
${guard(26, 104)}${guard(190, 250)}
<!-- ящик для інструменту -->
<rect x="44" y="108" width="34" height="13" rx="2" fill="#3a3d44"/><path d="M48 114h26" stroke="#5b606a" stroke-width="1"/>
<!-- крила над колесами -->
<path d="M108 123 Q108 103 130 103 L164 103 Q186 103 186 123" fill="none" stroke="#18191c" stroke-width="4.5" stroke-linejoin="round"/>
<rect x="186" y="110" width="3" height="24" rx="1" fill="#18191c"/>
<!-- дишло -->
<path d="M240 108 L292 112 M256 104 L292 112" stroke="#24262b" stroke-width="3.5" stroke-linecap="round"/>
<circle cx="293" cy="112" r="2.6" fill="#3a3d44"/>
${W(130)}${W(164)}
<rect x="15" y="101" width="5" height="6" rx="1" fill="#ef4444"/>
<!-- машина -->
${body(282, 238)}
<rect x="284" y="100" width="306" height="9" fill="#24262b"/>
<!-- задній звис: захист, повітряні балони -->
${guard(292, 374)}
<rect x="312" y="108" width="46" height="9" rx="4.5" fill="#8e949d"/><path d="M318 108v9M352 108v9" stroke="#6b717a" stroke-width="1.2"/>
<rect x="283" y="101" width="5" height="6" rx="1" fill="#ef4444"/><rect x="283" y="108" width="5" height="3" rx="1" fill="#f59e0b"/>
<!-- крила над задніми колесами -->
<path d="M376 123 Q376 103 398 103 L432 103 Q454 103 454 123" fill="none" stroke="#18191c" stroke-width="4.5" stroke-linejoin="round"/>
<rect x="454" y="110" width="3" height="24" rx="1" fill="#18191c"/>
<!-- бак, акумуляторний ящик і захисна планка між осями -->
<rect x="462" y="106" width="52" height="20" rx="8" fill="url(#rim)"/>
<path d="M472 106v20M504 106v20" stroke="#6b717a" stroke-width="1.6"/><path d="M466 112h44" stroke="#fff" stroke-width="1" opacity=".7"/>
<rect x="512" y="107" width="16" height="17" rx="2" fill="#3a3d44"/><path d="M515 112h10M515 117h10" stroke="#5b606a" stroke-width="1"/>
${guard(458, 540, 129)}
${W(398)}${W(432)}
${cab}${W(568)}
${beam ? `<ellipse cx="632" cy="104" rx="24" ry="7" fill="url(#beam)"/>` : ""}
</svg>`;

const fs = require("fs");
fs.writeFileSync("/tmp/truck2/truck.svg", svg(false));
const card = (t, d, bg, fg, beam) => `<div class="c" style="background:${bg};color:${fg}"><div class="h"><b>${t}</b><span>${d}</span></div>${svg(beam)}<div class="dash"></div></div>`;
fs.writeFileSync("/tmp/truck2/index.html", `<html><body style="margin:0;padding:28px;background:#ecebe6;font-family:-apple-system,Inter,Arial;width:1180px">
<style>.c{border-radius:28px;padding:22px 26px;margin-bottom:18px}.h{display:flex;gap:12px;align-items:baseline;margin-bottom:8px}.h b{font-size:22px}.h span{opacity:.6;font-size:14px}.dash{height:3px;margin-top:-4px;background:repeating-linear-gradient(90deg,currentColor 0 34px,transparent 34px 70px);opacity:.25}svg{display:block;width:100%}
.z{display:grid;grid-template-columns:1fr 1fr;gap:18px}.z svg{width:auto;height:420px}.zz{overflow:hidden;height:420px;border-radius:28px;background:#fff;position:relative}.zz svg{position:absolute;right:-20px;top:0;width:1700px;height:auto}</style>
${card("B · Обʼємний", "DAF XF, причіп на 2 осі", "#fff", "#111", false)}
${card("B · Обʼємний", "у темній темі, фари світять", "radial-gradient(120% 140% at 50% 0%,#1d2230,#121318 60%)", "#fafafa", true)}
<div class="zz">${svg(false)}</div>
</body></html>`);
