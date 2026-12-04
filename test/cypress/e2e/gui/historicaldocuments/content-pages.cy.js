// The data-driven statics of the section (content-page.html, OP#1313) show
// their division head as the page title. Of them, only About FRUS has the
// Explore (formerly Administrations) panel in the right sidebar (OP#1467,
// OP#1602). The rule hiding the duplicate head of
// monograph sections must leave the title alone.

const CONTENT_PAGES = [
    ["about-frus", "About the Foreign Relations of the United States Series"],
    ["citing-frus", "Citing the Foreign Relations series"],
    ["other-electronic-resources", "Electronic Resources for U.S. Foreign Relations"],
    ["pre-1861", "Pre-1861 U.S. foreign relations materials"],
];

describe("historical documents content pages", () => {
    // Both tests of a page only read it, so they share one visit.
    CONTENT_PAGES.forEach(([page, title]) => describe(page, { testIsolation: false }, () => {
        before(() => cy.visit(`historicaldocuments/${page}`));

        it(`shows the title on ${page}`, () => {
            cy.get("main h1", { timeout: 15000 }).should("have.length", 1).and("be.visible").and("contain.text", title);
        });

        it(`shows the Explore panel on ${page} only if it is About FRUS`, () => {
            // hsg:administrations-panel; the links themselves are listed in
            // about-frus.cy.js.
            if (page === "about-frus") {
                cy.get("aside.after", { timeout: 15000 }).within(() => {
                    cy.contains("h2", "Explore").should("be.visible");
                    cy.get("li a").first().should("have.text", "Kennedy Administration");
                    cy.get("li a").last().should("have.text", "All Administrations");
                });
            } else {
                cy.get("main h1", { timeout: 15000 }).should("exist");
                cy.get(".hsg-frus__administrations").should("not.exist");
            }
        });
    }));

    it("still hides the duplicate head on a monograph section", () => {
        // about:monograph-section-content renders the head as the page h1;
        // the division's own copy stays hidden.
        cy.visit("about/hac/december-1996");
        cy.get("main h1:visible", { timeout: 15000 }).should("have.length", 1).and("have.text", "December 1996");
    });
});
