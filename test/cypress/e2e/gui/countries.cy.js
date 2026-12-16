// Covers #1129 "Read a country's diplomatic history and find its archives
// information" -- click-through across the section's two independent TEI
// collections (rdcr/countries, wwdai/archives), which is this section's
// distinguishing shape (#1095).

describe("the countries section", () => {
    it("browses from the landing page to a country article and back", () => {
        cy.visit("countries");
        cy.get("main h1").should("contain.text", "Countries");
        cy.contains("a", "all countries").click();
        cy.location("pathname").should("match", /countries\/all$/);

        cy.contains("a", "Japan").click();
        cy.location("pathname").should("match", /countries\/japan$/);
        cy.get("main h1").should("contain.text", "Japan");
        cy.get("nav[aria-label='breadcrumb']").first().within(() => {
            cy.contains("a", "Countries");
            cy.contains("li", "Japan");
        });
    });

    it("follows Related Resources into the matching archives article and back", () => {
        // OP#1571: only article pages have a right sidebar, a "Related
        // Resources" panel linking to the same country in the other
        // publication (when it exists). The other publication's index is
        // in the left section list, not repeated here (OP#1600).
        cy.visit("countries/japan");
        cy.get("aside.after nav.hsg-sidebar-panel #related-resources-heading").should("have.text", "Related Resources");
        cy.get("aside.after #related-resources-heading + ul a").should("have.length", 1);
        cy.get("aside.after #related-resources-heading + ul a").first()
            .should("have.text", "World Wide Diplomatic Archives Index: Japan")
            .click();
        cy.location("pathname").should("match", /countries\/archives\/japan$/);
        cy.get("main h1").should("contain.text", "World Wide Diplomatic Archives Index: Japan");
        cy.get("nav[aria-label='breadcrumb']").first().within(() => {
            cy.contains("a", "Countries");
            cy.contains("a", "Archives");
            cy.contains("li", "World Wide Diplomatic Archives Index: Japan");
        });

        cy.get("aside.after #related-resources-heading + ul a").should("have.length", 1).first()
            .should("have.attr", "href").and("match", /\/countries\/japan$/);
    });

    it("has no Related Resources panel where the other publication has no article", () => {
        // San Marino has no World Wide Diplomatic Archives Index article,
        // and Bhutan no country article. These pages raised a 500 on eXist
        // builds where doc() on a missing document is an error (Lars's crawl
        // of Dec 15 found 62 of them).
        cy.visit("countries/san-marino");
        cy.get("main h1").should("contain.text", "San Marino");
        cy.get("#related-resources-heading").should("not.exist");

        cy.visit("countries/archives/bhutan");
        cy.get("main h1").should("contain.text", "Bhutan");
        cy.get("#related-resources-heading").should("not.exist");
    });

    it("reaches the archives article via the archives index and its all-countries list", () => {
        cy.visit("countries/japan");
        cy.get("aside.before .hsg-section-nav a").contains("World Wide Diplomatic Archives Index")
            .click();
        cy.location("pathname").should("match", /countries\/archives$/);

        cy.contains("a", "all countries").click();
        cy.location("pathname").should("match", /countries\/archives\/all$/);

        cy.contains("a", "Japan").click();
        cy.location("pathname").should("match", /countries\/archives\/japan$/);
    });
});

describe("unknown or mistyped country URLs (#1130)", () => {
    it("gets a real 404 for an unknown country id", () => {
        cy.request({ url: "countries/nonexistent-country-xyz", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
    });

    it("gets a real 404 for an unknown archive id", () => {
        cy.request({ url: "countries/archives/nonexistent-country-xyz", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
    });

    it("resolves the reserved literal segments, never the {id} handler", () => {
        cy.request("countries/all").its("status").should("eq", 200);
        cy.request("countries/archives").its("status").should("eq", 200);
        cy.request("countries/archives/all").its("status").should("eq", 200);
    });
});
