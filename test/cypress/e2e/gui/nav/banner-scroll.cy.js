// The government banner scrolls out of view while the rest of the sticky page
// header stays pinned (OP#1525): the header sticks at minus the banner's
// measured height (hsg-theme.css). Expanded, the banner's height varies too
// much to offset, so the header is not pinned and scrolls away whole.

const PAGE = "historicaldocuments/about-frus";

const rect = (selector) => cy.get(selector).then(($el) => $el[0].getBoundingClientRect());

const scrolledAway = (navbarPinned) => {
    cy.window().then((win) => win.scrollTo({ top: 600, behavior: "instant" }));
    rect(".page-header .usa-banner").its("bottom").should("be.lte", 0);
    rect(".page-header .usa-navbar").then((navbar) => {
        if (navbarPinned) {
            expect(navbar.top, "navbar pinned at the top").to.be.closeTo(0, 1);
        } else {
            expect(navbar.bottom, "navbar scrolled away with the banner").to.be.lte(0);
        }
    });
    cy.window().then((win) => win.scrollTo({ top: 0, behavior: "instant" }));
    rect(".page-header .usa-banner").its("top").should("be.closeTo", 0, 1);
};

describe("government banner on a sticky-layout page", () => {
    [[390, 800], [1440, 900]].forEach(([width, height]) => {
        describe(`at ${width}px`, () => {
            beforeEach(() => {
                cy.viewport(width, height);
                cy.visit(PAGE);
            });

            it("scrolls away while the navbar stays pinned, and returns at the top", () => {
                scrolledAway(true);
            });

            it("scrolls away with the whole header when expanded", () => {
                cy.get(".usa-banner__button").click();
                cy.get(".usa-banner__content").should("be.visible");
                scrolledAway(false);
            });
        });
    });
});
