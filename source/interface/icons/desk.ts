// Keep the illustration isolated from global SVG and icon styles.
const header = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 342 146">
`;
const cat = `  <g transform="translate(7 0) scale(1.15 1)">
  <path d="m79 128 102 1q-4 7 0 14l-102-1q-8-7 0-14Z"/>
  <path d="M172 131q-2 5 0 9l-71-1v-9Z"/>
  <path d="M107 133h55m-45 3 54 1"/>
  <path d="M84 131v8m5-8v8"/>
  <path d="m88 113 102-1q6 7 0 15l-102 1q4-7 0-15Z"/>
  <path d="M91 116h74v9l-74 .5q2-6 0-9.5Z"/>
  <path d="m94 119 68-1m-69 5 50-1"/>
  <path d="M177 115v9m4-9v9"/>
  <path d="m81 100 85-2q-3 6 0 14l-86 2q-6-8 1-14Z"/>
  <path d="m88 100 .4 13m5-13 .4 13m5-10 65-2m-41 4 40-1m-62 6 38-1"/>
  <path d="m138 105 7-.2.5 16-4-4-3.5 4Z"/>
  </g>
  <!-- Sleeping studio cat, curled up against the spines. -->
  <g>
    <path d="M127 96c12-38 51-45 66-21q6 9 0 19c-16 7-44 4-66 2Z"/>
    <path d="M142 73c14-15 44-18 53 7q-4 3-8 0c-14-16-20 13-37 3Z"/>
    <path d="M165 84c15-4 16 8 25 5 12-3 1-16 7-17 10-3 13 20-1 25-10 4-24-3-34-1q-10 1-8-6 1-4 11-6Z"/>
    <path d="M113 83q16 5 21-14 9 3 12 18l-11 9-22-6Z"/>
    <path d="M95 78l-3-23q2-3 16 9c5-1 12-1 16 0l13-13q4 0 1 23c18 32-56 32-43 4Z"/>
    <path d="M113 64c-1 8-10 15-18 14l-3-23q2-3 16 9Z M120 64l4 .5 13-13q4-1 1 23-13 2-18-10Z"/>
    <path d="m96 61 8 6-7 6Zm39-3-2 12-6-3Z"/>
    <path d="M102 82q4 4 8 0m11-1q4 4 8 0m-16 5h4l-2 2zM110 90q3 2 5-2 2 4 5 1"/>
    <path d="m99 85-12-2m13 5-14 1m46-4 12-4m-11 7 12 1"/>
    <path d="M132 95c10-11 30-6 29 1q0 4-7 4h-19q-7 0-3-5Z"/>
    <path d="m137 99q-1-2 1-4m4 4v-4m18-9q10-6 16 1"/>
    <path d="m185 89-3 6m10-6-1 7m8-11 6 2m-6-9 5-2"/>
  </g>
  <path d="m84 45 6-2-4 8 7-2m-16-16 9-3-6 12 9-3"/>
`;
function image(svg: string) { return 'data:image/svg+xml,' + encodeURIComponent(svg); }
export const deskDrawing = image(`${header}  <!-- The bend of the lamp and the books share the top edge of the writing surface. -->
  <path d="M185 64 86 143h175l-37-94z"/>
  <g>
    <path d="M8 143h57m-42-3 24 1m80 2h78m54 0h78m-253-1 38-2m110 1 22-2m45 1 24 1"/>
  </g>
  <!-- Ficus -->
  <path d="M46 111q5-36-17-55m17 43q-7-13-25-18m26 2q5-22 19-35M46 98q7-15 23-19m-27 0q-2-24 2-34"/>
  <g>
    <path d="M40 72Q20 69 13 49q20 1 27 23Zm-4 17Q12 92 6 74q20-1 30 15Zm9-30Q35 45 47 28q9 16-2 31Zm8 8q3-23 23-27-4 19-23 27Zm1 21q8-22 30-19-6 15-30 19Z"/>
  </g>
  <path d="m19 54 17 14m-21 11 14 6m18-47-2 14m16 6 9-11M62 82l14-9"/>
  <path d="m25 105 6 36q16 4 30 0l5-36Z"/>
  <path d="M24 103q19 2 43 0l-1 7q-20 2-41-1Z"/>
  <path d="m32 112 4 26m-1-24 4 25m-1-26 4 21m-1-22 2 15m15-10-2 19"/>
${cat}  <g transform="translate(50 0)">
  <!-- Counterbalanced lamp -->
  <path d="M204 143q1-9 12-9l34-1q12 0 15 10Z"/>
  <path d="M226 134v-10l9-1 3 11Z"/>
  <path d="m227 124 27-64-61-45 3-4 65 46-28 70Z"/>
  <path d="m232 122 18-60-53-44m40 89 19-48-40-28"/>
  <path d="M204 22q45 47 42 65t-7 50m5-57 11 6m-13-1 11 6m-15 4 11 7"/>
  <circle cx="257" cy="60" r="6.8"/><circle cx="257" cy="60" r="2.4"/>
  <circle cx="230" cy="125" r="6"/><circle cx="230" cy="125" r="2.2"/>
  <g transform="rotate(-33 177 42)">
    <path d="M171 25V8q6-4 12 0v17Z"/>
    <path d="M161 34V19q16-7 32 0v15Z"/>
    <path d="M142 58q3-32 35-32t35 32Z"/>
    <ellipse cx="177" cy="58" rx="35" ry="4.5"/>
    <path d="M167 59q10 22 20 0Z"/>
    <path d="M152 46q5-10 16-14"/>
    <path d="m201 42 2 9m-6-11 2 11m-6-12 2 11m-7-5 2 5"/>
    <path d="m155 73-7 8m23-4-2 11m23-13 4 9"/>
  </g>
  </g>
</svg>`);

function scene(prop: string) {
  return image(`${header.replace('0 0 342 146', '55 0 260 146')}<path d="M65 143h115m5 0h120m-33-4h37"/>${cat}${prop}</svg>`);
}
export const drawings = {
  failed: scene(`<path d="M189 134c22 2 16-21 30-21h9m41 0h12q12 0 11 13t22 7"/><path d="M223 103h12q5 0 5 4v13q0 4-5 4h-12q-5-11 0-21Z"/><path d="M240 109h8m-8 9h8m-21-10v11"/><path d="M262 103h13q6 9 0 20h-13z"/><path d="M251 93v-9m-9 12-7-8m25 8 7-8"/>`),
  missing: scene(`<g transform="rotate(-11 244 104)"><path d="M214 66h48l14 15v51h-62z"/><path d="M262 66v15h14m-51 3h25m-25 8h40m-40 8h18"/></g><g><circle cx="258" cy="102" r="21"/><path d="M271 119l6-5 22 22q1 6-6 6z"/><path d="M252 96c0-9 14-8 13 0 0 5-7 5-7 10m0 6v1"/></g>`),
  expired: scene(`<path d="M231 103V88a17 17 0 1 1 34 0v15"/><path d="M231 103V88a17 17 0 1 1 34 0v15"/><rect x="221" y="96" width="54" height="46" rx="7"/><path d="M245 119a6 6 0 1 1 6 0l2 11h-10z"/><path d="M276 81l9-6m-9 13h11m-18-18 3-8"/>`),
  home: deskDrawing,
};
