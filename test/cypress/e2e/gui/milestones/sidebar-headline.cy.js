// The Milestones sidebar is headed "Contents" above its panel, as a FRUS
// volume's (OP#1570, OP#1559); no headline inside the panel.

describe("milestones sidebar headline", () => {
    ["milestones", "milestones/all", "milestones/1977-1980", "milestones/1977-1980/camp-david"].forEach((path) => {
        it(`/${path}`, () => {
            cy.visit(path);
            cy.get("aside.before #milestones-toc-heading")
                .should("have.prop", "tagName", "H2")
                .and("have.class", "hsg-frus__sidebar-title")
                .and("have.text", "Contents")
                .next()
                .should("match", 'nav.toc[aria-labelledby="milestones-toc-heading"]')
                .within(() => {
                    cy.get("h1, h2, h3, h4, h5, h6").should("not.exist");
                });
            cy.get("aside.before").should("not.contain.text", "Milestones");
        });
    });
});
