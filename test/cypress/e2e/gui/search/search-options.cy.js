// The search options under the search field (option F, OP#1630): one
// "Search options" disclosure whose summary says what is on, with the
// search method (Keywords, or Keywords and meaning: hybrid) and the match
// "Matching" options "Word forms (stemming)" (stem), "Exact case" (case) and "Exact punctuation"
// (punct). Each searches a sibling of the
// hsg-fulltext field that the data packages define with its own analyzer
// chain (hsg-fulltext-stemmed, -cased, -punct, -literal).
//
// The form tests run everywhere. What the options find needs those fields,
// which need data packages with the option fields on an eXist with analyzer
// chains (eXist-db/exist#6916); without them the options find nothing new.
// So those tests run only when asked for:
// `cypress run --env searchOptions=true --spec test/cypress/e2e/gui/search/search-options.cy.js`.
// They search Historical Documents and compare counts with and without an
// option rather than pinning them, since the FRUS data grows (see CLAUDE.md).
//
// baseUrl is http://localhost:8080/exist/apps/hsg-jinks (cypress.config.cjs).
// Override for a remapped host port, e.g.
// `cypress run --config baseUrl=http://localhost:8097/exist/apps/hsg-jinks`.

const resultCount = (query) => {
    cy.visit(`search?within=documents&${query}`);
    return cy.get(".search-count").invoke("text").then((text) => Number(text.replace(/,/g, "")));
};

describe("the search options form", () => {
    it("is a closed disclosure holding the method and the three match options", () => {
        cy.visit("search");
        cy.get("details.hsg-search-options").should("not.have.attr", "open");
        cy.get(".hsg-search-options__label").should("have.text", "Search options");
        cy.get(".hsg-search-options__state").should("have.text", "Keywords");
        cy.get(".hsg-search-options legend").then(($l) => [...$l].map((l) => l.textContent.trim()))
            .should("deep.equal", ["Search method", "Keywords", "Meaning", "Matching"]);
        // the two strength rows, Keywords first, named for screen readers
        cy.get(".hsg-strength-row").then(($f) => [...$f].map((f) => f.getAttribute("aria-label")))
            .should("deep.equal", ["Keyword strength", "Meaning strength"]);
        cy.get(".hsg-search-options input[type='radio']")
            .then(($r) => [...$r].map((r) => `${r.name}=${r.value}`))
            .should("deep.equal", [
                "mode=keyword", "mode=hybrid",
                "keyword-strength=1", "keyword-strength=2", "keyword-strength=3", "keyword-strength=4", "keyword-strength=5",
                "meaning-strength=1", "meaning-strength=2", "meaning-strength=3", "meaning-strength=4", "meaning-strength=5",
            ]);
        cy.get(".hsg-search-options input[type='checkbox']")
            .then(($boxes) => [...$boxes].map((box) => box.name))
            .should("deep.equal", ["stem", "case", "punct"]);
        cy.get(".hsg-search-options input[type='checkbox']:checked").should("not.exist");
        cy.get("label[for='match-stem'] .hsg-search-option__effect").should("have.text", "+ Broadens");
        cy.get("label[for='match-case'] .hsg-search-option__effect").should("have.text", "\u2212 Narrows")
            .and("have.css", "color", "rgb(181, 9, 9)");
        cy.get("label[for='match-stem']").should("contain.text", "Word forms (stemming)");
    });

    it("stays closed on a results page with no options on", () => {
        cy.visit("search?q=salt&within=documents");
        cy.get("details.hsg-search-options").should("not.have.attr", "open");
    });

    it("opens on a results page with options on, says what is on, and ticks it inside", () => {
        cy.visit("search?q=salt&within=documents&case=yes&mode=hybrid");
        cy.get("details.hsg-search-options").should("have.attr", "open");
        cy.get(".hsg-search-options__state").should("be.visible").and("have.text", "Keywords and meaning \u00b7 Exact case on");
        cy.get("#mode-hybrid").should("be.checked");
        cy.get("#match-case").should("be.checked");
        cy.get("#match-stem, #match-punct").should("not.be.checked");
    });

    it("keeps the summary current as options change", () => {
        cy.visit("search?q=salt");
        cy.get(".hsg-search-options summary").click();
        cy.get("label[for='match-stem']").click();
        cy.get(".hsg-search-options__state").should("have.text", "Keywords \u00b7 Word forms on");
        cy.get("label[for='match-punct']").click();
        cy.get(".hsg-search-options__state").should("have.text", "Keywords \u00b7 Exact punctuation on");
        cy.get("label[for='mode-hybrid']").click();
        cy.get(".hsg-search-options__state").should("have.text", "Keywords and meaning \u00b7 Exact punctuation on");
    });

    it("resets the options, keeping the search", () => {
        cy.visit("search?q=salt&within=documents&case=yes&mode=hybrid");
        cy.contains(".hsg-search-options a", "Reset options").click();
        cy.location("search").should("eq", "?q=salt&within=documents");
        cy.get("#mode-keyword").should("be.checked");
        cy.get(".hsg-search-options input[type='checkbox']:checked").should("not.exist");
    });

    it("submits a ticked option as name=yes", () => {
        cy.visit("search?q=salt&within=documents");
        cy.get(".hsg-search-options summary").click();
        cy.get("label[for='match-case']").click();
        cy.get("#hsg-search button[type='submit']").click();
        cy.location("search").should("include", "case=yes");
        cy.get("#match-case").should("be.checked");
    });

    it("disables match word forms, so it isn't submitted, while case or punctuation is ticked", () => {
        cy.visit("search?q=negotiation&within=documents&stem=yes");
        cy.get("#match-stem").should("be.checked").and("not.be.disabled");
        cy.get("label[for='match-case']").click();
        cy.get("#match-stem").should("be.disabled").and("be.checked");
        cy.get("#hsg-search button[type='submit']").click();
        cy.location("search").should("include", "case=yes").and("not.include", "stem=");
        cy.get("label[for='match-case']").click();
        cy.get("#match-stem").should("not.be.disabled");
    });

    it("keeps the options that are on when paging", () => {
        cy.visit("search?q=negotiation&within=documents&stem=yes");
        cy.get("a.usa-pagination__next-page").first().click();
        cy.location("search").should("include", "start=11").and("include", "stem=yes");
        cy.get("#match-stem").should("be.checked");
    });

    it("has Reset options but no Apply options on the landing page, where Search runs the search", () => {
        cy.visit("search");
        cy.get(".hsg-search-options").then(($d) => { $d[0].open = true; });
        cy.contains(".hsg-search-options a.usa-button--outline", "Reset options");
        cy.get(".hsg-search-options__apply").should("not.exist");
    });

    it("applies the options with Apply options, keeping the keyword", () => {
        cy.visit("search?q=cuba&within=documents");
        cy.get(".hsg-search-options").then(($d) => { $d[0].open = true; });
        cy.contains(".hsg-search-options a.usa-button--outline", "Reset options");
        cy.get("label[for='keyword-strength-3']").click();
        cy.contains(".hsg-search-options button[type='submit']", "Apply options").click();
        cy.location("search").should("include", "keyword-strength=3").and("include", "q=cuba").and("include", "within=documents");
        cy.get("#keyword-strength-3").should("be.checked");
    });
});

