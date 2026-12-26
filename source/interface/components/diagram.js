// Only the isolated renderer sees diagram syntax. The parent receives a static image.
mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  suppressErrorRendering: true,
  htmlLabels: false,
  flowchart: { htmlLabels: false, useMaxWidth: false, curve: 'basis', nodeSpacing: 24, rankSpacing: 36 },
  theme: 'base',
  themeVariables: {
    fontFamily: 'system-ui, sans-serif',
    fontSize: '14px',
    primaryColor: '#f3f6f3',
    primaryTextColor: '#2c3932',
    primaryBorderColor: '#a4baaf',
    lineColor: '#698277',
    secondaryColor: '#f4f4f2',
    tertiaryColor: '#ffffff',
    edgeLabelBackground: '#ffffff',
  },
});
let serial = 0;
addEventListener('message', async ({ source, data, ports }) => {
  if (source !== parent || typeof data !== 'string' || !ports[0]) return;
  const slot = document.createElement('div');
  document.body.append(slot);
  try {
    const { svg } = await mermaid.render('graph' + ++serial, data, slot);
    ports[0].postMessage(svg);
  } catch {
    ports[0].postMessage(null);
  } finally {
    slot.remove();
    ports[0].close();
  }
});
