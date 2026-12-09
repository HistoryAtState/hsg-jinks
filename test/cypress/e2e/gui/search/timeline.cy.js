// The timelines above a Historical Documents search (srch:timeline): TEI
// Publisher's pb-timeline in a disclosure, drawn once open from the counts
// that come with the page (see resources/scripts/search-timeline.js);
// picking a bar narrows the results to its dates.
//
// baseUrl is http://localhost:8080/exist/apps/hsg-jinks (cypress.config.cjs).
// Override for a remapped host port, e.g.
// `cypress run --config baseUrl=http://localhost:8097/exist/apps/hsg-jinks`.

// The page with its timeline counts replaced: they come with the search
// page, as JSON next to the timeline (srch:timeline), so a test stubs the
// page rather than a request of their own.
const withCounts = (counts) =>
    cy.intercept({ method: "GET", pathname: /\/search$/ }, (req) => {
        req.continue((res) => {
            res.body = res.body.replace(
                /(<script type="application\/json" class="hsg-timeline__data">)[\s\S]*?(<\/script>)/,
                `$1${JSON.stringify(counts)}$2`
            );
        });
    });

// The timeline's counts as the page carries them, whether or not the
// disclosure has been opened yet (until then they sit in its template).
const pageCounts = () =>
    cy.get(".hsg-timeline template, .hsg-timeline script.hsg-timeline__data").first().then(($el) => {
        const script = $el.is("template") ? $el[0].content.querySelector("script.hsg-timeline__data") : $el[0];
        return JSON.parse(script.textContent);
    });

