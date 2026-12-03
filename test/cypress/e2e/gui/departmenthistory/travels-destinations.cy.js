// The travels destination lists keep one entry per distinct label and id,
// as production does: variant labels that share an id ("China" and
// "China, People's Republic of") each stay listed, both linking to the
// same listing. Travels data only grows, so counts are lower bounds.

const destinations = (role) => `main li.usa-collection__item > a[href*="/departmenthistory/travels/${role}/"]`;

describe("travels destinations", () => {
    [
        ["president", 120],
        ["secretary", 190],
    ].forEach(([role, atLeast]) => {
        it(`${role}: variant labels kept`, () => {
            cy.visit(`departmenthistory/travels/${role}`);
            cy.get(destinations(role)).should("have.length.at.least", atLeast);
            [
                ["China", "china"],
                ["China, People’s Republic of", "china"],
                ["U.S.S.R.", "russia"],
                ["Korea, South", "korea-south"],
                ["United Kingdom (Wales)", "united-kingdom"],
            ].forEach(([label, id]) => {
                cy.get(destinations(role))
                    .filter((_, a) => a.textContent.trim() === label)
                    .should("have.length", 1)
                    .and("have.attr", "href")
                    .and("match", new RegExp(`/travels/${role}/${id}$`));
            });
        });
    });

    it("secretary breadcrumb reads 'Travels of the Secretary'", () => {
        cy.visit("departmenthistory/travels/secretary");
        cy.get('nav[aria-label="breadcrumb"] li').last().should("have.text", "Travels of the Secretary");
        cy.visit("departmenthistory/travels/secretary/kerry-john-forbes");
        cy.get('nav[aria-label="breadcrumb"] li').eq(-2).should("contain.text", "Travels of the Secretary").and("not.contain.text", "of State");
    });
});
