// Running text uses the full width of the content column on every page
// type (OP#1562): the first paragraph is as wide as the column holding
// the page's h1, at a desktop and a tablet width.

const pages = [
    "/about/the-historian",
    "/departmenthistory/visits",
    "/departmenthistory/short-history/containmentandcoldwar",
    "/departmenthistory/people/kissinger-henry-a",
    "/countries/afghanistan",
    "/milestones/1750-1775/incidents",
    "/education/modules/documents-intro",
    "/historicaldocuments/about-frus",
    "/historicaldocuments/frus1981-88v05/d1",
    "/tags/people",
    "/conferences",
];

describe("full-width text", () => {
    [1440, 800].forEach((width) => {
        pages.forEach((path) => {
            it(`fills the column at ${width}px on ${path}`, () => {
                cy.viewport(width, 900);
                cy.visit(path);
                cy.get("main h1").filter(":visible").first().then(($h1) => {
                    const column = $h1[0].parentElement.getBoundingClientRect().width;
                    cy.get("main p").filter(":visible").then(($ps) => {
                        const p = [...$ps].find((el) => el.textContent.trim().length > 120 && !el.closest(".usa-alert, aside, .usa-card, td, li"));
                        expect(p, "a long paragraph").to.exist;
                        expect(p.getBoundingClientRect().width).to.be.closeTo(column, 2);
                    });
                });
            });
        });
    });
});
