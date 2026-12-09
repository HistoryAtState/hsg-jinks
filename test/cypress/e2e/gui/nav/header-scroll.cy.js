// The page header, government banner and all, scrolls away with the page,
// on every page and at every width (hsg-theme.css): pinned, it took too
// much of a desktop screen. It comes back at the top.

const rect = (selector) => cy.get(selector).then(($el) => $el[0].getBoundingClientRect());

describe("page header scrolls away", () => {
    [
        ["an interior page", "historicaldocuments/about-frus"],
        ["the home page", ""],
    ].forEach(([name, page]) => {
        [[390, 800], [1440, 900]].forEach(([width, height]) => {
            it(`on ${name} at ${width}px`, () => {
                cy.viewport(width, height);
                cy.visit(page);
                cy.get(".page-header").should("not.have.css", "position", "sticky");
                cy.window().then((win) => {
                    // short pages on CI's data: scroll just past the header
                    const header = win.document.querySelector(".page-header").getBoundingClientRect();
                    win.scrollTo({ top: header.bottom + 10, behavior: "instant" });
                });
                cy.window().its("scrollY").should("be.gt", 0);
                rect(".page-header").its("bottom").should("be.lte", 0);
                cy.window().then((win) => win.scrollTo({ top: 0, behavior: "instant" }));
                rect(".page-header .usa-banner").its("top").should("be.closeTo", 0, 1);
            });
        });
    });
});