describe("search timelines", () => {
    it("makes no request of its own for the counts", () => {
        cy.intercept("**/api/search/timeline/**").as("timelineApi");
        cy.visit("search?q=cuba&within=documents");
        cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container[data-value]").should("have.length.at.least", 2);
        cy.get("script.hsg-timeline__data").invoke("text").then((json) => {
            expect(Object.keys(JSON.parse(json)).length).to.be.at.least(2);
        });
        cy.get("@timelineApi.all").should("have.length", 0);
    });

    it("draws the results by date above a Historical Documents search", () => {
        cy.visit("search?q=cuba&within=documents");
        cy.get(".hsg-timeline pb-timeline").should("have.length", 1);
        cy.get(".hsg-timeline pb-timeline")
            .shadow()
            .find(".bin-container[data-value]")
            .should("have.length.at.least", 2);
    });

    it("draws one timeline in hybrid mode, of the keyword and meaning hits the page lists", () => {
        const total = (url) =>
            cy.visit(url).then(() =>
                pageCounts().then((bins) => Object.values(bins).reduce((a, b) => a + b, 0)));
        total("search?q=cuba&within=documents").then((keyword) => {
            total("search?q=cuba&within=documents&mode=hybrid").then((hybrid) => {
                cy.get("details.hsg-timeline").should("have.length", 1);
                cy.get("details.hsg-timeline--results > summary").should("have.text", "Timeline of documents matching “cuba”");
                cy.get(".hsg-results-summary .search-count").invoke("text").then((count) => {
                    expect(hybrid).to.be.at.least(keyword);
                    expect(hybrid).to.be.at.most(Number(count.replace(/,/g, "")));
                });
            });
        });
    });

    it("reports the time the search took, also when the page comes from the cache", () => {
        const took = () => cy.get(".hsg-results-summary").invoke("text").then((text) => text.match(/Search completed in ([\d.]+)s/)[1]);
        cy.visit("search?q=cuba&within=documents&mode=hybrid");
        took().then((first) => {
            cy.reload();
            took().should("equal", first).and("not.equal", "0.000");
            cy.visit("search?q=cuba&within=documents&mode=hybrid&start=11");
            took().should("equal", first);
        });
    });

    it("offers a whole-site search the same search limited to Historical Documents, instead of a timeline", () => {
        cy.visit("search?q=cuba&mode=hybrid");
        cy.get(".usa-collection").should("exist");
        cy.get(".hsg-timelines").should("not.exist");
        cy.get(".hsg-timeline-nudge a")
            .should("have.text", "See historical documents in these results on a timeline")
            .and("have.attr", "href")
            .and("match", /within=documents/)
            .and("match", /q=cuba/)
            .and("match", /mode=hybrid/);
        cy.get(".hsg-timeline-nudge a").click();
        cy.location("search").should("include", "within=documents");
        cy.get(".hsg-timelines").should("exist");
    });

    it("shows exactly when the sidebar's Date and Volumes filters do", () => {
        const sidebar = (enabled) =>
            cy.get("fieldset[data-hsg-documents-only]").each(($group) => {
                expect($group.prop("disabled")).to.equal(!enabled);
            });
        // Historical Documents alone: the filters, and the timeline
        cy.visit("search?q=cuba&within=documents");
        sidebar(true);
        cy.get(".hsg-timelines").should("exist");
        cy.get(".hsg-timeline-nudge").should("not.exist");
        // with another section: no filters, no timeline, the link to it
        cy.visit("search?q=cuba&within=documents&within=department");
        sidebar(false);
        cy.get(".hsg-timelines").should("not.exist");
        cy.get(".hsg-timeline-nudge a").should("have.attr", "href").and("match", /within=documents/).and("not.match", /within=department/);
        // without Historical Documents: no FRUS hits, so neither
        cy.visit("search?q=cuba&within=department");
        sidebar(false);
        cy.get(".hsg-timelines").should("not.exist");
        cy.get(".hsg-timeline-nudge").should("not.exist");
    });

    it("narrows only the historical documents by picked dates when other sections are searched too", () => {
        const count = (url) =>
            cy.visit(url).then(() => cy.get(".hsg-results-summary .search-count").invoke("text").then((text) => Number(text.replace(/,/g, ""))));
        // a year the timeline has a bar for, on whatever data is installed
        cy.visit("search?q=cuba&within=documents");
        pageCounts().then((bins) => {
            cy.wrap(null).then(() => {
                const year = Object.keys(bins).sort()[0].substring(0, 4);
                count(`search?q=cuba&within=documents&dates=${year}`).then((documents) => {
                    count("search?q=cuba&within=department").then((department) => {
                        count(`search?q=cuba&within=documents&within=department&dates=${year}`).then((both) => {
                            expect(documents).to.be.greaterThan(0);
                            expect(department).to.be.greaterThan(0);
                            expect(both).to.equal(documents + department);
                        });
                        cy.get(".hsg-results-summary").should("contain.text", `with the historical documents dated (by earliest date) in ${year}`);
                    });
                });
            });
        });
    });

    it("has no timeline on the search landing page", () => {
        cy.visit("search");
        cy.get(".hsg-timelines, .hsg-timeline-nudge").should("not.exist");
    });

    it("sits between the rollups and the results list, under the summary", () => {
        cy.visit("search?q=soviet&within=documents");
        cy.get(".hsg-results-summary, .hsg-rollups, .hsg-timelines, .hsg-results").then((elements) => {
            const order = [...elements].map((element) =>
                ["hsg-results-summary", "hsg-rollups", "hsg-timelines", "hsg-results"].find((name) => element.classList.contains(name)));
            expect(order).to.deep.equal(["hsg-results-summary", "hsg-rollups", "hsg-timelines", "hsg-results"]);
        });
    });

    it("is on every results page, as the filter it is; the rollups only on the first", () => {
        cy.visit("search?q=cuba&within=documents&start=11");
        cy.get(".hsg-results").should("exist");
        cy.get(".hsg-timelines").should("exist");
        cy.get(".hsg-rollups").should("not.exist");
    });

    it("is a labeled region whose disclosure takes the keyboard", () => {
        cy.visit("search?q=cuba&within=documents");
        cy.get("section.hsg-timelines").should("have.attr", "aria-label", "Timeline of documents matching “cuba”");
        cy.get("details.hsg-timeline--results > summary")
            .should("have.text", "Timeline of documents matching “cuba”")
            .should(($summary) => expect($summary[0].tabIndex).to.equal(0));
    });

    it("names a search without a keyword's documents as found", () => {
        cy.visit("search?within=documents&start-date=1985-01&end-date=1985-12");
        cy.get("details.hsg-timeline--results > summary").should("have.text", "Timeline of the documents found");
    });

    it("shows the span label and its clear button only once dates are picked", () => {
        cy.visit("search?q=cuba&within=documents");
        cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container").should("have.length.at.least", 2);
        cy.get(".hsg-timeline pb-timeline").shadow().find("[part=label]").should("not.be.visible");
        // pick the year with the most results, on whatever data is installed
        pageCounts().then((bins) => {
            const years = {};
            Object.entries(bins).forEach(([date, n]) => { years[date.substring(0, 4)] = (years[date.substring(0, 4)] || 0) + n; });
            const year = Object.keys(years).sort((a, b) => years[b] - years[a])[0];
            cy.visit(`search?q=cuba&within=documents&dates=${year}`);
        });
        cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container").should("have.length.at.least", 2);
        cy.get(".hsg-timeline pb-timeline").shadow().find("[part=label]").should("be.visible").find("#clear").should("be.visible");
    });

    it("gives each bar a count of documents only, with no list of them", () => {
        cy.visit("search?q=cuba&within=documents");
        pageCounts().then((bins) => {
            cy.wrap(null).then(() => {
                const values = Object.values(bins);
                expect(values.length).to.be.greaterThan(1);
                values.forEach((count) => expect(count).to.be.a("number"));
            });
        });
    });

    it("names the unit beside a bar's count in its tooltip", () => {
        cy.visit("search?q=cuba&within=documents");
        cy.get(".hsg-timeline pb-timeline")
            .shadow()
            .find(".bin-container")
            .filter((i, bin) => Number(bin.dataset.value) > 1)
            .first()
            .trigger("mouseenter")
            .trigger("mousemove", "center");
        cy.get(".hsg-timeline pb-timeline").shadow().find(".tooltip-text").invoke("text").should("match", /: [\d,]+ documents$/);
    });

    it("looks like the rollups above it: the same box and summary", () => {
        // a search with a chapter rollup on CI's curated volumes (rollups.cy.js)
        cy.visit("search?q=reykjavik&within=documents&volume-id=frus1981-88v05");
        cy.get(".hsg-rollup > summary").first().then(($rollup) => {
            const rollup = getComputedStyle($rollup[0]);
            cy.get("details.hsg-timeline--results > summary").should(($timeline) => {
                const timeline = getComputedStyle($timeline[0]);
                ["color", "font-family", "font-size", "font-weight"].forEach((property) =>
                    expect(timeline[property], property).to.equal(rollup[property]));
            });
        });
        cy.get(".hsg-rollup").first().then(($rollup) => {
            cy.get("details.hsg-timeline--results").should("have.css", "border-top-width", getComputedStyle($rollup[0]).borderTopWidth)
                .and("have.css", "border-top-color", getComputedStyle($rollup[0]).borderTopColor);
        });
    });

    it("is closed on phones, and loads once opened", () => {
        cy.viewport(375, 740);
        cy.visit("search?q=cuba&within=documents");
        cy.get("details.hsg-timeline--results").should("not.have.attr", "open");
        cy.get("details.hsg-timeline--results pb-timeline").should("not.exist");
        cy.get("details.hsg-timeline--results summary").click();
        cy.get("details.hsg-timeline--results").should("have.attr", "open");
        cy.get("details.hsg-timeline--results pb-timeline")
            .shadow()
            .find(".bin-container[data-value]")
            .should("have.length.at.least", 2);
    });

    it("fits a phone's width once opened, with at most 24 bars", () => {
        cy.viewport(390, 844);
        cy.visit("search?q=cuba&within=documents");
        cy.get("details.hsg-timeline--results summary").click();
        cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container").should("have.length.at.least", 2).and("have.length.at.most", 24);
        cy.document().its("documentElement.scrollWidth").should("be.at.most", 390);
    });

    it("labels its bars at phone and desktop widths", () => {
        [390, 1280].forEach((width) => {
            cy.viewport(width, 900);
            cy.visit("search?q=cuba&within=documents");
            cy.get("details.hsg-timeline--results").then(($d) => {
                if (!$d[0].open) {
                    cy.get("details.hsg-timeline--results > summary").click();
                }
            });
            cy.get(".hsg-timeline pb-timeline").shadow().find("p.bin-title").filter((i, p) => p.textContent.trim() !== "").should("have.length.at.least", 1).first().should("be.visible");
            cy.get(".hsg-timeline pb-timeline").shadow().find(".bins-title").should("have.length.at.least", 1).first().should("be.visible");
        });
    });

    it("labels a span that crosses no round year, as 1958 to 1988 in 5-year bars on a phone", () => {
        const counts = {};
        for (let year = 1958; year <= 1988; year++) {
            counts[`${year}-01-01`] = (year % 7) + 1;
        }
        withCounts(counts);
        cy.viewport(390, 844);
        cy.visit("search?q=cuba&within=documents");
        cy.get("details.hsg-timeline--results > summary").click();
        cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container").should("have.length", 7);
        cy.get(".hsg-timeline pb-timeline").shadow().find("p.bin-title").filter((i, p) => p.textContent.trim() !== "").should("have.length", 1).and("be.visible").invoke("text").invoke("trim").should("equal", "1955");
        cy.get(".hsg-timeline pb-timeline").shadow().find(".bins-title").should("be.visible").invoke("text").invoke("trim").should("equal", "1955–1989");
    });

    // pb-timeline hides its bars when it has a single bin, so a search whose
    // dated hits all fall on one day drew nothing.
    [[1280, 900], [390, 844]].forEach(([width, height]) => {
        it(`draws one labeled bar, padded with empty days, for a single date at ${width}px`, () => {
            withCounts({ "1986-04-29": 2 });
            cy.viewport(width, height);
            cy.visit("search?q=cuba&within=documents&sort-by=date-asc");
            if (width < 640) {
                cy.get("details.hsg-timeline--results > summary").click();
            }
            cy.get(".hsg-timeline pb-timeline").should(($tl) => expect($tl[0].getBoundingClientRect().height).to.be.greaterThan(40));
            cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container").should("have.length", 7).then(($bins) => {
                expect([...$bins].map((bin) => Number(bin.dataset.value))).to.deep.equal([0, 0, 0, 2, 0, 0, 0]);
            });
            cy.get(".hsg-timeline pb-timeline").shadow().find(".bins-title").should("be.visible")
                .invoke("text").invoke("trim").should("equal", "April 29, 1986");
            cy.get(".hsg-timeline-empty").should("not.exist");
        });
    });

    it("picks the single date, and not the empty days beside it", () => {
        withCounts({ "1986-04-29": 2 });
        cy.visit("search?q=cuba&within=documents");
        cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container").should("have.length", 7);
        cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container").first().trigger("mousedown", "center");
        cy.document().trigger("mouseup");
        cy.wait(500);
        cy.location("search").should("not.include", "start-date=");
        cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container[data-value='2']").trigger("mousedown", "center");
        cy.document().trigger("mouseup");
        cy.location("search").should("include", "start-date=1986-04-29").and("include", "end-date=1986-04-29").and("not.include", "dates=");
    });

    it("says so when none of the results has a date", () => {
        withCounts({});
        cy.visit("search?q=cuba&within=documents");
        cy.get(".hsg-timeline-empty").should("be.visible").and("have.text", "No timeline: none of these results has a date.");
        cy.get(".hsg-timeline pb-timeline").should("not.be.visible");
    });

    it("no longer says undated documents aren't shown", () => {
        cy.visit("search?q=cuba&within=documents");
        cy.get(".hsg-timeline__hint").invoke("text").then((t) => t.replace(/\s+/g, " ").trim())
            .should("equal", "Click a bar, or drag across several, to narrow the results to those dates.");
    });

    it("is open from tablet width up", () => {
        cy.viewport(640, 900);
        cy.visit("search?q=cuba&within=documents");
        cy.get("details.hsg-timeline--results").should("have.attr", "open");
    });

    it("searches within a bar's dates when it is picked, as the date filter's start and end dates", () => {
        cy.visit("search?q=cuba&within=documents");
        cy.get(".hsg-timeline pb-timeline")
            .shadow()
            .find(".bin-container")
            .filter((i, bin) => Number(bin.dataset.value) > 0)
            .first()
            .then((bin) => {
                const counted = Number(bin[0].dataset.value);
                cy.wrap(bin).trigger("mousedown", "center");
                cy.document().trigger("mouseup");
                cy.location("search").should("match", /start-date=\d{4}/).and("match", /end-date=\d{4}/).and("not.include", "dates=");
                cy.location("search").should("include", "q=cuba");
                cy.get(".hsg-results-summary").invoke("text").then((text) => {
                    const found = text.match(/of ([\d,]+) results?/) || text.match(/(\d+) results?/);
                    // the bars count by the filter's rule: a pick finds its count
                    expect(Number(found[1].replace(/,/g, ""))).to.equal(counted);
                });
            });
    });

    // The timeline counts the search's own results by the date filter's
    // rule (dates wholly inside a bar); a picked bar becomes the filter's
    // start and end dates, so it finds exactly the hits it counted.
    const hitCount = () =>
        cy.get(".hsg-results-summary").invoke("text").then((text) => {
            const found = text.match(/of ([\d,]+) results?/);
            return found ? Number(found[1].replace(/,/g, "")) : 0;
        });

    const pickFirstBar = () =>
        cy.get(".hsg-timeline pb-timeline")
            .first()
            .shadow()
            .find(".bin-container")
            .filter((i, bin) => Number(bin.dataset.value) > 0)
            .first()
            .then((bin) => {
                const counted = Number(bin[0].dataset.value);
                cy.wrap(bin).trigger("mousedown", "center");
                cy.document().trigger("mouseup");
                cy.location("search").should("include", "start-date=").and("not.include", "dates=");
                return cy.wrap(counted);
            });

    it("counts every hit the search found, in a bar or as spanning, under a start and end date filter", () => {
        cy.visit("search?q=cuba&within=documents&start-date=1958&end-date=1961");
        hitCount().then((total) => {
            pageCounts().then((bins) => {
                cy.get("body").then(($body) => {
                    const note = $body.find(".hsg-timeline__note").text().replace(/,/g, "");
                    const spanning = Number((note.match(/^\s*(\d+) results? (is|are) dated across/) || [0, 0])[1]);
                    const sum = Object.values(bins).reduce((n, count) => n + count, 0);
                    expect(sum + spanning).to.equal(total);
                });
            });
        });
    });

    it("counts each bar by the date filter's rule: a year's bar finds its count", () => {
        cy.visit("search?q=soviet&within=documents");
        pageCounts().then((bins) => {
            const years = Object.keys(bins).filter((k) => k.endsWith("-01-01") && bins[k] > 0).slice(0, 3);
            years.forEach((key) => {
                const year = key.slice(0, 4);
                cy.visit(`search?q=soviet&within=documents&start-date=${year}&end-date=${year}`);
                hitCount().should("equal", bins[key]);
            });
        });
    });

    it("says how many results are dated across more than one bar", () => {
        cy.visit("search?q=soviet&within=documents");
        cy.get(".hsg-timeline__note").invoke("text").should("match", /^\d[\d,]* results? (is|are) dated across more than one (year|month|day), so no single bar counts (it|them)\./);
    });

    it("narrows a start and end date filter to a picked bar", () => {
        cy.visit("search?q=cuba&within=documents&start-date=1958&end-date=1961");
        pickFirstBar().then((counted) => {
            cy.location("search").should("include", "start-date=1958");
            hitCount().should("equal", counted);
        });
    });

    // In hybrid mode the date filter also narrows the meaning search, which
    // then finds its nearest hits within the dates: more than the bar, which
    // counted the nearest of the undated search, can hold.
    it("narrows to a picked bar in hybrid mode", () => {
        cy.visit("search?q=cuba&within=documents&mode=hybrid");
        pickFirstBar().then(() => {
            cy.location("search").should("include", "mode=hybrid");
            hitCount().should("be.at.least", 1);
        });
    });

    it("picks a bar with a tap on a phone", () => {
        cy.viewport(390, 844);
        cy.visit("search?q=cuba&within=documents");
        cy.get("details.hsg-timeline--results summary").click();
        cy.get(".hsg-timeline pb-timeline")
            .shadow()
            .find(".bin-container")
            .filter((i, bin) => Number(bin.dataset.value) > 0)
            .first()
            .then(($bin) => {
                const counted = Number($bin[0].dataset.value);
                const rect = $bin[0].getBoundingClientRect();
                const point = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
                const touch = new Touch({ identifier: 1, target: $bin[0], ...point });
                $bin[0].dispatchEvent(new TouchEvent("touchstart", { bubbles: true, composed: true, cancelable: true, touches: [touch], targetTouches: [touch], changedTouches: [touch] }));
                $bin[0].dispatchEvent(new TouchEvent("touchend", { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [touch] }));
                cy.location("search").should("include", "start-date=").and("not.include", "dates=");
                hitCount().should("equal", counted);
            });
    });

    it("picks several bars with a sideways drag on a phone", () => {
        cy.viewport(390, 844);
        cy.visit("search?q=cuba&within=documents");
        cy.get("details.hsg-timeline--results summary").click();
        cy.get(".hsg-timeline pb-timeline")
            .shadow()
            .find(".bin-container")
            .then(($bins) => {
                const bins = [...$bins].filter((bin) => Number(bin.dataset.value) > 0);
                const first = bins[0];
                const last = bins[Math.min(3, bins.length - 1)];
                first.scrollIntoView({ block: "center" });
                const at = (bin) => {
                    const rect = bin.getBoundingClientRect();
                    return { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
                };
                const send = (type, bin, list) => {
                    const touch = new Touch({ identifier: 1, target: first, ...at(bin) });
                    first.dispatchEvent(new TouchEvent(type, { bubbles: true, composed: true, cancelable: true, touches: list ? [touch] : [], changedTouches: [touch] }));
                };
                send("touchstart", first, true);
                send("touchmove", last, true);
                send("touchend", last, false);
                cy.location("search").should("not.include", "dates=").then((search) => {
                    const p = new URLSearchParams(search);
                    expect(p.get("start-date")).to.match(/^\d{4}/);
                    expect(p.get("end-date") > p.get("start-date"), `${p.get("start-date")} to ${p.get("end-date")}`).to.equal(true);
                });
            });
    });

    it("shows the picked dates and clears them", () => {
        cy.visit("search?q=cuba&within=documents");
        hitCount().then((total) => {
            cy.visit("search?q=cuba&within=documents&dates=1960");
            cy.get(".hsg-results-summary").should("contain.text", "dated (by earliest date) in 1960");
            cy.get(".hsg-results-summary").invoke("text").then((text) =>
                expect(text.replace(/\s+/g, " ")).to.match(/\.\s+Clear the timeline selection/));
            cy.get(".hsg-dates-clear").click();
            cy.location("search").should("not.include", "dates=");
            hitCount().should("equal", total);
        });
    });

    it("leaves a space before the clear link in hybrid mode and under a start and end date", () => {
        ["search?q=cuba&within=documents&mode=hybrid&dates=1960", "search?q=cuba&within=documents&start-date=1958&end-date=1961&dates=1960"].forEach((url) => {
            cy.visit(url);
            cy.get(".hsg-results-summary").invoke("text").then((text) =>
                expect(text.replace(/\s+/g, " ")).to.match(/\. Clear the timeline selection/));
        });
    });

    it("keeps the picked dates through Apply filters and pagination", () => {
        cy.visit("search?q=cuba&within=documents&dates=1960");
        cy.get(".usa-pagination a[href*='start=11']").first().should("have.attr", "href").and("include", "dates=1960");
        cy.get(".hsg-search-filters__actions button[type=submit]").click();
        cy.location("search").should("include", "dates=1960");
    });

    it("drops the picked dates when the form's start date changes", () => {
        cy.visit("search?q=cuba&within=documents&dates=1960");
        cy.get("#start-date-year").clear().type("1959");
        cy.get(".hsg-search-filters__actions button[type=submit]").click();
        cy.location("search").should("include", "start-date=1959").and("not.include", "dates=");
    });
});

