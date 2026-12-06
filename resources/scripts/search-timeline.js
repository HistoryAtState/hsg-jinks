// The search page's timelines (srch:timeline).
//
// Loading: on pb-components 3.0.0-next-4, pb-timeline's `auto` attribute
// does nothing (pb-fetch, which replaced iron-ajax, doesn't implement it), so
// a timeline only loads its url when it receives pb-results-received on the
// channel it subscribes to. Each timeline subscribes to its own channel and
// this script sends it that event once the element is ready.
//
// Selecting: a date or range picked on a timeline searches again within the
// picked bins (the dates parameter), and resetting the timeline removes them.
// Everything else about the search is kept.
(function () {
    async function load(timeline) {
        const channel = timeline.getAttribute("subscribe");
        if (!channel) {
            return;
        }
        await customElements.whenDefined("pb-timeline");
        await timeline.updateComplete;
        withUnit(timeline);
        touch(timeline);
        document.dispatchEvent(new CustomEvent("pb-results-received", { detail: { key: channel } }));
    }

    // The counts in pb-timeline's tooltips, for a bar or a selection, with
    // their unit: "301 documents". pb-timeline formats both through its
    // _numberWithCommas (pb-components 3.0.0-next-4.24), and only them.
    function withUnit(timeline) {
        const format = new Intl.NumberFormat("en-US");
        timeline._numberWithCommas = (value) => {
            const n = Number(value);
            return `${format.format(n)} ${n === 1 ? "document" : "documents"}`;
        };
    }

    // Picking on a touch screen. pb-timeline picks on mousedown on a bar
    // and mouseup anywhere, and shows a bar's tooltip on mousemove. A tap
    // reaches it only as the mouse events the browser makes up afterwards,
    // and iOS Safari stops making them when the first one (mousemove)
    // changes the page, as the tooltip does: the tap shows the tooltip and
    // never picks. So a tap, or a sideways drag across several bars, is
    // turned into pb-timeline's own mouse events here, and the made-up ones
    // are cancelled. A vertical swipe still scrolls the page (touch-action:
    // pan-y on pb-timeline, hsg-theme.css).
    function touch(timeline) {
        const root = timeline.shadowRoot;
        if (!root) {
            return;
        }
        const TAP = 10;
        let start = null;
        let dragging = false;
        const binAt = (x, y) => {
            const element = root.elementFromPoint ? root.elementFromPoint(x, y) : null;
            return element && element.closest ? element.closest(".bin-container") : null;
        };
        const mouse = (target, type, x, y) =>
            target.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, view: window }));

        root.addEventListener("touchstart", (event) => {
            const t = event.touches[0];
            const bin = event.touches.length === 1
                && event.composedPath().find((element) => element.classList && element.classList.contains("bin-container"));
            start = bin ? { x: t.clientX, y: t.clientY, bin } : null;
            dragging = false;
        }, { passive: true });

        root.addEventListener("touchmove", (event) => {
            if (!start) {
                return;
            }
            const t = event.touches[0];
            const dx = Math.abs(t.clientX - start.x);
            const dy = Math.abs(t.clientY - start.y);
            if (!dragging) {
                if (dx < TAP || dx < dy) {
                    // a vertical swipe scrolls, and picks nothing
                    if (dy >= TAP) {
                        start = null;
                    }
                    return;
                }
                dragging = true;
                mouse(start.bin, "mousedown", start.x, start.y);
            }
            const bin = binAt(t.clientX, t.clientY);
            if (bin) {
                mouse(bin, "mousemove", t.clientX, t.clientY);
            }
        }, { passive: true });

        root.addEventListener("touchend", (event) => {
            if (!start) {
                return;
            }
            // no made-up mouse events after this touch: they would pick twice
            event.preventDefault();
            if (!dragging) {
                mouse(start.bin, "mousedown", start.x, start.y);
            }
            mouse(document, "mouseup", start.x, start.y);
            start = null;
            dragging = false;
        });

        root.addEventListener("touchcancel", () => {
            start = null;
            dragging = false;
        });
    }

    // Searches again within the picked bins, sent as the dates parameter
    // the jinks timeline profile uses: ";"-separated years, months or days,
    // which the search turns into a drill-down on the date facet, so the
    // results are exactly the hits the bars counted. The form's start and
    // end dates are left as they are.
    function search(dates) {
        const url = new URL(window.location.href);
        url.searchParams.delete("start");
        url.searchParams.delete("dates");
        if (dates.length) {
            url.searchParams.set("dates", dates.join(";"));
        }
        window.location.assign(url.toString());
    }

    // A 5- or 10-year bin is named by its first year; the facet has years.
    function expand(categories, scope) {
        const n = scope === "5Y" ? 5 : scope === "10Y" ? 10 : 1;
        return categories.flatMap((category) => {
            const year = parseInt(category, 10);
            return n === 1 ? [String(category)] : Array.from({ length: n }, (_, i) => String(year + i));
        });
    }

    // Each timeline is a disclosure (srch:timeline). The results one opens
    // from the USWDS tablet breakpoint up and stays closed on phones; the
    // semantic one stays closed. A timeline loads its data once it is first
    // open, so a closed one costs no request.
    const tablet = window.matchMedia("(min-width: 40em)");

    // pb-timeline labels its yearly scales only at round years: the 1-year
    // scale every 10 years, the 5-year scale every 50 and the 10-year scale
    // every 100. A span that crosses none, such as 1955-1985 in 5-year bars
    // on a phone, got no tick and no band at all. Its monthly scale names
    // the year only over a January, so April to September 1986 showed no
    // year. Where a scale's bins have no band, the first bin gets one: the
    // whole span ("1955 - 1989", pb-timeline's own form) or the year; and a
    // yearly scale with no tick gets the first bin's year as its tick.
    function labelSpan(timeline) {
        const setData = timeline.setData;
        timeline.setData = function (dataObj) {
            const scope = dataObj && dataObj.scope;
            const bins = (dataObj && dataObj.data || []).filter((bin) => bin.category !== "?");
            const size = { "Y": 1, "5Y": 5, "10Y": 10 }[scope];
            if (bins.length && (size || scope === "M") && !bins.some((bin) => bin.title)) {
                const first = bins[0];
                if (size) {
                    const last = Number(bins[bins.length - 1].category) + size - 1;
                    first.title = `${first.category} - ${last}`;
                    if (!bins.some((bin) => bin.binTitle)) {
                        first.binTitle = String(first.category);
                    }
                } else {
                    first.title = String(first.category).slice(0, 4);
                }
                first.seperator = true;
            }
            return setData.call(this, dataObj);
        };
    }

    function start() {
        document.querySelectorAll("details.hsg-timeline").forEach((details) => {
            const template = details.querySelector("template.hsg-timeline__template");
            if (!template) {
                return;
            }
            // The timeline is only inserted then: one never loaded throws on
            // every mouseup in the page, a pick on another timeline included.
            const loadOnce = () => {
                if (details.open && template.isConnected) {
                    template.replaceWith(template.content.cloneNode(true));
                    const timeline = details.querySelector("pb-timeline[subscribe]");
                    if (timeline) {
                        // On a phone, fewer and so wider bars: they fit the
                        // screen and take a finger. pb-timeline picks the
                        // finest scale with at most this many bars.
                        if (!tablet.matches) {
                            timeline.setAttribute("max-interval", "24");
                        }
                        labelSpan(timeline);
                        load(timeline);
                    }
                }
            };
            details.addEventListener("toggle", loadOnce);
            if (details.dataset.openFrom === "tablet" && tablet.matches) {
                details.open = true;
            }
            loadOnce();
        });
    }

    const picked = (event) => {
        const categories = event.detail.categories || [];
        if (categories.length) {
            search(expand(categories, event.detail.scope));
        }
    };
    document.addEventListener("pb-timeline-daterange-changed", picked);
    document.addEventListener("pb-timeline-date-changed", picked);
    document.addEventListener("pb-timeline-reset-selection", () => search([]));

    // The dates picked on the timeline narrow the search's own results, so
    // they and the form's start and end dates go together. Applying new
    // start or end dates replaces them, though: the bars were drawn for the
    // old ones.
    document.addEventListener("formdata", (event) => {
        if (event.target.id !== "hsg-search" || !event.formData.has("dates")) {
            return;
        }
        const now = new URLSearchParams(window.location.search);
        const changed = ["start-date", "end-date", "start-time", "end-time"]
            .some((name) => (event.formData.get(name) || "") !== (now.get(name) || ""));
        if (changed) {
            event.formData.delete("dates");
        }
    });

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", start);
    } else {
        start();
    }
})();
