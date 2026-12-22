import type { SoftwareKind } from "./types.ts";

/** [name, kind, true when the provider does the updating]. The keys are the product ids used everywhere else. */
export const PRODUCTS = {
  wordpress: ["WordPress", "cms", false], drupal: ["Drupal", "cms", false], joomla: ["Joomla", "cms", false],
  silverstripe: ["Silverstripe CMS", "cms", false], ghost: ["Ghost", "cms", false], "craft-cms": ["Craft CMS", "cms", false],
  typo3: ["TYPO3", "cms", false], "concrete-cms": ["Concrete CMS", "cms", false], umbraco: ["Umbraco", "cms", false],
  hubspot: ["HubSpot CMS", "cms", true], "wordpress-com": ["WordPress.com", "builder", true],
  squarespace: ["Squarespace", "builder", true], wix: ["Wix", "builder", true], webflow: ["Webflow", "builder", true],
  weebly: ["Weebly", "builder", true], rocketspark: ["Rocketspark", "builder", true],
  "godaddy-builder": ["GoDaddy Website Builder", "builder", true], shopify: ["Shopify", "shop", true],

  elementor: ["Elementor", "plugin", false], woocommerce: ["WooCommerce", "plugin", false], yoast: ["Yoast SEO", "plugin", false],
  "contact-form-7": ["Contact Form 7", "plugin", false], gravityforms: ["Gravity Forms", "plugin", false], wpforms: ["WPForms", "plugin", false],
  "slider-revolution": ["Slider Revolution", "plugin", false], "wp-rocket": ["WP Rocket", "plugin", false], jetpack: ["Jetpack", "plugin", false],
  "rank-math": ["Rank Math SEO", "plugin", false], givewp: ["GiveWP", "plugin", false], "events-calendar": ["The Events Calendar", "plugin", false],
  wpbakery: ["WPBakery Page Builder", "plugin", false], wpml: ["WPML", "plugin", false], "site-kit": ["Site Kit by Google", "plugin", false],
  "litespeed-cache": ["LiteSpeed Cache", "plugin", false], aioseo: ["All in One SEO", "plugin", false],
  divi: ["Divi", "theme", false], astra: ["Astra", "theme", false], avada: ["Avada", "theme", false],
  generatepress: ["GeneratePress", "theme", false], oceanwp: ["OceanWP", "theme", false], kadence: ["Kadence", "theme", false],

  nextjs: ["Next.js", "framework", false], nuxt: ["Nuxt", "framework", false], gatsby: ["Gatsby", "framework", false],
  astro: ["Astro", "framework", false], hugo: ["Hugo", "framework", false], jekyll: ["Jekyll", "framework", false],
  react: ["React", "library", false], vue: ["Vue", "library", false], angular: ["Angular", "library", false], angularjs: ["AngularJS", "library", false],
  jquery: ["jQuery", "library", false], "jquery-ui": ["jQuery UI", "library", false], "jquery-migrate": ["jQuery Migrate", "library", false],
  bootstrap: ["Bootstrap", "library", false], "font-awesome": ["Font Awesome", "library", false], swiper: ["Swiper", "library", false],
  slick: ["Slick", "library", false], lodash: ["Lodash", "library", false], moment: ["Moment.js", "library", false], modernizr: ["Modernizr", "library", false],

  php: ["PHP", "language", false], "aspnet": ["ASP.NET", "language", false],
  nginx: ["nginx", "server", false], openresty: ["OpenResty", "server", false], apache: ["Apache HTTP Server", "server", false],
  iis: ["Microsoft IIS", "server", false], litespeed: ["LiteSpeed", "server", false], openssl: ["OpenSSL", "server", false],

  "wp-engine": ["WP Engine", "hosting", true], kinsta: ["Kinsta", "hosting", true], pantheon: ["Pantheon", "hosting", true],
  netlify: ["Netlify", "hosting", true], vercel: ["Vercel", "hosting", true], "github-pages": ["GitHub Pages", "hosting", true],
  cloudflare: ["Cloudflare", "cdn", true], fastly: ["Fastly", "cdn", true], cloudfront: ["Amazon CloudFront", "cdn", true], akamai: ["Akamai", "cdn", true],

  "google-workspace": ["Google Workspace", "email", true], "microsoft-365": ["Microsoft 365", "email", true], "zoho-mail": ["Zoho Mail", "email", true],
  fastmail: ["Fastmail", "email", true], "proton-mail": ["Proton Mail", "email", true], "icloud-mail": ["iCloud Mail", "email", true],
  mimecast: ["Mimecast", "email", true], smx: ["SMX", "email", true],

  "cloudflare-dns": ["Cloudflare DNS", "dns", true], "route-53": ["Amazon Route 53", "dns", true], "azure-dns": ["Azure DNS", "dns", true],
  "godaddy-dns": ["GoDaddy DNS", "dns", true], "digitalocean-dns": ["DigitalOcean DNS", "dns", true], "wix-dns": ["Wix DNS", "dns", true],
  "vercel-dns": ["Vercel DNS", "dns", true], "nsone-dns": ["NS1 DNS", "dns", true], "sitehost-dns": ["SiteHost DNS", "dns", true],
  "metaname-dns": ["Metaname DNS", "dns", true], "voyager-dns": ["Voyager DNS", "dns", true],

  "google-analytics": ["Google Analytics", "analytics", true], "google-tag-manager": ["Google Tag Manager", "analytics", true],
  "meta-pixel": ["Meta Pixel", "analytics", true],
} as const satisfies Record<string, readonly [string, SoftwareKind, boolean]>;

