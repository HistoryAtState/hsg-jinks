// The timelines above a Historical Documents search (srch:timeline): TEI
// Publisher's pb-timeline, loaded through its subscribe channel (see
// resources/scripts/search-timeline.js), and picking a bar searches again
// within its dates.
//
// baseUrl is http://localhost:8080/exist/apps/hsg-jinks (cypress.config.cjs).
// Override for a remapped host port, e.g.
// `cypress run --config baseUrl=http://localhost:8097/exist/apps/hsg-jinks`.

describe("search timelines", () => {
    it("draws the results by date above a Historical Documents search", () => {
        cy.visit("search?q=cuba&within=documents");
        cy.get(".hsg-timeline pb-timeline").should("have.length", 1);
        cy.get(".hsg-timeline pb-timeline")
            .shadow()
            .find(".bin-container[data-value]")
            .should("have.length.at.least", 2);
    });

    it("adds the semantic matches by date in hybrid mode", () => {
        cy.visit("search?q=cuba&within=documents&mode=hybrid");
        cy.get(".hsg-timeline pb-timeline").should("have.length", 2);
        cy.get(".hsg-timeline pb-timeline")
            .last()
            .shadow()
            .find(".bin-container[data-value]")
            .should("have.length.at.least", 2);
    });

    it("shows no timeline when the search covers the entire site", () => {
        cy.visit("search?q=cuba");
        cy.get(".usa-collection").should("exist");
        cy.get(".hsg-timelines").should("not.exist");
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
                cy.location("search").should("match", /dates=\d{4}/);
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
                cy.location("search").should("include", "dates=");
                return cy.wrap(counted);
            });

    it("counts every hit the search found, by its earliest date, under a start and end date filter", () => {
        cy.visit("search?q=cuba&within=documents&start-date=1958&end-date=1961");
        hitCount().then((total) => {
            cy.get(".hsg-timeline pb-timeline").first().invoke("attr", "url").then((url) => {
                cy.location("origin").then((origin) => cy.request(origin + url)).its("body").then((bins) => {
                    const sum = Object.values(bins).reduce((n, bin) => n + bin.count, 0);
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

    it("shows the picked dates and clears them", () => {
        cy.visit("search?q=cuba&within=documents");
        hitCount().then((total) => {
            cy.visit("search?q=cuba&within=documents&dates=1960");
            cy.get(".hsg-results-summary").should("contain.text", "dated (by earliest date) in 1960");
            cy.get(".hsg-dates-clear").click();
            cy.location("search").should("not.include", "dates=");
            hitCount().should("equal", total);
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
