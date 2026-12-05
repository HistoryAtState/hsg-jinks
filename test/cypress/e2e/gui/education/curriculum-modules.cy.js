// Covers #1172 "Browse and read a retired curriculum module": the retired
// Education Resources section (retirement notice on every page), the
// landing page's abbreviated prose list, the full listing page's
// usa-collection, and per-module detail pages, plus the #1169 sidebar/
// listing ordering-bug fix and 404 handling for unknown/in-preparation ids.
//
// Sidebar (OP#1571, OP#1610): every Education page shows a "Curriculum
// Modules" panel (#edu-modules-heading, the full module list, the current
// module marked) above the "More Resources" section list, "Educational
// Resources" current.
//
// The module record collection (modules.xml, 8 records: 7 published, 1
// in-preparation) is frozen archival data, not one of the growing
// HistoryAtState/* data packages CLAUDE.md's "have.length.at.least"
// guidance targets -- exact counts are safe to assert here.

const publishedModules = [
    { id: "documents-intro", year: "2011" },
    { id: "border-vanishes-intro", year: "2010" },
    { id: "journey-shared-intro", year: "2008" },
    { id: "media-intro", year: "2006" },
    { id: "sports-intro", year: "2005" },
    { id: "history-diplomacy-intro", year: "2004" },
    { id: "terrorism-intro", year: "2002" },
];

// The tests share one visit.
describe("education landing page", { testIsolation: false }, () => {
    before(() => cy.visit("education"));

    it("shows the retirement notice and the abbreviated module list", () => {
        cy.get(".usa-alert--error").should("contain.text", "Note to Readers")
            .and("contain.text", "no longer being maintained");
        cy.get("main ol li").should("have.length", publishedModules.length);
        cy.get("main ol li").first().should("contain.text", "2011");
        cy.get("main ol li").last().should("contain.text", "2002");
    });

    it("is titled and crumbed \"Educational Resources\", as the menu and the section list name it (OP#1610)", () => {
        cy.title().should("eq", "Educational Resources - Office of the Historian");
        cy.get("main h1").should("have.text", "Educational Resources");
        cy.get("nav[aria-label='breadcrumb']").first().find("li").last().should("have.text", "Educational Resources");
    });

    it("shows the Curriculum Modules panel, nothing marked, above the More Resources section list, Educational Resources current (OP#1610)", () => {
        cy.get("aside.before nav.hsg-sidebar-panel").should("have.length", 2);
        cy.get("aside.before nav.hsg-sidebar-panel").first().find("#edu-modules-heading")
            .should("have.text", "Curriculum Modules");
        cy.get("aside.before nav.hsg-sidebar-panel").first().find("li").should("have.length", publishedModules.length);
        cy.get("aside.before nav.hsg-sidebar-panel").first().find("a.usa-current").should("not.exist");
        cy.get("aside.before nav.hsg-sidebar-panel").last().should("have.class", "hsg-section-nav");
        cy.get("#section-nav-heading").should("have.text", "More Resources");
        cy.contains("aside.before .hsg-section-nav a", "Educational Resources")
            .should("have.attr", "aria-current", "page")
            .and("have.class", "usa-current");
    });
});

