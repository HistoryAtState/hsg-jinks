// Publish the sticky page header's height as --hsg-page-header-height on
// :root, so scroll-padding-top (hsg-theme.css) can land in-page anchor
// targets, like footnotes and their backlinks, below the header instead of
// under it. The header's height changes with the breakpoint and the banner's
// expanded state, so it is measured rather than hard-coded.
//
// A classic script at the end of <body> (base10's script.custom), after the
// header it reads; it runs before the browser scrolls to a URL fragment.
"use strict";

{
    const header = document.querySelector(".sticky-layout > .page-header");

    if (header) {
        const root = document.documentElement;
        const publish = () => {
            root.style.setProperty(
                "--hsg-page-header-height",
                `${header.getBoundingClientRect().height}px`,
            );
        };

        publish();
        new ResizeObserver(publish).observe(header);
    }
}
