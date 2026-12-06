/// <reference types="cypress" />

// Every hit shows its Keyword Results, not only FRUS hits. The search runs
// field queries, which util:expand does not mark, so the non-FRUS hits
// once showed none, and Travels showed "Matching Trips: 0".
describe("Keyword Results on non-FRUS hits", () => {
    const sections = ["countries", "department", "conferences", "frus-history", "about", "retired"];

    sections.forEach((within) => {
        it(`shows Keyword Results on every hit within ${within}`, () => {
            cy.visit(`search?q=cuba&within=${within}`);
            cy.get(".usa-collection__item").should("have.length.at.least", 1).each(($item) => {
                cy.wrap($item).find(".hsg-snippet").should("have.length.at.least", 1);
            });
        });
    });

    it("marks the search term in a country article's snippets", () => {
        cy.visit("search?q=cuba&within=countries");
        cy.get('.usa-collection__item a[href$="/countries/cuba"]')
            .closest(".usa-collection__item")
            .find(".hsg-snippet")
            .first()
            .should("contain.text", "Cuba");
    });

    it("counts the matching trips of a Travels hit", () => {
        cy.visit("search?q=cuba&within=department&per-page=40");
        cy.get("dt").filter(':contains("Matching Trips")').should("have.length.at.least", 1).each(($dt) => {
            expect(Number($dt.next("dd").text())).to.be.at.least(1);
        });
    });
});
