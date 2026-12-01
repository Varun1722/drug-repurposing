import type { Metadata } from "next";
import { Nav } from "@/components/sections/nav";
import { SiteFooter } from "@/components/sections/footer";
import {
  BLOG_PAGE,
  BlogHero,
  BlogListing,
} from "@/components/sections/blog-page";

export const metadata: Metadata = {
  title: BLOG_PAGE.meta.title,
  description: BLOG_PAGE.meta.description,
  openGraph: {
    title: BLOG_PAGE.meta.title,
    description: BLOG_PAGE.meta.ogDescription,
  },
  twitter: {
    card: "summary_large_image",
  },
};

/**
 * `/blog` — docs/specs/blog-page.spec.md. Shell is the source's own: a
 * `flex min-h-screen flex-col` `<main>` (NOT the homepage's `flex-1 …
 * overflow-x-clip`) so `SiteFooter`'s `mt-auto` pins it to the bottom on
 * short pages. The fixed nav is out of flow, which is why the hero carries
 * `mt-[50px]`. Only `SiteFooter` is used — `Footer` would add the homepage's
 * two CTAs.
 */
export default function BlogPage() {
  return (
    <main className="flex min-h-screen w-full flex-col">
      <Nav />
      <div className="flex-1">
        <BlogHero />
        <BlogListing />
      </div>
      {/* Live /blog footer has no favicon-credit link; the homepage keeps it. */}
      <SiteFooter showAttribution={false} />
    </main>
  );
}
