// Status of the Foreign Relations Series page (OP#1292), reference parity
// with hsg-shell pages/historicaldocuments/status-of-the-series.xml.
//
// Every report section except the "Volumes in Progress" h2 is rendered only
// when its volume set is non-empty, and the "Published in ..." /
// "Anticipated in ..." sections additionally depend on the current year, so
// none of those are asserted here. What is asserted from data: the
// "Volumes with Chapters Outstanding" table and the "Being Cleared" list,
// both driven by frus1977-80v27's partially-published revisionDesc in the
// dev subset -- lower-bound counts only, per CLAUDE.md "Cypress assertions
// on data-package counts".

const PAGE = "historicaldocuments/status-of-the-series";

// The tests share one visit.
describe("the status of the series page", { testIsolation: false }, () => {
    before(() => cy.visit(PAGE));

    it("responds with 200", () => {
        cy.request(PAGE).its("status").should("eq", 200);
    });

    it("shows the fixed heading and intro paragraph", () => {
        cy.get("main h1", { timeout: 15000 }).should(
            "have.text",
            "Status of the Foreign Relations of the United States Series"
        );
        cy.get("main h1 em").should("have.text", "Foreign Relations of the United States");
        cy.contains("main p", "volumes proceed through four main stages of").should("exist");
    });

    it("always shows the Volumes in Progress heading", () => {
        cy.contains("main h2", "Volumes in Progress", { timeout: 15000 }).should("exist");
    });

    it("shows the chapters-outstanding table for the partially published volume", () => {
        cy.contains("main h2", "Volumes with Chapters Outstanding", { timeout: 15000 }).should(
            "exist"
        );
        // Fixed chrome of the table, once it renders: exactly these 3 columns.
        cy.get("main table.usa-table thead th").should($ths => {
            expect($ths.map((i, th) => th.textContent.trim()).get()).to.deep.equal([
                "Volume title",
                "Chapters in Clearance",
                "Chapters Published",
            ]);
        });
        cy.get("main table.usa-table tbody tr").should("have.length.at.least", 1);
        // Each row links the volume title and lists chapters in year groups.
        cy.get("main table.usa-table tbody tr")
            .first()
            .within(() => {
                cy.get("td").eq(0).find("a").should("have.attr", "href")
                    .and("match", /historicaldocuments\/frus[^/]+$/);
                cy.get("td").eq(1).find("ul li a").should("have.length.at.least", 1);
            });
    });

    it("lists volumes being cleared with their outstanding chapters", () => {
        cy.contains("main h3", "Being Cleared", { timeout: 15000 })
            .parent()
            .within(() => {
                cy.get("ol > li").should("have.length.at.least", 1);
                cy.get("ol > li ul li").should("have.length.at.least", 1);
            });
    });

    // Newest first. Which "Published in" years show, and what they list,
    // depends on the current year and the data, so these hold for any
    // data: no sections, one, or two. Release dates are read from the
    // time elements' datetime (ISO dates, so string order is date order).
    it("lists the later Published in year first", () => {
        cy.get("main h1", { timeout: 15000 }).should("exist");
        cy.get("main").then(($main) => {
            const years = $main.find("h2").toArray()
                .map((h2) => h2.textContent.match(/^Published in (\d{4})$/))
                .filter((m) => m)
                .map((m) => Number(m[1]));
            expect(years, "Published in years").to.deep.equal([...years].sort((a, b) => b - a));
        });
    });

    // The year's anticipated releases follow its releases so far, above
    // last year's (OP#1614). Holds whichever sections the data shows.
    it("lists Anticipated in a year right after Published in that year", () => {
        cy.get("main h1", { timeout: 15000 }).should("exist");
        cy.get("main").then(($main) => {
            const h2s = $main.find("h2").toArray().map((h2) => h2.textContent.trim());
            const anticipated = h2s.findIndex((t) => /^Anticipated in \d{4}$/.test(t));
            if (anticipated < 0) return;
            const year = h2s[anticipated].slice(-4);
            const published = h2s.indexOf(`Published in ${year}`);
            if (published >= 0) expect(anticipated, "position").to.eq(published + 1);
            h2s.forEach((t, i) => {
                const m = t.match(/^Published in (\d{4})$/);
                if (m && Number(m[1]) < Number(year)) expect(i, t).to.be.greaterThan(anticipated);
            });
        });
    });

    it("lists volumes and their chapters newest first within a year", () => {
        cy.get("main h1", { timeout: 15000 }).should("exist");
        const descending = (dates, label) =>
            expect(dates, label).to.deep.equal([...dates].sort().reverse());
        cy.get("main").then(($main) => {
            $main.find("h2").filter((i, h2) => /^Published in \d{4}$/.test(h2.textContent))
                .each((i, h2) => {
                    const $entries = Cypress.$(h2).next("ol").children("li");
                    // A volume's date: its own, or its latest chapter's.
                    const latest = $entries.toArray().map((li) =>
                        Cypress.$(li).find("time").toArray()
                            .map((t) => t.getAttribute("datetime")).sort().pop());
                    descending(latest, h2.textContent);
                    $entries.each((j, li) => {
                        const chapters = Cypress.$(li).find("ul > li > time").toArray()
                            .map((t) => t.getAttribute("datetime"));
                        descending(chapters, `${h2.textContent}, entry ${j + 1} chapters`);
                    });
                });
        });
    });

    it("lists the page in the Historical Documents section list, marked current (OP#1571)", () => {
        // The section list in the left sidebar replaced the card band
        // below the content (OP#1400) in OP#1571.
        cy.get("aside.before .hsg-section-nav #section-nav-heading", { timeout: 15000 })
            .should("have.text", "Historical Documents");
        cy.get("aside.before .hsg-section-nav a[aria-current]").should("have.length", 1)
            .and("have.class", "usa-current")
            .and("have.attr", "aria-current", "page");
        cy.get("aside.before .hsg-section-nav a[aria-current]")
            .should("have.attr", "href").and("match", /historicaldocuments\/status-of-the-series$/);
        cy.get(".hsg-historicaldocuments-nav").should("not.exist");
    });
});
