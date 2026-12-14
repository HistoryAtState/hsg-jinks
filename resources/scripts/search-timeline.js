// The search page's timelines (srch:timeline).
//
// Loading: the counts come with the page, as JSON next to the timeline
// (srch:timeline), counted while the search ran: no second request, and
// nothing that depends on the search still being cached on the server that
// answers. pb-timeline only takes data from its own loader, a pb-fetch, so
// the counts are put where that loader leaves a response, and pb-timeline's
// response handler draws them (pb-components 3.0.0-next-4.24, like the
// other overrides here).
//
// Selecting: a date or range picked on a timeline searches again within the
// picked bins (the timeline parameter), cleared with its X among the
// applied filters.
// Everything else about the search is kept.
(function () {
    async function load(timeline, counts) {
        await customElements.whenDefined("pb-timeline");
        await timeline.updateComplete;
        withUnit(timeline);
        touch(timeline);
        const loader = timeline.shadowRoot && timeline.shadowRoot.getElementById("loadData");
        if (!loader) {
            return;
        }
        loader.lastResponse = counts;
        await timeline._handleResponse();
    }

    // The counts for a timeline, by date: {} when they're missing or unreadable.
    function countsFor(details) {
        const script = details.querySelector("script.hsg-timeline__data");
        try {
            return script ? JSON.parse(script.textContent) : {};
        } catch (e) {
            return {};
        }
    }

    // The number of decades from the first year in the counts to the last.
    function decades(counts) {
        const years = Object.keys(counts).map((date) => parseInt(date, 10)).filter((year) => !isNaN(year));
        if (!years.length) {
            return 0;
        }
        const decade = (year) => Math.floor(year / 10);
        return decade(Math.max(...years)) - decade(Math.min(...years)) + 1;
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
    // pan-y on pb-timeline, hsg-theme.css). The listeners are on the
    // pb-timeline element, which the touches reach from its shadow DOM:
    // iOS may not send touches to listeners on a shadow root. iOS cancels a sideways drag for
    // a gesture of its own unless the page claims it: so from its first
    // move a mostly sideways touch is claimed (preventDefault, which needs
    // a listener that isn't passive), and a cancelled drag still picks the
    // bars it crossed.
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

        timeline.addEventListener("touchstart", (event) => {
            const t = event.touches[0];
            const bin = event.touches.length === 1
                && event.composedPath().find((element) => element.classList && element.classList.contains("bin-container"));
            start = bin ? { x: t.clientX, y: t.clientY, bin } : null;
            dragging = false;
        }, { passive: true });

        timeline.addEventListener("touchmove", (event) => {
            if (!start) {
                return;
            }
            const t = event.touches[0];
            const dx = Math.abs(t.clientX - start.x);
            const dy = Math.abs(t.clientY - start.y);
            if (event.cancelable && (dragging || dx >= dy)) {
                event.preventDefault();
            }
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
        }, { passive: false });

        timeline.addEventListener("touchend", (event) => {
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

        timeline.addEventListener("touchcancel", () => {
            if (start && dragging) {
                mouse(document, "mouseup", start.x, start.y);
            }
            start = null;
            dragging = false;
        });
    }

    // Searches again within the picked bins, sent as the timeline
    // parameter: the bin (a year, month or day), or the first and last of a
    // run of bins as an ISO 8601 interval (1959/1960, 1962-10/1963-02), since
    // a pick is always one bar or a run of them. The search
    // turns into a drill-down on the date facet, so the results are exactly
    // the hits the bars counted. The form's start and end dates are left as
    // they are.
    function search(dates) {
        const url = new URL(window.location.href);
        url.searchParams.delete("start");
        url.searchParams.delete("timeline");
        if (dates.length) {
            const sorted = [...dates].sort();
            const first = sorted[0];
            const last = sorted[sorted.length - 1];
            url.searchParams.set("timeline", first === last ? first : `${first}/${last}`);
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

    // The timeline is a disclosure (srch:timeline). It opens from the USWDS
    // tablet breakpoint up and stays closed on phones. It loads its data
    // once it is first open, so a closed one costs no request.
    const tablet = window.matchMedia("(min-width: 40em)");

    // pb-timeline labels its yearly scales only at round years: the 1-year
    // scale every 10 years, the 5-year scale every 50 and the 10-year scale
    // every 100. A span that crosses none, such as 1955-1985 in 5-year bars
    // on a phone, got no tick and no band at all. Its monthly scale names
    // the year only over a January, so April to September 1986 showed no
    // year. Where a scale's bins have no band, the first bin gets one: the
    // whole span ("1955–1989") or the year; and a
    // yearly scale with no tick gets the first bin's year as its tick.
    //
    // A single bar: pb-timeline hides its bars when it has one bin or fewer
    // (its .wrapper.empty), so a search whose dated hits all fall on one day
    // drew nothing. That bar is padded with three empty bars of the same
    // scale on each side, and named in full ("April 29, 1986"). The padding
    // bars can't be picked: they hold no results. With no dated hit at all,
    // the timeline says so instead.
    const DAY = 86400000;
    const fullDate = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
    const monthYear = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", timeZone: "UTC" });
    const iso = (date) => date.toISOString().slice(0, 10);

    function padSingle(bin, scope) {
        const date = new Date(`${bin.dateStr}T00:00:00Z`);
        const step = (n) => {
            const d = new Date(date);
            if (scope === "D") {
                d.setTime(d.getTime() + n * DAY);
            } else if (scope === "M") {
                d.setUTCMonth(d.getUTCMonth() + n);
            } else {
                d.setUTCFullYear(d.getUTCFullYear() + n * ({ "5Y": 5, "10Y": 10 }[scope] || 1));
            }
            return d;
        };
        const label = (d) => scope === "D" ? fullDate.format(d) : scope === "M" ? monthYear.format(d) : String(d.getUTCFullYear());
        const category = (d) => scope === "D" ? iso(d) : scope === "M" ? iso(d).slice(0, 7) : String(d.getUTCFullYear());
        const pads = [];
        const data = [];
        for (let n = -3; n <= 3; n++) {
            if (n === 0) {
                data.push(Object.assign(bin, { title: label(date), seperator: true }));
                continue;
            }
            const d = step(n);
            const cat = category(d);
            pads.push(cat);
            data.push({
                dateStr: iso(d), category: cat, value: 0, info: [], tooltip: label(d),
                selectionStart: label(d), selectionEnd: label(d),
            });
        }
        return { data, pads };
    }

    function noDates(timeline) {
        const details = timeline.closest("details.hsg-timeline");
        if (details && !details.querySelector(".hsg-timeline-empty")) {
            const note = document.createElement("p");
            note.className = "hsg-timeline-empty";
            note.textContent = "No timeline: none of these results has a date.";
            // hsg-theme.css gives pb-timeline a display, which [hidden] loses to
            timeline.style.display = "none";
            details.querySelector(".hsg-timeline__hint")?.replaceWith(note);
        }
    }

    function labelSpan(timeline) {
        const setData = timeline.setData;
        const pads = new Set();
        // a padding bar takes no pick: stop the mousedown before it reaches
        // the bar's own handler. Capture on the shadow root runs first, and
        // sees the made-up mouse events of touch() too.
        let guarded = false;
        const guard = (root) => {
            if (guarded || !root) {
                return;
            }
            guarded = true;
            root.addEventListener("mousedown", (event) => {
                const bin = event.composedPath().find((node) => node.classList && node.classList.contains("bin-container"));
                if (bin && pads.has(bin.dataset.category)) {
                    event.stopPropagation();
                    event.preventDefault();
                }
            }, true);
        };
        // No dates at all: pb-timeline's response handler throws picking a
        // scale for no dates, before setData. Its template binds the handler
        // at first render, which comes after this (labelSpan runs as the
        // element is inserted).
        const handleResponse = timeline._handleResponse;
        timeline._handleResponse = async function (...args) {
            await this.updateComplete;
            const data = this.shadowRoot && this.shadowRoot.getElementById("loadData")?.lastResponse;
            if (!data || Object.keys(data).length === 0) {
                noDates(timeline);
                return;
            }
            return handleResponse.apply(this, args);
        };
        timeline.setData = function (dataObj) {
            guard(this.shadowRoot);
            const scope = dataObj && dataObj.scope;
            const bins = (dataObj && dataObj.data || []).filter((bin) => bin.category !== "?");
            pads.clear();
            if (bins.length === 0) {
                // pb-timeline's own setData fails on no bins at all
                noDates(timeline);
                return Promise.resolve();
            }
            if (bins.length === 1 && dataObj.data.length === 1) {
                const padded = padSingle(bins[0], scope);
                padded.pads.forEach((category) => pads.add(category));
                return setData.call(this, Object.assign({}, dataObj, { data: padded.data }));
            }
            const size = { "Y": 1, "5Y": 5, "10Y": 10 }[scope];
            if (bins.length && (size || scope === "M") && !bins.some((bin) => bin.title)) {
                const first = bins[0];
                if (size) {
                    const last = Number(bins[bins.length - 1].category) + size - 1;
                    first.title = `${first.category}–${last}`;
                    if (!bins.some((bin) => bin.binTitle)) {
                        first.binTitle = String(first.category);
                    }
                } else {
                    first.title = String(first.category).slice(0, 4);
                }
                first.seperator = true;
            } else if (scope === "M" && !bins[0].title) {
                // the first, partial year gets its label too,
                // when there is room for it before the next year's
                const next = bins.findIndex((bin) => bin.title);
                if (next === -1 || next >= 3) {
                    bins[0].title = String(bins[0].category).slice(0, 4);
                }
            }
            closeUp(dataObj.data);
            return setData.call(this, dataObj);
        };
    }

    // Ranges as "1800–1849", an en dash with no spaces, not pb-timeline's
    // "1800 - 1849": its yearly bars' labels and tooltips (made in its
    // search-result-service), the "Showing:" range (its label getter) and
    // the tooltip of a dragged pick (_showtooltipSelection).
    const RANGE = /\s+[-–]\s+/g;
    const close = (text) => typeof text === "string" ? text.replace(RANGE, "–") : text;
    function closeUp(bins) {
        (bins || []).forEach((bin) => {
            bin.title = close(bin.title);
            bin.binTitle = close(bin.binTitle);
            bin.tooltip = close(bin.tooltip);
        });
    }
    function closeRanges(timeline) {
        Object.defineProperty(timeline, "label", {
            configurable: true,
            get() {
                const data = this.dataObj && this.dataObj.data;
                if (!data || data.length === 0) {
                    return "";
                }
                if (data.length === 1) {
                    return data[0].category;
                }
                return `${data[0].selectionStart}–${data[data.length - 1].selectionEnd}`;
            },
        });
        const show = timeline._showtooltipSelection;
        timeline._showtooltipSelection = function (...args) {
            const result = show.apply(this, args);
            const text = this.tooltip && this.tooltip.querySelector(".tooltip-text strong");
            if (text) {
                text.textContent = close(text.textContent);
            }
            return result;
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
                        const counts = countsFor(details);
                        // On a phone, fewer and so wider bars: they fit the
                        // screen and take a finger. pb-timeline picks the
                        // finest scale with at most this many bars, and
                        // draws nothing when even its coarsest, decades,
                        // needs more: a search with one stray early date,
                        // such as START's 1697, spans 30 decades. So the
                        // limit is raised to the decades the counts span.
                        const most = Math.max(tablet.matches ? 60 : 24, decades(counts));
                        timeline.setAttribute("max-interval", String(most));
                        labelSpan(timeline);
                        closeRanges(timeline);
                        load(timeline, counts);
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
    // The timeline has no reset button (srch:timeline): a pick is cleared
    // with its X among the applied filters (srch:applied-filters).

    // The dates picked on the timeline narrow the search's own results, so
    // they and the form's start and end dates go together. Applying new
    // start or end dates replaces them, though: the bars were drawn for the
    // old ones.
    document.addEventListener("formdata", (event) => {
        if (event.target.id !== "hsg-search" || !event.formData.has("timeline")) {
            return;
        }
        const now = new URLSearchParams(window.location.search);
        const changed = ["start-date", "end-date", "start-time", "end-time"]
            .some((name) => (event.formData.get(name) || "") !== (now.get(name) || ""));
        if (changed) {
            event.formData.delete("timeline");
        }
    });

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", start);
    } else {
        start();
    }
})();
