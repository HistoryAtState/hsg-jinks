// Every keyword match has a Keywords chip whose five dots compare its score with
// the best keyword score of the same search (srch:keyword-dots), and Search
// Options' "Keyword strength" (All, 2+, 3+, 4+, 5) lists only the keyword
// matches with that many dots or more, in either method and in any sort
// order. All is the default and leaves the address alone.

const dots = ($chip) => $chip.find(".hsg-found-by__dots i.on").length;
const kissinger = "search?q=Kissinger&within=documents";
const count = () => cy.get(".search-count").invoke("text").then((text) => Number(text.replace(/,/g, "")));

describe("keyword strength", () => {
    it("gives every keyword result a Keywords chip, five dots for the best match", () => {
        cy.visit(kissinger);
        cy.get(".usa-collection__item").first().find(".hsg-found-by__chip--keywords").then(($chip) => {
            expect(dots($chip), "the best match's dots").to.eq(5);
        });
        cy.get(".hsg-found-by__chip--keywords").each(($chip) => {
            expect(dots($chip)).to.be.within(1, 5);
            expect($chip.find(".usa-sr-only").text()).to.match(/^: [1-5] of 5$/);
        });
    });

    it("lists only matches with as many dots or more, and says so", () => {
        cy.visit(kissinger);
        count().then((all) => {
            cy.visit(`${kissinger}&keyword-strength=3`);
            count().should("be.at.most", all).and("be.at.least", 1);
            cy.get(".hsg-found-by__chip--keywords").each(($chip) => {
                expect(dots($chip)).to.be.at.least(3);
            });
            cy.get(".hsg-results-summary").should("contain.text", "Keyword matches under 3 of 5 are left out.");
        });
    });

    it("applies to results sorted by date", () => {
        ["date-asc", "date-desc"].forEach((sort) => {
            cy.visit(`${kissinger}&sort-by=${sort}&keyword-strength=4`);
            cy.get(".usa-collection__item").should("have.length.at.least", 1);
            cy.get(".hsg-found-by__chip--keywords").each(($chip) => {
                expect(dots($chip)).to.be.at.least(4);
            });
        });
    });

    it("shows a strength other than the default as a filter, whose X restores the default", () => {
        cy.visit(`${kissinger}&keyword-strength=3`);
        cy.get(".hsg-applied-filter").contains("Keyword strength: 3+").click();
        cy.location("search").should("not.include", "keyword-strength=");
        cy.get(".hsg-results-summary").should("not.contain.text", "Keyword matches under");
    });

    it("keeps the strength through pagination", () => {
        cy.visit(`${kissinger}&keyword-strength=2`);
        cy.get(".usa-pagination a[href*='start=11']").first().should("have.attr", "href").and("include", "keyword-strength=2");
    });

    it("in hybrid mode, lists a keyword-only match only at the keyword strength", () => {
        cy.visit("search?q=nuclear+accident+in+Ukraine&within=documents&volume-id=frus1981-88v05&mode=hybrid&keyword-strength=4");
        cy.get(".usa-collection__item").each(($item) => {
            const $words = $item.find(".hsg-found-by__chip--keywords");
            const $meaning = $item.find(".hsg-found-by__chip--meaning");
            if ($words.length && !$meaning.length) {
                expect(dots($words), "a keyword-only match's dots").to.be.at.least(4);
            }
        });
    });

    it("offers the setting in either method, and leaves the default out of the address", () => {
        cy.visit("search?q=cuba");
        cy.get(".hsg-search-options").then(($d) => { $d[0].open = true; });
        cy.get(".hsg-search-option--keyword-strength").should("not.be.disabled");
        cy.get(".hsg-search-option--keyword-strength .hsg-strength__button")
            .then(($b) => expect([...$b].map((x) => x.textContent)).to.deep.eq(["All", "2+", "3+", "4+", "5"]));
        cy.get("#keyword-strength-1").should("be.checked");
        cy.get("[data-hsg-keyword-strength-state]").should("have.text", "All keyword matches (default)");
        cy.get("label[for='keyword-strength-3']").click();
        cy.get("#keyword-strength-3").should("be.checked");
        cy.get("[data-hsg-search-state]").should("have.text", "Keywords · Keyword strength 3+");
        cy.get(".hsg-keyword-strength__dots i.on").should("have.length", 3);
        cy.get("[data-hsg-keyword-strength-state]").should("have.text", "3 of 5 or more");
        cy.get("#mode-hybrid").check({ force: true });
        cy.get(".hsg-search-option--keyword-strength").should("not.be.disabled");
        cy.get("[data-hsg-search-state]").should("have.text", "Keywords and meaning · Keyword strength 3+");
        cy.get("label[for='keyword-strength-1']").click();
        cy.get("form#hsg-search").submit();
        cy.location("search").should("not.include", "keyword-strength=");
    });
});
