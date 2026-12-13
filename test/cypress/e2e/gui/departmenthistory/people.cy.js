// Covers #1148 "Look up a diplomat and their service record" -- every POCOM
// browse dimension (by-name, by-year, principal officers, chiefs of
// mission) into a person page, both the TEI-biography variant (Secretaries)
// and the computed-record variant (everyone else), plus the URL-retention
// and error-handling acceptance criteria.
//
// baseUrl is http://localhost:8080/exist/apps/hsg-jinks (cypress.config.cjs).
// Override for a remapped host port, e.g.
// `cypress run --config baseUrl=http://localhost:8090/exist/apps/hsg-jinks`.

describe("browsing into a person page", () => {
    it("People hub > Principal Officers and Chiefs of Mission > by name > letter > person", () => {
        cy.visit("departmenthistory/people");
        cy.contains("a", "Principal Officers of the Department of State and Chiefs of Mission").click();
        cy.location("pathname").should("match", /people\/principals-chiefs$/);

        cy.contains("a", "All Principal Officers and Chiefs of Mission, Listed by Name").click();
        cy.location("pathname").should("match", /people\/by-name$/);

        // Scoped to the letter-pill nav: a bare "A" as a global cy.contains
        // selector risks matching an unrelated link elsewhere on the page
        // (e.g. a hidden admin-menu "API Doc..." link, which contains "A").
        cy.get(".hsg-alpha-nav").contains("a", /^A$/).click();
        cy.location("pathname").should("match", /people\/by-name\/a$/);
        cy.contains("a", "David Laurence Aaron").click();
        cy.location("pathname").should("match", /people\/aaron-david-laurence$/);
        cy.get("main h1").should("contain.text", "David Laurence Aaron");
    });

    it("by year: browse index > year > person, with the active role highlighted", () => {
        cy.visit("departmenthistory/people/by-year");
        cy.contains("a", "1800").click();
        cy.location("pathname").should("match", /people\/by-year\/1800$/);
        cy.get("main h1").should("contain.text", "1800");
        cy.get(".usa-collection__item--current").should("exist");
    });

    it("principal officers: index > role > officeholder, matching the dedicated Secretaries list", () => {
        cy.visit("departmenthistory/people/principalofficers");
        // "Secretaries" alone is ambiguous: several positions' plural names
        // also start with it (e.g. "Secretaries of Foreign Affairs
        // (Continental Congress)"), which sorts before "Secretaries of
        // State" and would otherwise be matched instead.
        cy.get('a[href$="/principalofficers/secretary"]').click();
        cy.location("pathname").should("match", /principalofficers\/secretary$/);
        // Floor, not exact match: POCOM data only grows (new Secretaries are
        // added, never removed), so pin a lower bound instead of the count
        // current at the time this test was written.
        cy.get("main ol li").should("have.length.at.least", 70);
        cy.contains("a", "Thomas Jefferson").click();
        cy.location("pathname").should("match", /people\/jefferson-thomas$/);
    });

    it("an officeholder recorded by a superseded old-id is named and linked by the current id", () => {
        // third-assistant-secretary.xml names Huntington Wilson by his old-id;
        // the page answered 500 until the list looked people up by old-ids too.
        cy.visit("departmenthistory/people/principalofficers/third-assistant-secretary");
        cy.contains("main ol li a", "Francis Mairs Huntington Wilson")
            .should("have.attr", "href").and("match", /\/departmenthistory\/people\/wilson-francis-mairs-huntington$/);
    });

    it("chiefs of mission: by-country index > country > chief, document order preserved", () => {
        cy.visit("departmenthistory/people/chiefsofmission/by-country");
        cy.contains("a", "Japan").click();
        cy.location("pathname").should("match", /chiefsofmission\/japan$/);
        cy.get("main h1").should("contain.text", "Japan");
        cy.get(".usa-collection__heading").first().should("contain.text", "Townsend Harris");
    });

    it("a Secretary's person page shows the TEI biography with the service record beside it", () => {
        cy.visit("departmenthistory/people/madison-james");
        cy.get("main h1").should("contain.text", "Biographies of the Secretaries of State");
        cy.get("main .usa-prose p").should("exist");
        cy.get("aside.after #pocom-data").should("contain.text", "Secretary of State");
    });

    it("a Secretary's POCOM record is a right sidebar panel with the full record, each role linked (OP#1599)", () => {
        cy.viewport(1440, 900);
        cy.visit("departmenthistory/people/kissinger-henry-a");
        cy.get("aside.after #pocom-data .hsg-sidebar-title").should("have.text", "From Principal Officers and Chiefs of Mission");
        cy.get("aside.after #pocom-data > p").should("contain.text", "Born 1923").and("contain.text", "Died 2023");
        cy.get("aside.after #pocom-data > p").should("contain.text", "Non-career appointee").and("contain.text", "State of Residence: District of Columbia");
        cy.get("aside.after #pocom-data li#secr-1973-kiss")
            .should("contain.text", "Appointed: September 21, 1973")
            .and("contain.text", "Entry on Duty: September 22, 1973")
            .and("contain.text", "Termination of Appointment: January 20, 1977")
            .and("contain.text", "Served concurrently as Assistant to the President");
        cy.get("aside.after #pocom-data li#secr-1973-kiss a")
            .should("have.text", "Secretary of State")
            .and("have.attr", "href").and("match", /\/departmenthistory\/people\/principalofficers\/secretary$/);
        cy.get("main #pocom-data, main .usa-card").should("not.exist");
    });

    it("a Secretary's chiefs-of-mission roles link to the country's or organization's chiefs page (OP#1599)", () => {
        cy.visit("departmenthistory/people/adams-john-quincy");
        cy.get("aside.after #pocom-data li a")
            .contains("Minister Resident (Netherlands)")
            .should("have.attr", "href").and("match", /\/departmenthistory\/people\/chiefsofmission\/netherlands$/);
        cy.get("aside.after #pocom-data li").contains("Minister Resident (Netherlands)").parent()
            .should("contain.text", "Presentation of Credentials: November 6, 1794");
        cy.visit("departmenthistory/people/albright-madeleine-korbel");
        cy.get("aside.after #pocom-data li a[href$='/departmenthistory/people/chiefsofmission/representative-to-un']").should("exist");
    });

    it("a non-Secretary's page has no POCOM sidebar panel; the record is the page", () => {
        cy.visit("departmenthistory/people/aaron-david-laurence");
        cy.get("#pocom-data").should("not.exist");
    });

    it("a non-Secretary's person page shows the computed record and hiatus notice, no biography", () => {
        cy.visit("departmenthistory/people/aaron-david-laurence");
        cy.get("main h1").should("contain.text", "David Laurence Aaron");
        cy.get(".usa-alert--error").should("exist");
        cy.get("main #pocom-record li a").should("contain.text", "Organization for Economic Cooperation and Development");
    });

    // The record as production shows it (OP#1599): career and residence,
    // then each role linked, with every labeled date and its notes.
    it("a non-Secretary's record shows career, residence, every dated event and the notes (OP#1599)", () => {
        cy.visit("departmenthistory/people/emmet-grenville-temple");
        cy.get("main #pocom-record > p").should("contain.text", "Non-career appointee")
            .and("contain.text", "State of Residence: New York");
        cy.get("main #pocom-record li#nl-1933-emme-01")
            .should("contain.text", "Appointed: December 27, 1933")
            .and("contain.text", "Did not serve under this appointment. Commissioned during a recess of the Senate.");
        cy.get("main #pocom-record li#at-1937-emme-01")
            .should("contain.text", "Presentation of Credentials: September 14, 1937")
            .and("contain.text", "Termination of Mission: Died at post on September 26, 1937");
        cy.get("main #pocom-record li#at-1937-emme-01 > a")
            .should("have.text", "Envoy Extraordinary and Minister Plenipotentiary (Austria)")
            .and("have.attr", "href").and("match", /\/departmenthistory\/people\/chiefsofmission\/austria$/);
        cy.get("main #pocom-record > ol > li").then(($li) => {
            expect([...$li].map((li) => li.id)).to.deep.eq(["nl-1933-emme-01", "nl-1934-emme-01", "at-1937-emme-01"]);
        });
    });

    // hsg-shell's order: by first date, ties and the other countries in
    // database document order, by file name (greece.xml, romania.xml, ...).
    it("groups concurrent appointments, each noting the others (OP#1599)", () => {
        cy.visit("departmenthistory/people/lyon-david-l");
        cy.get("main #pocom-record > ol > li").first().should("contain.text", "Concurrent Appointments");
        cy.get("main #pocom-record ol.hsg-pocom-concurrent > li").then(($li) => {
            expect([...$li].map((li) => li.id)).to.deep.eq(["fj-2002-lyon-01", "nr-2002-lyon-01", "to-2002-lyon-01", "tv-2002-lyon-01", "ki-2003-lyon-01"]);
        });
        cy.get("main #pocom-record li#fj-2002-lyon-01")
            .should("contain.text", "Also accredited to Kiribati, Nauru, Tonga, and Tuvalu; resident at Suva.");
    });

    it("orders a group's roles and countries by file name where their dates tie (OP#1599)", () => {
        cy.visit("departmenthistory/people/beale-truxtun");
        cy.get("main #pocom-record > ol > li").should("have.length", 4);
        cy.get("main #pocom-record ol.hsg-pocom-concurrent").first().children("li").then(($li) => {
            expect([...$li].map((li) => li.id)).to.deep.eq(["gr-1892-beal-01", "ro-1892-beal-01", "rs-1892-beal-01"]);
        });
        cy.get("main #pocom-record li#ro-1892-beal-01")
            .should("contain.text", "Did not present credentials. Also accredited to Greece and Serbia; resident at Athens.");
        cy.get("main #pocom-record li#gr-1892-beal-01")
            .should("contain.text", "Also accredited to Romania and Serbia; resident at Athens.");
    });

    it("labels a chargé's dates as production does and links a principal officer's role (OP#1599)", () => {
        cy.visit("departmenthistory/people/guthrie-corn-jeri-schaeffer");
        cy.get("main #pocom-record > p").should("contain.text", "Career Foreign Service Officer");
        cy.get("main #pocom-record li#oecd-2012-guth")
            .should("contain.text", "Began Service: June 2012").and("contain.text", "Ended Service: April 2014");
        cy.get("main #pocom-record li#oecd-2012-guth > a").should("have.attr", "href")
            .and("match", /\/chiefsofmission\/representative-to-oecd$/);
        cy.visit("departmenthistory/people/bass-john-r");
        cy.get("main #pocom-record li > a[href*='/departmenthistory/people/principalofficers/']").should("exist");
        cy.get("main #pocom-record").should("contain.text", "Termination of Appointment: July 18, 2014");
    });
});

