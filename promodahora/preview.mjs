import { chromium } from "playwright";

const storefront = process.env.SHOPEE_STOREFRONT ?? "https://collshp.com/obizushop?view=storefront";
const affiliate = process.env.SHOPEE_AFFILIATE_ID ?? "an_18379480620";
const cardSelector = "div.cursor-pointer.overflow-hidden";
const titleSelector = "div.line-clamp-2.break-words";
const browser = await chromium.launch();

try {
  const page = await browser.newPage();
  await page.goto(storefront, { waitUntil: "domcontentloaded" });
  await page.getByText("Mais Recentes", { exact: true }).click();
  const card = page.locator(cardSelector).filter({ has: page.locator(titleSelector) }).first();
  const title = await card.locator(titleSelector).innerText();
  const image = await card.locator("img").first().evaluate(element => element.currentSrc || element.src);
  const destination = page.waitForRequest(request =>
    request.isNavigationRequest() && request.frame() === page.mainFrame() &&
    new URL(request.url()).hostname === "shopee.com.br" &&
    /^\/product\/\d+\/\d+$/.test(new URL(request.url()).pathname)
  );
  const [request] = await Promise.all([destination, card.click()]);
  const url = new URL(request.url());
  if (url.searchParams.get("utm_source") !== affiliate ||
      url.searchParams.get("utm_medium") !== "affiliates") {
    throw new Error("Link sem o rastreamento esperado para esta vitrine.");
  }
  const itemId = url.pathname.split("/").at(-1);
  const caption = `Achadinho da Promodahora: ${title.trim()}\nConfira na vitrine. Link de afiliado: posso receber comissão pela compra.`;
  console.log(JSON.stringify({ itemId, title: title.trim(), image, affiliateUrl: url.href, caption }, null, 2));
} finally {
  await browser.close();
}
