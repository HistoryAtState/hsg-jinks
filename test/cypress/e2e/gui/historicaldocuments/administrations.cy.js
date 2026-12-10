// The by-administration section landing and the administration pages
// (OP#1214), reference parity with hsg-shell.
//
// The administration list is data-derived (the administrations taxonomy in
// frus-data-jinks) but effectively frozen -- a new entry means a new
// presidential administration entered the FRUS series -- so lower-bound
// counts are used for it anyway per CLAUDE.md "Cypress assertions on
// data-package counts". The sidebar is fixed UI chrome: exact count.

const SECTION = "historicaldocuments";

// The tests share one visit.
describe("the administrations grid", { testIsolation: false }, () => {
    before(() => cy.visit(SECTION));

    it("shows one card per presidency with portrait and coverage dates", () => {
        cy.get("main .hsg-admin-cards > li.usa-card").should("have.length.at.least", 25);
        cy.get("main .hsg-admin-cards .usa-card__media img").should("have.length.at.least", 25);
        // Name as the card heading, "Administration" on its own line.
        cy.contains("main .usa-card", "Abraham Lincoln")
            .should("contain.text", "Administration")
            .and("contain.text", "1861–1865")
            .find("a")
            .should("have.attr", "href")
            .and("match", /historicaldocuments\/lincoln$/);
    });

    it("links \"within the volumes\" to a search of Historical Documents", () => {
        cy.contains("main a", "within the volumes")
            .should("have.attr", "href")
            .and("match", /\/search\?within=documents$/);
    });

    it("links both Nixon and Ford to the shared nixon-ford page", () => {
        cy.get("main .hsg-admin-cards a[href$='historicaldocuments/nixon-ford']")
            .should("have.length", 2);
    });

    it("ends with George W. Bush, the newest administration in the series", () => {
        cy.get("main .hsg-admin-cards > li.usa-card")
            .last()
            .should("contain.text", "George W. Bush")
            .and("contain.text", "2001–2008")
            .find("a")
            .should("have.attr", "href")
            .and("match", /historicaldocuments\/bush-gw$/);
    });

    it("keeps Grover Cleveland's two non-consecutive terms separate", () => {
        cy.get("main .hsg-admin-cards a[href$='historicaldocuments/cleveland-22']").should("exist");
        cy.get("main .hsg-admin-cards a[href$='historicaldocuments/cleveland-24']").should("exist");
    });

    it("has the section navigation in the left sidebar, the landing page current (OP#1571)", () => {
        cy.get("aside.before .hsg-section-nav #section-nav-heading").should("have.text", "Historical Documents");
        cy.get("aside.before .hsg-section-nav ul.usa-sidenav > li").should("have.length", 10);
        cy.get("aside.before .hsg-section-nav a[href$='historicaldocuments/about-frus']").should("exist");
        cy.get("aside.before .hsg-section-nav a[aria-current='page']")
            .should("have.attr", "href").and("match", /historicaldocuments$/);
    });
});

