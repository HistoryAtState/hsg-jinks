// In hybrid mode, a meaning match is listed only when it is strong enough:
// 4 of 5 dots or more by default (srch:meaning-dots, $srch:STRENGTH_DEFAULT),
// or what Search Options' "Meaning strength" sets (All, 2+, 3+, 4+, 5). Results the
// keywords also find are listed whatever their meaning score. The searches
// are scoped to frus1981-88v05, which holds the Chernobyl documents, so they
// read the same on CI's volumes and the full corpus.

const dots = ($chip) => $chip.find(".hsg-found-by__dots i.on").length;
const chernobyl = "search?q=nuclear+accident+in+Ukraine&within=documents&volume-id=frus1981-88v05&mode=hybrid";
const count = () => cy.get("body").then(($body) => $body.find(".usa-collection__item").length);

describe("meaning strength", () => {
    it("lists only meaning matches of 4 of 5 or more by default, and says so", () => {
        cy.visit(chernobyl);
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
        cy.visit(chernobyl);
        count().then((strong) => {
            cy.visit(`${chernobyl}&meaning-strength=3`);
            count().then((fair) => {
                expect(fair).to.be.at.least(strong);
                cy.visit(`${chernobyl}&meaning-strength=1&per-page=50`);
                count().should("be.at.least", fair);
            });
        });
        cy.visit(`${chernobyl}&meaning-strength=1`);
        cy.get(".hsg-results-summary").should("not.contain.text", "are left out");
    });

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

    it("offers the setting under Keywords and meaning, for that method only", () => {
        cy.visit("search?q=cuba");
        cy.get(".hsg-search-options").then(($d) => { $d[0].open = true; });
        // no code comment leaks into the panel as text
        cy.get(".hsg-search-options__panel").should("not.contain.text", "(:");
        cy.get(".hsg-search-option--strength").should("be.disabled");
        cy.get(".hsg-search-option--strength .hsg-strength__button").then(($b) => expect([...$b].map((x) => x.textContent)).to.deep.eq(["All", "2+", "3+", "4+", "5"]));
        cy.get("#strength-4").should("be.checked");
        // the buttons fill their group, with no label margin above them
        cy.get(".hsg-strength__buttons").then(($g) => {
            const group = $g[0].getBoundingClientRect();
            const button = $g[0].querySelector(".hsg-strength__button").getBoundingClientRect();
            expect(button.top - group.top, "space above the buttons").to.be.lessThan(2);
        });
        cy.get("#mode-hybrid").check({ force: true });
        cy.get(".hsg-search-option--strength").should("not.be.disabled");
        cy.get("label[for='strength-3']").click();
        cy.get("#strength-3").should("be.checked");
        cy.get("[data-hsg-search-state]").should("have.text", "Keywords and meaning (strength 3+)");
        cy.get(".hsg-strength__dots i.on").should("have.length", 3);
        cy.get("[data-hsg-strength-state]").should("have.text", "3 of 5 or more");
        cy.get("label[for='strength-4']").click();
        cy.get("[data-hsg-search-state]").should("have.text", "Keywords and meaning");
        cy.get("[data-hsg-strength-state]").should("have.text", "4 of 5 or more (default)");
        cy.get("#mode-keyword").check({ force: true });
        cy.get(".hsg-search-option--strength").should("be.disabled");
    });

    it("leaves the default strength out of the address", () => {
        cy.visit("search?q=cuba&mode=hybrid");
        cy.get("#strength-4").should("be.checked");
        cy.get("form#hsg-search").submit();
        cy.location("search").should("include", "mode=hybrid").and("not.include", "meaning-strength=");
    });
});
