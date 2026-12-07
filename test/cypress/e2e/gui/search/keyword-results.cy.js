/// <reference types="cypress" />

// Every hit shows its Keyword Results, not only FRUS hits. The search runs
// field queries, which util:expand does not mark, so the non-FRUS hits
// once showed none, and Travels showed "Matching Trips: 0".
describe("Keyword Results on non-FRUS hits", () => {
    const sections = ["countries", "department", "conferences", "frus-history", "about", "retired"];

    sections.forEach((within) => {
        it(`shows Keyword Results on every hit within ${within}`, () => {
            cy.visit(`search?q=cuba&within=${within}`);
            cy.get(".usa-collection__item").should("have.length.at.least", 1).each(($item) => {
                cy.wrap($item).find(".hsg-snippet").should("have.length.at.least", 1);
            });
        });
    });

    it("marks the search term in a country article's snippets", () => {
        cy.visit("search?q=cuba&within=countries");
        cy.get('.usa-collection__item a[href$="/countries/cuba"]')
            .closest(".usa-collection__item")
            .find(".hsg-snippet")
            .first()
            .should("contain.text", "Cuba");
    });

    it("counts the matching trips of a Travels hit", () => {
        cy.visit("search?q=cuba&within=department&per-page=40");
        cy.get("dt").filter(':contains("Matching Trips")').should("have.length.at.least", 1).each(($dt) => {
            expect(Number($dt.next("dd").text())).to.be.at.least(1);
        });
    });
});

// Snippet quality: matches close together share one snippet instead of
// each repeating the passage, context is cut at word boundaries, and no
// card shows the same snippet twice. frus1981-88v05 Document 220 is the
// CIA report on Chernobyl, in CI's curated volumes.
describe("Keyword snippets", () => {
    const d220 = () =>
        cy.get('.usa-collection__item a[href$="/frus1981-88v05/d220"]').closest(".usa-collection__item");

    beforeEach(() => {
        cy.visit("search?q=nuclear+accident&within=documents&volume-id=frus1981-88v05&per-page=40");
    });

    it("shows no snippet twice on a card", () => {
        cy.get(".usa-collection__item").each(($item) => {
            const texts = [...$item.find(".hsg-snippet")].map((s) => s.textContent.replace(/\s+/g, " ").trim());
            expect(new Set(texts).size, texts.join(" | ")).to.equal(texts.length);
        });
    });

    it("highlights nearby matches in one snippet", () => {
        // "Soviet Nuclear Accident" in the heading: both words in one snippet
        d220()
            .find(".hsg-snippet")
            .filter((i, s) => s.querySelectorAll(".hi").length > 1)
            .should("have.length.at.least", 1);
    });

    it("cuts the context at word boundaries", () => {
        // every word next to a "..." cut appears as a whole word in the
        // document, so the cut never splits one ("DAMAGE ASS...", "...ibly")
        cy.request("historicaldocuments/frus1981-88v05/d220").its("body").then((html) => {
            const doc = new DOMParser().parseFromString(html, "text/html").querySelector("main").textContent.replace(/\s+/g, " ");
            const whole = (w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u").test(doc);
            d220().find(".hsg-snippet").should("have.length.at.least", 1).each(($s) => {
                const text = $s.text().replace(/\s+/g, " ").trim();
                const lead = text.match(/^\.\.\.([\p{L}\p{N}]+)/u);
                const tail = text.match(/([\p{L}\p{N}]+)\.\.\.$/u);
                if (lead) expect(whole(lead[1]), `"${lead[1]}" at the start of: ${text}`).to.be.true;
                if (tail) expect(whole(tail[1]), `"${tail[1]}" at the end of: ${text}`).to.be.true;
            });
        });
    });

    it("wraps a snippet instead of hiding its match under an ellipsis", () => {
        cy.get(".hsg-snippet").first().should("have.css", "white-space", "normal");
    });
});
