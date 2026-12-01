// Unordered lists in page content show their bullets, as on the reference
// site (OP#1550). The About pages used USWDS icon lists, which have none, and
// a country article's "Resources" (a TEI listBibl) rendered its entries as
// inline text in one ul.

const bulleted = (selector) => {
    cy.get(selector).should("have.css", "list-style-type", "disc")
        .children("li").should("have.length.at.least", 1).each(($li) => {
            expect(getComputedStyle($li[0]).display).to.eq("list-item");
        });
};

describe("bulleted lists in page content", () => {
    it("Reports to Congress", () => {
        cy.visit("about/reports");
        bulleted("main .usa-prose ul.usa-list");
    });

    it("Contact Us", () => {
        cy.visit("about/contact-us");
        bulleted("main .usa-prose ul.usa-list");
        cy.get("main .usa-prose ul.usa-list > li").should("have.length", 5);
    });

    it("a country article's Resources", () => {
        cy.visit("countries/armenia");
        bulleted("main ul.tei-listBibl");
        cy.get("main ul.tei-listBibl > li").first().should("contain.text", "Department of State Country Information");
    });
});
