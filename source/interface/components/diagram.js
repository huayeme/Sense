/** @param {{fontFamily: string, fontSize: string}} font */
function initialize(font) {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    htmlLabels: false,
    flowchart: { htmlLabels: false, useMaxWidth: false, curve: 'basis', nodeSpacing: 24, rankSpacing: 36 },
    theme: 'base',
    themeVariables: {
      fontFamily: font.fontFamily,
      fontSize: font.fontSize,
      primaryColor: '#f3f6f3',
      primaryTextColor: '#2c3932',
      primaryBorderColor: '#a4baaf',
      lineColor: '#698277',
      secondaryColor: '#f4f4f2',
      tertiaryColor: '#ffffff',
      edgeLabelBackground: '#ffffff',
    },
  });
}

let serial = 0;
addEventListener('message', async ({ source, data, ports }) => {
  if (source !== parent || typeof data?.text !== 'string' || !ports[0]) return;
  if (!serial) initialize(data);
  const slot = document.createElement('div');
  document.body.append(slot);
  try {
    const { svg } = await mermaid.render('graph' + ++serial, data.text, slot);
    ports[0].postMessage(svg);
  } catch {
    ports[0].postMessage(null);
  } finally {
    slot.remove();
    ports[0].close();
  }
});
