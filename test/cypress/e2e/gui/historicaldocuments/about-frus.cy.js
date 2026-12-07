// The "About the Foreign Relations Series" static article page (OP#1291),
// reference parity with hsg-shell:
// https://history.state.gov/historicaldocuments/about-frus
//
// Purely static content, so exact assertions are fine here.

// The tests only read the page, so they share one visit.
describe("the about-frus page", { testIsolation: false }, () => {
    before(() => cy.visit("historicaldocuments/about-frus"));

    it("returns HTTP 200", () => {
        cy.request("historicaldocuments/about-frus").its("status").should("eq", 200);
    });

    it("shows the article heading and statutory basis", () => {
        cy.get("main h1", { timeout: 15000 })
            .should("have.text", "About the Foreign Relations of the United States Series")
            .and("be.visible");
        cy.get("main").should("contain.text", "Public Law 102-138");
    });

    it("links the FRUS series mention to the historicaldocuments landing page", () => {
        cy.get("main p a[href$='/historicaldocuments']", { timeout: 15000 }).should("exist");
    });

    it("shows the Explore panel in the right sidebar (OP#1467, OP#1602)", () => {
        cy.get("aside.after", { timeout: 15000 }).within(() => {
            cy.contains("h2", "Explore").should("be.visible");
            cy.contains("h3", "Recent Administrations");
            cy.get("li a").then(($a) => {
                const links = [...$a].map((a) => [
                    a.textContent.trim(),
                    a.getAttribute("href").replace(/^.*\/historicaldocuments/, ""),
                ]);
                expect(links).to.deep.eq([
                    ["Kennedy Administration", "/kennedy"],
                    ["Johnson Administration", "/johnson"],
                    ["Nixon-Ford Administrations", "/nixon-ford"],
                    ["Carter Administration", "/carter"],
                    ["Reagan Administration", "/reagan"],
                    ["G.H.W. Bush Administration", "/bush-ghw"],
                    ["Clinton Administration", "/clinton"],
                    ["G.W. Bush Administration", "/bush-gw"],
                    ["All Administrations", ""],
                ]);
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
            .should("have.attr", "href").and("match", /historicaldocuments\/about-frus$/);
        cy.get(".hsg-historicaldocuments-nav").should("not.exist");
    });
});
