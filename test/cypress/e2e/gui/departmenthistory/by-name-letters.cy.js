// The by-name letter row wraps like production's pills instead of running
// off the right edge, and the letter pages carry only previous/next links,
// as on history.state.gov. body has overflow-x: hidden, so an overflowing
// row would not show as page scroll: check each link's box instead.

const viewports = [
    [1440, 900],
    [1024, 768],
    [390, 844],
];

const lettersSelector = 'main a[href*="/departmenthistory/people/by-name/"]';

const expectWithinViewport = ($els) => {
    Cypress._.each($els, (el) => {
        const width = el.ownerDocument.documentElement.clientWidth;
        const rect = el.getBoundingClientRect();
        expect(rect.left, `${el.textContent.trim()} left`).to.be.at.least(0);
        expect(rect.right, `${el.textContent.trim()} right`).to.be.at.most(width);
    });
};

describe("by-name letters", () => {
    viewports.forEach(([width, height]) => {
        it(`index row wraps with every letter visible at ${width}px`, () => {
            cy.viewport(width, height);
            cy.visit("departmenthistory/people/by-name");
            cy.get("main .usa-button-group a").should("have.length.at.least", 20).then(expectWithinViewport);
            cy.get("main .usa-button-group").then(($ul) => {
                expect($ul[0].scrollWidth).to.be.at.most($ul[0].clientWidth);
            });
        });

        it(`letter page has no overflowing links at ${width}px`, () => {
            cy.viewport(width, height);
            cy.visit("departmenthistory/people/by-name/a");
            cy.get(lettersSelector).then(expectWithinViewport);
            cy.get("main .usa-prose").then(($div) => {
                expect($div[0].scrollWidth).to.be.at.most($div[0].clientWidth);
            });
        });
    });

    it("letter page has no A-Z row, only previous/next", () => {
        cy.visit("departmenthistory/people/by-name/a");
        cy.get("main .usa-button-group").should("not.exist");
        cy.get("main .usa-pagination a").should("have.length", 1).and("have.attr", "href").and("match", /by-name\/b$/);
    });
});
