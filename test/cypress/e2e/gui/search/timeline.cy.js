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

    // a keyword search: hybrid searches are not cached (srch:results)
    it("reports the time the search took, also when the page comes from the cache", () => {
        const took = () => cy.get(".hsg-results-summary").invoke("text").then((text) => text.match(/Search completed in ([\d.]+)s/)[1]);
        cy.visit("search?q=cuba&within=documents");
        took().then((first) => {
            cy.reload();
            took().should("equal", first).and("not.equal", "0.000");
            cy.visit("search?q=cuba&within=documents&start=11");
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
                count(`search?q=cuba&within=documents&timeline=${year}`).then((documents) => {
                    count("search?q=cuba&within=department").then((department) => {
                        count(`search?q=cuba&within=documents&within=department&timeline=${year}`).then((both) => {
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

    // pb-timeline's own label names the span of the bars drawn, not the
    // pick; the applied filters name the pick and clear it
    it("hides pb-timeline's span label and clear button, before and after a pick", () => {
        ["search?q=cuba&within=documents", "search?q=cuba&within=documents&timeline=1960"].forEach((url) => {
            cy.visit(url);
            cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container").should("have.length.at.least", 2);
            cy.get(".hsg-timeline pb-timeline").shadow().find("[part=label]").should("not.be.visible");
            cy.get(".hsg-timeline pb-timeline").shadow().find("#clear").should("not.exist");
        });
    });

    // pb-timeline draws nothing when even decades need more bars than its
    // limit; on a phone (24 bars) that hid every search spanning over 240
    // years, such as START's, with one document dated 1697
    it("raises the bar limit on a phone to the decades the counts span", () => {
        cy.viewport(390, 844);
        ["search?q=START&within=documents", "search?q=cuba&within=documents"].forEach((url) => {
            cy.visit(url);
            cy.get("details.hsg-timeline").then(($d) => {
                $d[0].open = true;
            });
            cy.get("script.hsg-timeline__data").then(($s) => {
                const years = Object.keys(JSON.parse($s.text())).map((date) => parseInt(date, 10));
                const decades = Math.floor(Math.max(...years) / 10) - Math.floor(Math.min(...years) / 10) + 1;
                cy.get(".hsg-timeline pb-timeline")
                    .should("have.attr", "max-interval")
                    .then((most) => expect(Number(most)).to.be.at.least(Math.max(24, decades)));
            });
            cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container[data-value]").should("have.length.at.least", 2);
        });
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
        cy.location("search").should("not.include", "timeline=");
        cy.get(".hsg-timeline pb-timeline").shadow().find(".bin-container[data-value='2']").trigger("mousedown", "center");
        cy.document().trigger("mouseup");
        cy.location("search").should("include", "timeline=1986-04-29");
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

    it("searches within a bar's dates when it is picked, finding the hits it counted", () => {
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
                cy.location("search").should("match", /timeline=\d{4}/);
                cy.location("search").should("include", "q=cuba");
                cy.get(".hsg-results-summary").invoke("text").then((text) => {
                    const found = text.match(/of ([\d,]+) results?/) || text.match(/(\d+) results?/);
                    expect(Number(found[1].replace(/,/g, ""))).to.equal(counted);
                });
            });
    });

    // The timeline counts the search's own results by each hit's earliest
    // date; a picked bar narrows them with the date facet (dates), so it
    // finds exactly the hits it counted, under any other filter too.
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
                cy.location("search").should("include", "timeline=");
                return cy.wrap(counted);
            });

    it("counts every hit the search found, by its earliest date, under a start and end date filter", () => {
        cy.visit("search?q=cuba&within=documents&start-date=1958&end-date=1961");
        hitCount().then((total) => {
            pageCounts().then((bins) => {
                cy.wrap(null).then(() => {
                    const sum = Object.values(bins).reduce((n, count) => n + count, 0);
                    expect(sum).to.equal(total);
                });
            });
        });
    });

    it("finds a picked bar's count under a start and end date filter, and keeps that filter", () => {
        cy.visit("search?q=cuba&within=documents&start-date=1958&end-date=1961");
        pickFirstBar().then((counted) => {
            cy.location("search").should("include", "start-date=1958");
            hitCount().should("equal", counted);
        });
    });

    it("finds a picked bar's count in hybrid mode", () => {
        cy.visit("search?q=cuba&within=documents&mode=hybrid");
        pickFirstBar().then((counted) => {
            cy.location("search").should("include", "mode=hybrid");
            hitCount().should("equal", counted);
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
                cy.location("search").should("include", "timeline=");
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
                // the run as one interval, and no ";", which the proxy in
                // front of the site takes as invalid
                cy.location("search").should("match", /timeline=\d{4}[-\d]*(\/|%2F)\d{4}/i).and("not.match", /;|%3B/i);
            });
    });

    it("shows the picked dates among the filters, with an X that clears them", () => {
        cy.visit("search?q=cuba&within=documents");
        hitCount().then((total) => {
            cy.visit("search?q=cuba&within=documents&timeline=1960");
            cy.get(".hsg-results-summary").should("contain.text", "dated (by earliest date) in 1960");
            cy.get(".hsg-applied-filter").contains("Timeline: 1960").click();
            cy.location("search").should("not.include", "timeline=");
            hitCount().should("equal", total);
        });
    });

    it("names a picked range by its first and last dates", () => {
        cy.visit("search?q=cuba&within=documents&timeline=1959/1960");
        cy.get(".hsg-applied-filter").contains("Timeline: 1959 – 1960");
    });

    it("finds every year, month or day of a picked interval", () => {
        // 0 when the search finds nothing, as it may on CI's 12 volumes
        const count = (url) =>
            cy.visit(url).then(() => cy.get("main").then(($main) => {
                const found = $main.find(".hsg-results-summary .search-count");
                return found.length ? Number(found.first().text().replace(/,/g, "")) : 0;
            }));
        count("search?q=cuba&within=documents&timeline=1959").then((a) => {
            count("search?q=cuba&within=documents&timeline=1960").then((b) => {
                count("search?q=cuba&within=documents&timeline=1959/1960").should("equal", a + b);
            });
        });
        count("search?q=cuba&within=documents&timeline=1962-10").then((a) => {
            count("search?q=cuba&within=documents&timeline=1962-11").then((b) => {
                count("search?q=cuba&within=documents&timeline=1962-10/1962-11").should("equal", a + b);
            });
        });
    });

    it("keeps the picked interval on the next page", () => {
        cy.visit("search?q=cuba&within=documents&timeline=1959/1960");
        cy.get(".usa-pagination a[href*='start=11']").first().should("have.attr", "href")
            .and("include", "timeline=1959/1960").and("not.match", /;|%3B/i);
    });

    it("ignores a timeline parameter that is not a date or an interval of two of a kind", () => {
        const count = (url) =>
            cy.visit(url).then(() => cy.get(".hsg-results-summary .search-count").invoke("text").then((text) => Number(text.replace(/,/g, ""))));
        count("search?q=cuba&within=documents").then((all) => {
            // no ";" here: the proxy in front of the site turns such requests
            // away before they reach the app, and the webtests may go through it
            ["1961/1960", "1960/1961-03", "1960/1961/1962", "0001-01-01/9999-12-31"].forEach((value) => {
                count(`search?q=cuba&within=documents&timeline=${encodeURIComponent(value)}`).should("equal", all);
            });
        });
    });

    it("keeps the picked dates through Apply filters and pagination", () => {
        cy.visit("search?q=cuba&within=documents&timeline=1960");
        cy.get(".usa-pagination a[href*='start=11']").first().should("have.attr", "href").and("include", "timeline=1960");
        cy.get(".hsg-search-filters__actions button[type=submit]").click();
        cy.location("search").should("include", "timeline=1960");
    });

    it("drops the picked dates when the form's start date changes", () => {
        cy.visit("search?q=cuba&within=documents&timeline=1960");
        cy.get("#start-date-year").clear().type("1959");
        cy.get(".hsg-search-filters__actions button[type=submit]").click();
        cy.location("search").should("include", "start-date=1959").and("not.include", "timeline=");
    });
});

