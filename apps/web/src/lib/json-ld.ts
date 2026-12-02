import { FAQ_JSON_LD } from "@/components/landing/faq-section";
import { OG_IMAGE, SITE_NAME, SITE_URL } from "./site";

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
      sameAs: ["https://github.com/pavelsvitek/realtime-transcription"],
    },
    {
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      url: SITE_URL,
      description:
        "A free macOS app that transcribes meetings live on your Mac, without a bot in the call.",
      applicationCategory: "BusinessApplication",
      operatingSystem: "macOS 15 or later (Apple Silicon)",
      image: OG_IMAGE.url,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    FAQ_JSON_LD,
  ],
};
