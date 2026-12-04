/** Public site origin: an explicit setting, then the production domain, then local dev. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? "https://tailkit.site" : "http://localhost:3000");
