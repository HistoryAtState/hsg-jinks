// Every sidebar, left or right, in every section, has one width: the
// USWDS 3 + 6 + 3 split, 302px at a 1440px window (--hsg-sidebar-width).

const pages = [
    "/about",
    "/departmenthistory",
    "/departmenthistory/short-history",
    "/countries/afghanistan",
    "/milestones/1750-1775",
    "/education/modules",
    "/tags",
    "/developer",
    "/historicaldocuments/frus-history",
    "/historicaldocuments/frus1977-80v27",
    "/historicaldocuments/frus1977-80v27/d1",
];

describe("sidebar width", () => {
    pages.forEach((path) => {
        it(`is the shared width on ${path}`, () => {
            cy.viewport(1440, 900);
            cy.visit(path);
            cy.get(".sticky-layout > aside").filter(":visible").should("have.length.at.least", 1)
                .each(($aside) => {
                    expect($aside[0].getBoundingClientRect().width).to.be.closeTo(302, 2);
                });
        });
    });
});
