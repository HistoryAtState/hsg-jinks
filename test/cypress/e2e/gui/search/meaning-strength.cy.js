// In hybrid mode, a meaning match is listed only when it is strong enough:
// 4 of 5 dots or more by default (srch:meaning-dots, $srch:STRENGTH_DEFAULT),
// or what a meaning-strength in the address sets (1 to 5; Search Options has no
// control for it for now). Results the
// keywords also find are listed whatever their meaning score. The searches
// are scoped to frus1981-88v05, which holds the Chernobyl documents, so they
// read the same on CI's volumes and the full corpus.

const dots = ($chip) => $chip.find(".hsg-found-by__dots i.on").length;
const chernobyl = "search?q=nuclear+accident+in+Ukraine&within=documents&volume-id=frus1981-88v05&mode=hybrid";
const count = () => cy.get("body").then(($body) => $body.find(".usa-collection__item").length);

// A hybrid search is not cached, so every visit here runs one. These two
// share the visit of the default page; the second leaves it and comes last.
describe("meaning strength, from the default", { testIsolation: false }, () => {
    before(() => cy.visit(chernobyl));

    it("lists only meaning matches of 4 of 5 or more by default, and says so", () => {
        cy.get(".usa-collection__item").should("have.length.at.least", 1).each(($item) => {
            const $meaning = $item.find(".hsg-found-by__chip--meaning");
            if ($meaning.length && !$item.find(".hsg-found-by__chip--keywords").length) {
                expect(dots($meaning), "a meaning-only match's dots").to.be.at.least(4);
            }
        });
        cy.get(".hsg-results-summary").should("contain.text", "Meaning matches under 4 of 5 are left out.");
        cy.get(".hsg-applied-filter").should("not.contain.text", "Meaning strength");
    });

    it("lists more as the strength is lowered", () => {
        count().then((strong) => {
            cy.visit(`${chernobyl}&meaning-strength=3`);
            count().then((fair) => {
                expect(fair).to.be.at.least(strong);
                cy.visit(`${chernobyl}&meaning-strength=1&per-page=50`);
                count().should("be.at.least", fair);
                cy.get(".hsg-results-summary").should("not.contain.text", "are left out");
            });
        });
    });
});

describe("meaning strength", () => {
    it("finds nothing for a nonsense word at the default strength", () => {
        cy.visit("search?q=qwxzvbt&within=documents&volume-id=frus1981-88v05&mode=hybrid");
        cy.get(".usa-collection__item").should("not.exist");
        cy.get(".hsg-results-summary").invoke("text").should("match", /^No results were found .*Meaning matches under 4 of 5 are left out\.$/s);
    });

    it("shows a strength other than the default as a filter, whose X restores the default", () => {
        cy.visit(`${chernobyl}&meaning-strength=3`);
        cy.get(".hsg-applied-filter").contains("Meaning strength: 3+").click();
        cy.location("search").should("not.include", "meaning-strength=").and("include", "mode=hybrid");
    });

    it("keeps the strength through pagination", () => {
        cy.visit("search?q=Kissinger&within=documents&mode=hybrid&meaning-strength=2");
        cy.get(".usa-pagination a[href*='start=11']").first().should("have.attr", "href").and("include", "meaning-strength=2");
    });

    it("has no control, but keeps a strength from the address as the search changes", () => {
        cy.visit(`${chernobyl}&meaning-strength=3`);
        cy.get(".hsg-search-options").should("have.attr", "open");
        cy.get(".hsg-search-options__panel").should("not.contain.text", "Strength");
        cy.get(".hsg-search-options input[type='radio'][name='meaning-strength']").should("not.exist");
        cy.get("[data-hsg-search-state]").should("have.text", "Keywords and meaning (strength 3+)");
        cy.contains(".hsg-search-options button[type='submit']", "Apply options").click();
        cy.location("search").should("include", "meaning-strength=3").and("include", "mode=hybrid");
    });

    it("leaves the default strength out of the address", () => {
        cy.visit("search?q=cuba&mode=hybrid");
        cy.get("input[name='meaning-strength']").should("not.exist");
        cy.get("form#hsg-search").submit();
        cy.location("search").should("include", "mode=hybrid").and("not.include", "meaning-strength=");
    });
});