export type ProductId = keyof typeof PRODUCTS;

/** Every version is captured by hand-anchored patterns against one short attribute, so none can run away. */
export const GENERATORS: [RegExp, ProductId][] = [
  [/^WordPress\.com$/i, "wordpress-com"], [/^WordPress(?: (\S+))?$/i, "wordpress"],
  [/^Drupal (\d+) \(https?:\/\/(?:www\.)?drupal\.org\)/i, "drupal"], [/^Joomla!/i, "joomla"],
  [/^Silverstripe(?: CMS)?(?: (\d\S*))?(?: - https?:\S+)?$/i, "silverstripe"], [/^Ghost(?: (\d\S*))?$/i, "ghost"],
  [/^TYPO3\b/i, "typo3"], [/^concrete(?:5| CMS)(?: - (\d\S*))?/i, "concrete-cms"],
  [/^HubSpot$/i, "hubspot"], [/^Wix\.com Website Builder/i, "wix"], [/^Webflow$/i, "webflow"],
  [/Go Daddy Website Builder/i, "godaddy-builder"],
  [/^Elementor (\d[^\s;]*)/i, "elementor"], [/^WooCommerce (\S+)/i, "woocommerce"], [/^WP Rocket (\S+)/i, "wp-rocket"],
  [/^Powered by Slider Revolution (\d\S*)/i, "slider-revolution"], [/^WPML ver:(\d[^\s;]*)/i, "wpml"],
  [/^Site Kit by Google(?: (\S+))?/i, "site-kit"], [/^All in One SEO \(AIOSEO\) (\S+)/i, "aioseo"], [/^Divi(?: v\.(\S+))?$/i, "divi"],
  [/^Gatsby (\S+)/i, "gatsby"], [/^Astro v(\S+)/i, "astro"], [/^Hugo (\S+)/i, "hugo"], [/^Jekyll v(\S+)/i, "jekyll"],
];

/** Folder names under /wp-content/plugins/ and /wp-content/themes/. */
export const PLUGINS: Record<string, ProductId> = {
  elementor: "elementor", "elementor-pro": "elementor", woocommerce: "woocommerce", "wordpress-seo": "yoast", "contact-form-7": "contact-form-7",
  gravityforms: "gravityforms", wpforms: "wpforms", "wpforms-lite": "wpforms", revslider: "slider-revolution", "wp-rocket": "wp-rocket",
  jetpack: "jetpack", "seo-by-rank-math": "rank-math", give: "givewp", "the-events-calendar": "events-calendar", js_composer: "wpbakery",
  "sitepress-multilingual-cms": "wpml", "google-site-kit": "site-kit", "litespeed-cache": "litespeed-cache", "all-in-one-seo-pack": "aioseo",
};
export const THEMES: Record<string, ProductId> = {
  divi: "divi", astra: "astra", avada: "avada", generatepress: "generatepress", oceanwp: "oceanwp", kadence: "kadence",
};

