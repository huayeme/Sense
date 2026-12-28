// Run after node preview/build.mjs. Reuse the same offline assets and fixtures as 5701.
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';

const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
const base = read('../../temp/components.html');
const assets = base.slice(0,base.indexOf('</head>'));
const gallery = read('../gallery.html');
const shell = gallery.slice(gallery.indexOf('<script type="module">'),gallery.indexOf("if (params.has('home')"))
  .replace('// Insert provider preview',()=>read('providers.js')
    .replace('// Insert connection preview',()=>read('connection.js')))
  .replace('// Insert settings preview',()=>read('settings.js'));
const image = name=>'data:image/svg+xml;base64,'+Buffer.from(read(name)).toString('base64');
const view = read('home.js').replaceAll('sense.svg',image('../../sense.svg')).replaceAll('horizon.svg',image('horizon.svg'));
const page = `${assets}<style>${read('home.css')}
${(read('settings.css')+'\n'+read('directory.css')).replaceAll('horizon.svg',image('horizon.svg'))}</style></head><body>
${shell}
{
${view}
}
}
</script></body></html>`;
createServer((req,res)=>{
  if (!['/','/components.html'].includes(req.url.split('?')[0])) return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end(page);
}).listen(5702,'0.0.0.0');
