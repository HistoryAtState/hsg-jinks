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
        document.dispatchEvent(new CustomEvent("pb-results-received", { detail: { key: channel } }));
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

    function start() {
        document.querySelectorAll(".hsg-timeline pb-timeline[subscribe]").forEach(load);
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