describe("an administration page", () => {
    it("lists the George W. Bush volumes, none of them published yet", () => {
        cy.visit(`${SECTION}/bush-gw`);
        cy.get("main h1", { timeout: 15000 }).should(
            "contain.text",
            "George W. Bush Administration (2001–2009)"
        );
        // The volumes are frus-tei's, and CI installs only its curated
        // volumes, which have none of them: check the list where it's there.
        cy.get("main").then(($main) => {
            if ($main.find("h3.hsg-admin__sub-series").length === 0) {
                return;
            }
            cy.get("main h3.hsg-admin__sub-series")
                .should("contain.text", "Foreign Relations of the United States, 2001–2008");
            cy.get("main .hsg-admin__volumes > li").should("have.length.at.least", 50);
            cy.get("main .hsg-admin__volumes a[href$='historicaldocuments/frus2001-08v07']").should("exist");
            cy.get("main .hsg-admin__volumes .hsg-status-notice").each(($n) => {
                expect($n.text()).not.to.match(/^\s*Published/);
            });
        });
    });

    it("shows the heading with term-of-office dates and volumes grouped by sub-series", () => {
        cy.visit(`${SECTION}/reagan`);
        cy.get("main h1").should("contain.text", "Ronald Reagan Administration (1981–1989)");
        // Sub-series headings are h3 like the reference (frus:series-title);
        // an h2 only appears above them when several production tracks are
        // in use (see the nixon-ford/kennedy pages on the reference site).
        cy.get("main h3.hsg-admin__sub-series")
            .should("contain.text", "Foreign Relations of the United States, 1981–1988");
        cy.get("main .hsg-admin__volumes > li").should("have.length.at.least", 2);
        cy.get("main .hsg-admin__volumes .hsg-status-notice")
            .first()
            .should("contain.text", "Published");
        cy.get("main .hsg-admin__volumes a[href$='historicaldocuments/frus1981-88v05']").should("exist");
        // Reagan is administration-organized: no pre-1964 listing note.
        cy.get("main #pre-administration-based-subseries-note").should("not.exist");
    });

    it("shows the listing note with a term-scoped search link on a pre-1964 administration", () => {
        // OP#1251 reference parity with fh:administration-listing-note /
        // fh:admin-search-href: Lincoln has FRUS coverage in the dev data
        // subset (frus1861).
        cy.visit(`${SECTION}/lincoln`);
        cy.get("main #pre-administration-based-subseries-note", { timeout: 15000 })
            .should("contain.text", "The volumes listed")
            .find("a")
            .should("have.attr", "href")
            .and("match", /\/search\?within=documents&start-date=1861-03-04&end-date=1865-04-15&sort=date-asc$/);
    });

    it("uses the combined heading for the shared nixon-ford page", () => {
        cy.visit(`${SECTION}/nixon-ford`);
        cy.get("main h1").should(
            "contain.text",
            "Richard M. Nixon and Gerald R. Ford Administrations (1969–1977)"
        );
    });

    it("returns 404 for an unknown administration id", () => {
        cy.request({ url: `${SECTION}/no-such-admin`, failOnStatusCode: false })
            .its("status")
            .should("eq", 404);
    });
});

// The Explore panel (OP#1602, mockup B): on an administration page, the
// intro is a white cell attached under the navy label, and "Recent
// Administrations" a light gray band in the same panel.
describe("the Explore panel", () => {
    it("is on an administration page, styled as one panel", () => {
        cy.viewport(1440, 900);
        cy.visit("historicaldocuments/reagan");
        cy.get("aside.after nav.hsg-frus__administrations").within(() => {
            cy.get("h2").should("have.text", "Explore")
                .and("have.css", "background-color", "rgb(11, 71, 120)");
            cy.get("h2").then(($h2) => {
                cy.get("p").should("have.css", "background-color", "rgb(255, 255, 255)").then(($p) => {
                    expect($p[0].getBoundingClientRect().top - $h2[0].getBoundingClientRect().bottom).to.be.closeTo(0, 1);
                    expect($p[0].getBoundingClientRect().width).to.be.closeTo($h2[0].getBoundingClientRect().width, 1);
                });
            });
            cy.get("h3").should("have.text", "Recent Administrations")
                .and("have.css", "background-color", "rgb(240, 240, 240)")
                .and("have.css", "font-weight", "700");
            cy.get("li a").last().should("have.text", "All Administrations");
        });
    });

    it("is not on the section landing page", () => {
        cy.visit("historicaldocuments");
        cy.get(".hsg-frus__administrations").should("not.exist");
    });
});

// The landing page lists the administrations oldest first, and a link
// switches the order (OP#1626), like FRUS History's document list.
describe("administrations order on /historicaldocuments", () => {
    const names = () => cy.get("main .hsg-admin-card .usa-card__heading a")
        .then(($a) => [...$a].map((a) => a.textContent.trim()));

    it("lists oldest first and links to newest first", () => {
        cy.visit("historicaldocuments");
        names().then((oldest) => {
            expect(oldest[0]).to.eq("Abraham Lincoln");
            cy.contains("main p", "by administration (oldest first). (Sort by newest first)");
            cy.contains("main p a", "Sort by newest first").click();
            cy.location("search").should("eq", "?sort-by=newest");
            names().should("deep.eq", [...oldest].reverse());
        });
        cy.contains("main p", "by administration (newest first). (Sort by oldest first)");
        cy.contains("main p a", "Sort by oldest first").should("have.attr", "href", "?sort-by=oldest");
    });
});
