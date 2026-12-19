// Lists of content are serif, like the pages they lead to (OP#1460): the
// people, conference, travels and education listings use USWDS's
// Collection component, which USWDS sets in its sans-serif "ui" role.
// Interface stays sans serif, such as the notice above the people lists.

const pages = [
    "departmenthistory/people/by-name/e",
    "departmenthistory/people/chiefsofmission/france",
    "departmenthistory/travels/secretary",
    "conferences",
    "education/modules",
];

describe("content list fonts", () => {
    pages.forEach((page) => {
        it(`sets the ${page} list in serif`, () => {
            cy.visit(page);
            cy.get("main .usa-prose .usa-collection")
                .find(".usa-collection__heading, .usa-collection__description, .usa-collection__meta, .usa-collection__meta-item")
                .should("have.length.at.least", 1)
                .each(($el) => {
                    expect($el.css("font-family"), $el.text().trim().slice(0, 40)).to.match(/Merriweather/);
                });
        });
    });

    it("keeps the notice above the people lists sans serif", () => {
        cy.visit("departmenthistory/people/by-name/e");
        cy.get("main .usa-alert__text").first()
            .should("have.css", "font-family").and("match", /Public Sans/);
    });
});