/** id, file names, folder or package names that a version number can follow. */
export const LIBRARIES: [ProductId, string, string[]][] = [
  ["jquery", "jquery", ["jquery"]],
  ["jquery-ui", "jquery[-.]ui", ["jqueryui", "jquery-ui", "jquery-ui-dist", "ui"]],
  ["jquery-migrate", "jquery-migrate", ["jquery-migrate"]],
  ["bootstrap", "bootstrap", ["bootstrap", "twitter-bootstrap"]],
  ["font-awesome", "font-?awesome", ["font-awesome", "fontawesome-free"]],
  ["react", "react(?:-dom)?", ["react", "react-dom"]],
  ["vue", "vue", ["vue"]],
  ["angularjs", "angular", ["angularjs", "angular.js", "angular"]],
  ["swiper", "swiper", ["swiper", "Swiper"]],
  ["slick", "slick", ["slick-carousel"]],
  ["lodash", "lodash", ["lodash", "lodash.js"]],
  ["moment", "moment(?:-with-locales)?", ["moment", "moment.js"]],
  ["modernizr", "modernizr", ["modernizr"]],
];

/** Addresses each platform serves its own scripts and styles from. Only counted when the page loads one. */
export const PLATFORM_HOSTS: [string, ProductId][] = [
  ["assets.squarespace.com", "squarespace"], ["static1.squarespace.com", "squarespace"], ["definitions.sqspcdn.com", "squarespace"],
  ["static.parastorage.com", "wix"], ["editmysite.com", "weebly"], ["cdn.rocketspark.com", "rocketspark"], ["rs-cdn.com", "rocketspark"],
  ["cdn.prod.website-files.com", "webflow"],
];

export const CNAMES: [string, ProductId][] = [
  ["ext-cust.squarespace.com", "squarespace"], ["shops.myshopify.com", "shopify"], ["proxy-ssl.webflow.com", "webflow"], ["cdn.webflow.com", "webflow"],
  ["wixdns.net", "wix"], ["github.io", "github-pages"], ["netlify.app", "netlify"], ["vercel-dns.com", "vercel"],
  ["wpengine.com", "wp-engine"], ["cloudfront.net", "cloudfront"],
];

export const MAIL: [string, ProductId][] = [
  ["smtp.google.com", "google-workspace"], ["aspmx.l.google.com", "google-workspace"], ["googlemail.com", "google-workspace"],
  ["mail.protection.outlook.com", "microsoft-365"], ["mx.microsoft", "microsoft-365"],
  ["zoho.com", "zoho-mail"], ["zoho.eu", "zoho-mail"], ["zoho.com.au", "zoho-mail"], ["messagingengine.com", "fastmail"],
  ["protonmail.ch", "proton-mail"], ["mail.icloud.com", "icloud-mail"], ["mimecast.com", "mimecast"], ["securemx.biz", "smx"],
];

export const NAMESERVERS: [RegExp, ProductId][] = [
  [/\.ns\.cloudflare\.com$/, "cloudflare-dns"], [/\.awsdns-\d+\.(?:com|net|org|co\.uk)$/, "route-53"], [/\.azure-dns\.(?:com|net|org|info)$/, "azure-dns"],
  [/\.domaincontrol\.com$/, "godaddy-dns"], [/\.digitalocean\.com$/, "digitalocean-dns"], [/\.wixdns\.net$/, "wix-dns"],
  [/\.vercel-dns\.com$/, "vercel-dns"], [/\.nsone\.net$/, "nsone-dns"], [/\.sitehost\.co\.nz$/, "sitehost-dns"],
  [/\.metaname\.net$/, "metaname-dns"], [/\.vygr\.net$/, "voyager-dns"],
];
