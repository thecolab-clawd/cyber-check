/** Everything about where data comes from. docs/sources.md explains the choices. */
export type SourceId = "endoflife" | "kev" | "ncsc" | "wordpress" | "drupal" | "joomla" | "php" | "github";

interface Source {
  name: string;
  /** Page a visitor can open to see the source. */
  url: string;
  /** Article links must start with one of these. Each ends in "/" or is a full page address. */
  links: readonly string[];
}

const KEV_PAGE = "https://www.cisa.gov/known-exploited-vulnerabilities-catalog";
export const kevLink = (cve: string) => `${KEV_PAGE}?search_api_fulltext=${cve}`;

export const SOURCES: Record<SourceId, Source> = {
  ncsc: { name: "NCSC New Zealand", url: "https://www.ncsc.govt.nz/alerts/", links: ["https://www.ncsc.govt.nz/alerts/"] },
  kev: {
    name: "CISA known exploited list",
    url: KEV_PAGE,
    links: [
      `${KEV_PAGE}?search_api_fulltext=CVE-`, "https://www.drupal.org/sa-", "https://wordpress.org/news/",
      "https://httpd.apache.org/security/", "https://msrc.microsoft.com/update-guide/",
    ],
  },
  wordpress: { name: "WordPress.org", url: "https://wordpress.org/news/category/security/", links: ["https://wordpress.org/news/"] },
  drupal: {
    name: "Drupal security team",
    url: "https://www.drupal.org/security",
    links: ["https://www.drupal.org/", "https://classic.drupal.org/"],
  },
  joomla: {
    name: "Joomla security centre",
    url: "https://developer.joomla.org/security-centre.html",
    links: ["https://developer.joomla.org/security-centre/"],
  },
  php: { name: "PHP.net", url: "https://www.php.net/releases/", links: ["https://www.php.net/ChangeLog-8.php"] },
  github: { name: "GitHub Advisory Database", url: "https://github.com/advisories", links: ["https://github.com/advisories/"] },
  endoflife: { name: "endoflife.date", url: "https://endoflife.date/", links: [] },
};

/** Our product id to its name on endoflife.date. The rest of our ids have no page there. */
export const LIFECYCLES: Record<string, string> = {
  wordpress: "wordpress", drupal: "drupal", joomla: "joomla", silverstripe: "silverstripe", php: "php",
  nginx: "nginx", apache: "apache-http-server", openssl: "openssl", jquery: "jquery", "jquery-ui": "jquery-ui",
  bootstrap: "bootstrap", nextjs: "nextjs", nuxt: "nuxt", angular: "angular", vue: "vue", react: "react",
};

export const PRODUCT_NAMES: Record<string, string> = {
  wordpress: "WordPress", woocommerce: "WooCommerce", elementor: "Elementor", drupal: "Drupal", joomla: "Joomla",
  silverstripe: "Silverstripe", php: "PHP", nginx: "nginx", apache: "Apache HTTP Server", iis: "Microsoft IIS",
  openssl: "OpenSSL", jquery: "jQuery", "jquery-ui": "jQuery UI", bootstrap: "Bootstrap", nextjs: "Next.js",
  nuxt: "Nuxt", angular: "Angular", vue: "Vue", react: "React", ghost: "Ghost",
  aspnet: "Microsoft .NET Framework (ASP.NET)", litespeed: "LiteSpeed",
};

const GITHUB = "https://api.github.com/advisories?type=reviewed&affects=";
export const FEED_URLS = {
  lifecycle: (name: string) => `https://endoflife.date/api/v1/products/${name}/`,
  kev: "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json",
  ncsc: "https://www.ncsc.govt.nz/alerts/",
  wordpress: "https://wordpress.org/news/category/security/feed/",
  drupal: "https://classic.drupal.org/security/rss.xml",
  joomla: "https://developer.joomla.org/security-centre.feed?type=rss",
  php: "https://www.php.net/releases/index.php?json&version=8&max=30",
  // Two requests, so the packages with many advisories don't crowd out the others.
  github: [
    `${GITHUB}jquery,jquery-ui,bootstrap,vue,react,@angular/core,silverstripe/framework,silverstripe/cms,silverstripe/admin,woocommerce/woocommerce&per_page=40`,
    `${GITHUB}next,nuxt,ghost&per_page=80`,
  ],
} as const;

/** GitHub "ecosystem:package" to our product id. */
export const PACKAGES: Record<string, string> = {
  "npm:jquery": "jquery", "npm:jquery-ui": "jquery-ui", "npm:bootstrap": "bootstrap", "npm:vue": "vue", "npm:react": "react",
  "npm:@angular/core": "angular", "npm:next": "nextjs", "npm:nuxt": "nuxt", "npm:ghost": "ghost",
  "composer:silverstripe/framework": "silverstripe", "composer:silverstripe/cms": "silverstripe",
  "composer:silverstripe/admin": "silverstripe", "composer:woocommerce/woocommerce": "woocommerce",
};

/** CISA "vendor|product", lower case, to our product id. Exact matches only: "Apache" alone covers hundreds of products. */
export const KEV_PRODUCTS: Record<string, string> = {
  "wordpress|core": "wordpress", "wordpress|wordpress core": "wordpress", "wordpress|wordpress": "wordpress",
  "woocommerce|woocommerce": "woocommerce", "automattic|woocommerce": "woocommerce", "elementor|elementor": "elementor",
  "drupal|core": "drupal", "drupal|drupal core": "drupal", "drupal|drupal": "drupal", "joomla!|joomla!": "joomla",
  "silverstripe|silverstripe": "silverstripe", "php group|php": "php", "php|php": "php",
  "f5|nginx": "nginx", "nginx|nginx": "nginx", "apache|http server": "apache",
  "microsoft|internet information services (iis)": "iis", "microsoft|internet information services": "iis",
  "openssl|openssl": "openssl", "jquery|jquery": "jquery", "vercel|next.js": "nextjs", "nuxt|nuxt": "nuxt",
  "ghost|ghost": "ghost", "microsoft|.net framework": "aspnet", "microsoft|asp.net": "aspnet",
};
