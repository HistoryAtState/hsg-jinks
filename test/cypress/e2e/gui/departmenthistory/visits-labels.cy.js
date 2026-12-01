// One label for the visits pages (OP#1533): sidebar, main menu, breadcrumb,
// <title> and H1 all read "Visits by Foreign Leaders", with the year or
// country added on listing pages. hsg-shell mixed in "Visits by Foreign Heads
// of State" and "Visits By Foreign Leaders".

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
            cy.get('nav[aria-label="breadcrumb"] li').last().should(($li) => expect(text($li)).to.eq(heading));
            cy.get(`aside a[href$="/departmenthistory/visits"], .usa-nav a[href$="/departmenthistory/visits"]`)
                .should("have.length.at.least", 2)
                .each(($a) => expect(text($a)).to.eq(LABEL));
            cy.get("body").should("not.contain.text", "Heads of State").and("not.contain.text", "Visits By");
        });
    });
});
