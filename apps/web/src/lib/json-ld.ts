import { articlePath, type Article } from "@/content/articles";
import { FAQ_JSON_LD } from "@/content/faq";
import { GITHUB_URL, OG_IMAGE, SITE_NAME, SITE_URL } from "./site";

/** Main product terms. Each one also appears in the home page text. */
export const PRODUCT_TERMS = ["meeting transcripts", "local MCP server"];

/** schema.org description of the product, for the home page head. */
export const HOME_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/amie-app-icon.png`,
      sameAs: [GITHUB_URL],
      knowsAbout: PRODUCT_TERMS,
    },
    {
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      url: SITE_URL,
      description:
        "A free macOS app that transcribes meetings live on your Mac, without a bot in the call.",
      applicationCategory: "BusinessApplication",
      keywords: PRODUCT_TERMS.join(", "),
      operatingSystem: "macOS 15 or later (Apple Silicon)",
      image: OG_IMAGE.url,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    FAQ_JSON_LD,
  ],
};

/** schema.org description of one article, for its page head. */
export function articleJsonLd(article: Article) {
  const url = `${SITE_URL}${articlePath(article.slug)}`;
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: article.title,
    description: article.description,
    datePublished: article.date,
    author: { "@type": "Person", name: article.author },
    publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    image: OG_IMAGE.url,
    keywords: article.tags.join(", "),
    url,
    mainEntityOfPage: url,
  };
}