describe("timeline under the sticky header", () => {
    it("draws its band labels below the page header when the page scrolls under it", () => {
        cy.viewport(1280, 900);
        cy.visit("search?q=cuba&within=documents");
        cy.get("pb-timeline").should(($tl) => {
            expect($tl[0].shadowRoot.querySelector(".bins-title"), "a band label").to.exist;
        });
        cy.document().then((doc) => {
            const win = doc.defaultView;
            const label = doc.querySelector("pb-timeline").shadowRoot.querySelector(".bins-title");
            const header = doc.querySelector("header.page-header");
            // scroll the label up under the sticky header
            const headerBox = header.getBoundingClientRect();
            const labelBox = label.getBoundingClientRect();
            win.scrollBy(0, labelBox.top - (headerBox.top + headerBox.height / 2) - labelBox.height / 2);
        });
        cy.document().should((doc) => {
            const label = doc.querySelector("pb-timeline").shadowRoot.querySelector(".bins-title").getBoundingClientRect();
            const header = doc.querySelector("header.page-header").getBoundingClientRect();
            const y = label.top + label.height / 2;
            expect(y, "label under the header").to.be.within(header.top, header.bottom);
            const top = doc.elementFromPoint(label.left + label.width / 2, y);
            expect(top.closest("pb-timeline"), "timeline drawn above the header").to.be.null;
            expect(top.closest("header.page-header"), "header on top").not.to.be.null;
        });
    });
});
