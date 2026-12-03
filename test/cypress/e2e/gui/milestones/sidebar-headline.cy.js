// The Milestones sidebar is headed "Contents" above its panel, as a FRUS
// volume's (OP#1570, OP#1559); no headline inside the panel. Below the
// contents comes the "More Resources" section list, with "Key Milestones"
// current (OP#1571); no other "Milestones" headline appears.

describe("milestones sidebar headline", () => {
    [
        ["milestones", "page"],
        ["milestones/all", "true"],
        ["milestones/1977-1980", "true"],
        ["milestones/1977-1980/camp-david", "true"],
    ].forEach(([path, ariaCurrent]) => {
        it(`/${path}`, () => {
            cy.visit(path);
            cy.get("aside.before").children().first()
                .should("have.id", "milestones-toc-heading");
            cy.get("aside.before #milestones-toc-heading")
                .should("have.prop", "tagName", "H2")
                .and("have.class", "hsg-frus__sidebar-title")
                .and("have.text", "Contents")
                .next()
                .should("match", 'nav.toc[aria-labelledby="milestones-toc-heading"]')
                .within(() => {
                    cy.get("h1, h2, h3, h4, h5, h6").should("not.exist");
                })
                .next()
                .should("match", "nav.hsg-sidebar-panel.hsg-section-nav")
                .within(() => {
                    cy.get("h2#section-nav-heading").should("have.text", "More Resources");
                    cy.contains("a.usa-current", "Key Milestones")
                        .should("have.attr", "aria-current", ariaCurrent);
                });
            cy.get("aside.before h2").should("have.length", 2);
            cy.get("aside.before nav.toc").should("not.contain.text", "Milestones");
        });
    });
});
