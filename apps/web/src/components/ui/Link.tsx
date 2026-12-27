import NextLink from "next/link";
import { forwardRef, type ComponentProps } from "react";

/**
 * next/link with prefetching off by default. Next.js preloads every linked
 * page as it scrolls into view, so one dashboard load used to fetch about 17
 * other pages, and a scraper walking the site multiplied its requests the same
 * way. Pages now load when clicked; pass prefetch to opt a link back in.
 */
const Link = forwardRef<HTMLAnchorElement, ComponentProps<typeof NextLink>>(function Link(
  { prefetch = false, ...props },
  ref,
) {
  return <NextLink ref={ref} prefetch={prefetch} {...props} />;
});

export default Link;
