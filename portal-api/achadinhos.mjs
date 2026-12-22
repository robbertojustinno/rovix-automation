const batchSize = 3;

export function publishAchadinhos(batches, catalog, requestId) {
  if (!/^[a-zA-Z0-9-]{8,100}$/.test(requestId)) throw new Error("Identificador de comando inválido.");
  const previous = batches.find(batch => batch.requestId === requestId);
  if (previous) return previous;

  const used = new Set(batches.flatMap(batch => batch.products.map(product => product.link)));
  const products = [];
  for (const [title, link, image] of catalog) {
    if (!title || !/^https:\/\/meli\.la\/[a-z0-9]+$/i.test(link) ||
        !/^https:\/\/http2\.mlstatic\.com\//i.test(image) || used.has(link)) continue;
    products.push({title, link, image});
    used.add(link);
    if (products.length === batchSize) break;
  }
  if (products.length < batchSize) throw new Error("A fila de Achadinhos precisa de três produtos inéditos com foto e link de afiliado.");
  return {requestId, products};
}

export function achadinhosHtml(batches, escape) {
  const cards = [...batches].reverse().flatMap(batch => batch.products).map(({title, link, image}) =>
    `<li><img src="${escape(image)}" alt="" loading="lazy"><div><h2>${escape(title)}</h2><a href="${escape(link)}" rel="sponsored">Ver no Mercado Livre</a></div></li>`
  ).join("");
  return `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Achadinhos</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f4ff;color:#221c36;font:1rem system-ui,sans-serif}header{background:#272040;color:white;padding:clamp(2rem,7vw,5rem) 1.25rem}
header div,main{max-width:1050px;margin:auto}h1{font-size:clamp(2.5rem,8vw,5rem);margin:0}main{padding:1.5rem 1.25rem}
ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(225px,100%),1fr));gap:1rem;list-style:none;padding:0}
li{background:white;border:1px solid #ddd6ed;border-radius:1rem;overflow:hidden}img{width:100%;height:210px;object-fit:contain;padding:1rem}
li div{padding:1rem}h2{font-size:1.1rem;margin:0 0 1rem}a{display:inline-block;padding:.8rem 1rem;background:#493384;color:white;border-radius:.55rem;text-decoration:none}footer{color:#524969}
</style></head>
<body><header><div><h1>Achadinhos</h1><p>Produtos selecionados no Mercado Livre</p></div></header>
<main>${cards ? `<ul aria-label="Produtos">${cards}</ul>` : "<p>Ainda não há achadinhos publicados.</p>"}<footer>Os links são de afiliado e podem gerar comissão.</footer></main></body></html>`;
}