(Cypress.env("searchOptions") ? describe : describe.skip)("what the match options find", () => {
    it("match case finds a word only in the case it was typed in", () => {
        // SALT, the arms talks, is far more common in FRUS than salt.
        resultCount("q=salt").then((anyCase) => {
            resultCount("q=salt&case=yes").then((lower) => {
                resultCount("q=SALT&case=yes").then((upper) => {
                    expect(lower).to.be.lessThan(anyCase);
                    expect(upper).to.be.at.most(anyCase);
                    expect(upper).to.be.greaterThan(lower);
                });
            });
        });
        cy.contains(".hsg-results-summary", "matching case");
    });

    it("match punctuation keeps punctuation inside a word, so its parts no longer match", () => {
        // Without the option, S/S (the Executive Secretariat) also matches
        // "SS"; with it, only SS as written does.
        resultCount("q=SS").then((ignoring) => {
            resultCount("q=SS&punct=yes").then((matching) => {
                expect(matching).to.be.lessThan(ignoring);
            });
        });
        cy.contains(".hsg-results-summary", "matching punctuation");
    });

    it("match punctuation still finds a word written with punctuation inside", () => {
        resultCount("q=S%2FS&punct=yes").should("be.greaterThan", 0);
    });

    it("match case and match punctuation combine", () => {
        resultCount("q=SALT&case=yes&punct=yes").should("be.greaterThan", 0);
        cy.contains(".hsg-results-summary", "matching case and matching punctuation");
    });

    it("match word forms finds the other forms of a word", () => {
        resultCount("q=negotiation").then((exact) => {
            resultCount("q=negotiation&stem=yes").then((forms) => {
                expect(forms).to.be.greaterThan(exact);
            });
        });
        cy.contains(".hsg-results-summary", "and its word forms");
    });

    it("match word forms keeps wildcard searches working", () => {
        resultCount("q=negotiat*").then((exact) => {
            resultCount("q=negotiat*&stem=yes").should("be.at.least", exact);
        });
    });

    it("match word forms gives way to match case or punctuation on the server too", () => {
        resultCount("q=negotiation").then((exact) => {
            resultCount("q=negotiation&stem=yes&case=yes").should("be.at.most", exact);
        });
        cy.get(".hsg-results-summary").should("not.contain", "word forms");
    });

});
