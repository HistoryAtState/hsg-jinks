// One label for the visits pages (OP#1533): sidebar, main menu, breadcrumb,
// <title> and H1 all read "Visits by Foreign Leaders", with the year or
// country added to the H1 on listing pages. hsg-shell mixed in "Visits by
// Foreign Heads of State" and "Visits By Foreign Leaders". The listing
// breadcrumb ends in the year or country alone, as in production.

const LABEL = "Visits by Foreign Leaders";
const text = ($el) => $el.text().replace(/\s+/g, " ").trim();

describe("visits page labels", () => {
    [
        ["departmenthistory/visits", LABEL],
        ["departmenthistory/visits/1990", `${LABEL} in 1990`],
        ["departmenthistory/visits/albania", `${LABEL} of Albania`],
    ].forEach(([path, heading]) => {
        it(`/${path}`, () => {
            cy.visit(path);
            cy.get("main h1").filter(":visible").first().should(($h1) => expect(text($h1)).to.eq(heading));
            cy.title().should("contain", `${heading.replace(/^Visits by Foreign Leaders (in|of) /, "")}`).and("contain", LABEL);
            cy.get('nav[aria-label="breadcrumb"] li').last().should(($li) => expect(text($li)).to.eq(heading.replace(/^Visits by Foreign Leaders (in|of) /, "")));
            // Retried: without server-rendered labels (OP#1522) the menu shows
            // the i18n key until the locale file has loaded.
            cy.get(`aside a[href$="/departmenthistory/visits"], .usa-nav a[href$="/departmenthistory/visits"]`)
                .should(($links) => {
                    expect($links.length).to.be.at.least(2);
                    $links.each((_, link) => expect(text(Cypress.$(link))).to.eq(LABEL));
                });
            cy.get("body").should("not.contain.text", "Heads of State").and("not.contain.text", "Visits By");
        });
    });
});
