import Image from "next/image";
import type { BlogPost } from "./content";

/**
 * One blog card: the whole card is a single `<a class="group">` (image, title,
 * tag, excerpt). All hover behavior is CSS-only via `group-hover:` /
 * `hover:` (Tailwind gates them behind `@media (hover: hover)`), so this is a
 * Server Component.
 *
 * Source quirks kept on purpose:
 *  - `tablet:line-clamp-2` on the excerpt is inert (`tablet:block` is emitted
 *    after it and wins), so the excerpt renders in full. Do not "fix" it.
 *  - `tablet:text-headline-3` on the h3 duplicates `text-headline-3`.
 *  - `sizes` is verbatim so next/image requests the same (soft) srcset width.
 *
 * Deviation: `font-light` on the h3 is `font-normal` here — TWK Everett has
 * no 300 face (paints Regular 400), Space Grotesk does, so 400 matches.
 */
export function PostCard({ post }: { post: BlogPost }) {
  return (
    <a
      className="group flex flex-col overflow-hidden rounded-[6px] border border-[color:var(--pl-border)] bg-[var(--blog-card)] transition-colors hover:border-border-strong"
      href={post.href}
    >
      <div className="relative aspect-[2/1] w-full shrink-0 overflow-hidden border-b border-[color:var(--pl-border)] bg-[var(--blog-cover)] tablet:aspect-[8/5]">
        <Image
          alt=""
          src={post.image}
          fill
          sizes="(max-width: 800px) 100vw, (max-width: 1024px) 50vw, 360px"
          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-4 tablet:p-5">
        <h3 className="line-clamp-2 text-headline-3 font-normal text-fg transition-colors group-hover:text-green tablet:text-headline-3">
          {post.title}
        </h3>
        <p className="mt-2 font-mono text-label-mono uppercase text-fg-muted">
          {post.tag}
        </p>
        <p className="mt-4 hidden text-body text-fg-secondary tablet:line-clamp-2 tablet:block">
          {post.excerpt}
        </p>
      </div>
    </a>
  );
}
