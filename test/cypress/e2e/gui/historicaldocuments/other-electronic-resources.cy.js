// The "Other Electronic Resources" static resource-list page (OP#1300),
// reference parity with hsg-shell:
// https://history.state.gov/historicaldocuments/other-electronic-resources
//
// Purely static content, so exact assertions are fine here.

// The tests share one visit.
describe("the other-electronic-resources page", { testIsolation: false }, () => {
    before(() => cy.visit("historicaldocuments/other-electronic-resources"));

    it("returns HTTP 200", () => {
        cy.request("historicaldocuments/other-electronic-resources").its("status").should("eq", 200);
    });

    it("shows the article heading and introduction", () => {
        cy.get("main h1", { timeout: 15000 })
            .should("have.text", "Electronic Resources for U.S. Foreign Relations");
        cy.get("main").should("contain.text", "primary source materials relating to U.S. foreign relations");
    });

    it("lists all eight resource categories", () => {
        cy.get("main h2").should("have.length", 8);
        cy.get("main h2").first().should("have.text", "Declassified Document Collections");
        cy.get("main h2").last().should("have.text", "Pre-1861 Resources");
    });

    it("links the three declassified document collections", () => {
        cy.get("main h2").first().next("ul").find("li a").should("have.length", 3);
    });

    it("links the CIA reading room at its current address, as hsg-shell does", () => {
        cy.get("main h2").first().next("ul").find("li a").first()
            .should("have.attr", "href", "https://www.cia.gov/readingroom/")
            .and("contain.text", "Freedom of Information Act Electronic Reading Room");
        cy.get("main a[href*='dod.mil']").should("not.exist");
    });

    it("links the Pre-1861 Resources entry to the pre-1861 page", () => {
        cy.get("main ul a[href$='/historicaldocuments/pre-1861']", { timeout: 15000 }).should("exist");
    });

    it("lists the Historical Documents section in the left sidebar, this page marked (OP#1571)", () => {
        cy.get("aside.before .hsg-section-nav .hsg-sidebar-panel__title", { timeout: 15000 })
            .should("have.text", "Historical Documents");
        cy.get("aside.before .hsg-section-nav a[aria-current]").should("have.text", "Other Electronic Resources");
        cy.get(".hsg-historicaldocuments-nav").should("not.exist");
    });
});
