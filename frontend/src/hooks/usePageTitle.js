import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { resetPageMeta } from "../seo/meta.js";
import { canonicalFor, titleFor } from "../seo/site.js";

// Sets document.title, the <link rel="canonical"> tag and the site-wide description from the current route
// (see seo/site.js titleFor and canonicalFor). index.html ships no canonical tag, so this is the only one:
// Google reads it after running the page's JavaScript.
//
// A layout effect, so it runs before any page's own effects: a player page that already has its data
// (cached from an earlier visit) sets its own title and description in a normal effect, and this must not
// overwrite them afterwards with "Player | PuckPulse".
export default function usePageTitle() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    document.title = titleFor(pathname);
    let link = document.head.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.appendChild(link);
    }
    link.href = canonicalFor(pathname);
    resetPageMeta(link.href);
  }, [pathname]);
}