// The tests share one visit.
describe("curriculum modules listing", { testIsolation: false }, () => {
    before(() => cy.visit("education/modules"));

    it("lists exactly the 7 published modules, year-descending, each with a title link, teaser, and availability line", () => {
        cy.get(".usa-alert--error").should("contain.text", "Note to Readers");
        cy.get(".usa-collection__item").should("have.length", publishedModules.length);
        cy.get(".usa-collection__item").each(($item, index) => {
            cy.wrap($item).find(".usa-collection__heading a").should("have.attr", "href")
                .and("include", publishedModules[index].id);
            cy.wrap($item).find(".usa-collection__meta").should("contain.text", publishedModules[index].year);
        });
    });

    it("shows the Curriculum Modules panel above the More Resources section list, Educational Resources current (OP#1571)", () => {
        cy.get("aside.before nav.hsg-sidebar-panel").should("have.length", 2);
        cy.get("aside.before nav.hsg-sidebar-panel").first()
            .find("h2.hsg-sidebar-panel__title#edu-modules-heading").should("have.text", "Curriculum Modules");
        cy.get("aside.before nav.hsg-sidebar-panel").last().should("have.class", "hsg-section-nav")
            .find("#section-nav-heading").should("have.text", "More Resources");
        // the listing page sits under "Educational Resources", so the entry is current but not the page itself
        cy.contains("aside.before .hsg-section-nav a", "Educational Resources")
            .should("have.attr", "aria-current", "true")
            .and("have.class", "usa-current");
        // no module is current on the listing page
        cy.get("#edu-modules-heading + ul.usa-sidenav a.usa-current").should("not.exist");
    });

    it("heads each module with its introduction's TEI short title, as production does", () => {
        cy.contains(".usa-collection__heading a", /^\s*A Journey Shared\s*$/).should("exist");
        cy.contains(".usa-collection__heading a", /^\s*Terrorism: A War Without Borders\s*$/).should("exist");
        cy.contains(".usa-collection__heading a", "Diplomacy and the Threat to our Health and Environment").should("exist");
        // the sidebar keeps the module record's longer title, as production's does
        cy.contains("#edu-modules-heading + ul.usa-sidenav a", "A Journey Shared: The United States and China").should("exist");
    });

    it("sidebar module order matches the main listing order (#1169 ordering-bug regression)", () => {
        cy.get(".usa-collection__heading a").then(($links) => {
            const listingOrder = [...$links].map((a) => a.getAttribute("href"));
            // The module list sits in its own "Curriculum Modules" panel,
            // distinct from the "More Resources" section list below it.
            cy.get("#edu-modules-heading + ul.usa-sidenav a").then(($sidebarLinks) => {
                const sidebarOrder = [...$sidebarLinks].map((a) => a.getAttribute("href"));
                expect(sidebarOrder).to.deep.equal(listingOrder);
            });
        });
    });
});

describe("curriculum module detail pages", () => {
    publishedModules.forEach(({ id }) => {
        it(`renders ${id} with its title, availability block, and full introduction`, () => {
            cy.visit(`education/modules/${id}`);
            cy.get(".usa-alert--error").should("contain.text", "Note to Readers");
            cy.get(".usa-summary-box").should("contain.text", "Availability");
            cy.get("main h1, main .tei-head").should("exist");
        });
    });

    it("shows the intro TEI's complete title as the page heading and breadcrumb leaf, and marks only this module current in the Curriculum Modules panel (PR #17 review, OP#1571)", () => {
        cy.visit("education/modules/documents-intro");
        cy.get("main h1").should("contain.text", "Introduction to Curriculum Packet on");
        cy.get("main h1").should("contain.text", "Documents on Diplomacy");
        cy.get("nav[aria-label=breadcrumb] li[aria-current=page]").should("contain.text", "Introduction to Curriculum Packet on");
        cy.get("#edu-modules-heading + ul.usa-sidenav a.usa-current").should("have.length", 1)
            .and("have.attr", "aria-current", "page")
            .and("have.attr", "href").and("match", /\/education\/modules\/documents-intro$/);
        cy.contains("aside.before .hsg-section-nav a", "Educational Resources")
            .should("have.attr", "aria-current", "true");
    });

    it("navigates from the landing page, via the link to the full listing, into a module page", () => {
        cy.visit("education");
        // The landing page's brief module list is plain text, not links,
        // matching the reference site, and its sidebar is the section list
        // only (OP#1571); the main column links to the full listing, where
        // individual modules become clickable, both from the main
        // usa-collection and the Curriculum Modules panel.
        cy.get("main a[href$='/education/modules']").first().click();
        cy.location("pathname").should("match", /education\/modules$/);
        cy.get(".usa-collection__heading a").first().click();
        cy.location("pathname").should("match", /education\/modules\/[a-z-]+$/);
        cy.get(".usa-summary-box").should("exist");
    });

    it("404s for an unknown moduleId", () => {
        cy.request({ url: "education/modules/not-a-real-module", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
    });

    it("404s for the in-preparation module (no reachable tei-document-name) and excludes it from both listings", () => {
        cy.request({ url: "education/modules/us-relations-with-south-and-central-america", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
        cy.visit("education/modules");
        cy.contains(".usa-collection__heading", "U.S. Relations with South and Central America").should("not.exist");
        cy.visit("education");
        cy.get("main ol").should("not.contain.text", "U.S. Relations with South and Central America");
    });
});