describe("URL retention, redirects, and error handling (#1148 acceptance criteria)", () => {
    it("preserves every old URL form", () => {
        const urls = [
            "departmenthistory/people",
            "departmenthistory/people/secretaries",
            "departmenthistory/people/by-name",
            "departmenthistory/people/by-name/a",
            "departmenthistory/people/by-year",
            "departmenthistory/people/by-year/1800",
            "departmenthistory/people/principalofficers",
            "departmenthistory/people/principalofficers/secretary",
            "departmenthistory/people/chiefsofmission",
            "departmenthistory/people/chiefsofmission/by-country",
            "departmenthistory/people/chiefsofmission/by-organization",
            "departmenthistory/people/chiefsofmission/japan",
            "departmenthistory/people/jefferson-thomas",
        ];
        urls.forEach((url) => {
            cy.request(url).its("status").should("eq", 200);
        });
    });

    it("302s a superseded old person id to its canonical id", () => {
        cy.request({ url: "departmenthistory/people/verveer-mellane", followRedirect: false }).then((response) => {
            expect(response.status).to.eq(302);
            expect(response.redirectedToUrl).to.match(/people\/verveer-melanne$/);
        });
    });

    it("404s an unknown letter, year, role, country, and person", () => {
        const unknown = [
            "departmenthistory/people/by-name/xyz",
            "departmenthistory/people/by-year/1700",
            "departmenthistory/people/principalofficers/nosuchrole",
            "departmenthistory/people/chiefsofmission/nosuchplace",
            "departmenthistory/people/nosuchperson",
        ];
        unknown.forEach((url) => {
            cy.request({ url, failOnStatusCode: false }).then((response) => {
                expect(response.status).to.eq(404);
            });
        });
    });

    it("resolves the reserved literal segments, never the {personId} handler", () => {
        // Every literal path segment under /people that a "person id" catch-all
        // could otherwise swallow -- the risk both #1136's and #1137's tickets
        // called out explicitly.
        const literals = ["secretaries", "by-name", "by-year", "principalofficers", "chiefsofmission"];
        literals.forEach((segment) => {
            cy.request(`departmenthistory/people/${segment}`).its("status").should("eq", 200);
        });
    });

    it("chiefsofmission's polymorphic route redirects a positions-principals id to the canonical principal-officers URL", () => {
        cy.request({ url: "departmenthistory/people/chiefsofmission/secretary", followRedirect: false }).then((response) => {
            expect(response.status).to.eq(302);
            expect(response.redirectedToUrl).to.match(/people\/principalofficers\/secretary$/);
        });
    });
});
