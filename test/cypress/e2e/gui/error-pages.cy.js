// Site-wide error pages (OP#1309), the search query guard (OP#1273), and
// the pointers shown for a search Lucene cannot parse:
// friendly themed pages with correct HTTP status, replacing the generic
// "Ooops" diagnostics page (which hardcoded HTTP 200) for the 404/400
// classes. Status mapping is centralized in modules/hsg-errors.xqm; every
// section's x-error-handler and the jinks catch-all route delegate to it.

describe("404 not found", () => {
    it("unrouted path serves the friendly 404 page with status 404", () => {
        cy.request({ url: "asdfg", failOnStatusCode: false }).then((r) => {
            expect(r.status).to.eq(404);
            expect(r.body).to.contain("Page not found");
        });
    });

    it("unknown volume id 404s through the section handler", () => {
        cy.request({ url: "historicaldocuments/no-such-volume", failOnStatusCode: false })
            .its("status").should("eq", 404);
    });

    it("offers home and search links", () => {
        cy.visit({ url: "asdfg", failOnStatusCode: false });
        cy.get("main a[href$='/']", { timeout: 15000 }).should("exist");
        cy.get("main a[href$='/search']").should("exist");
    });
});

describe("search query Lucene cannot parse", () => {
    it("shows the results page with pointers, not an error page", () => {
        cy.request('search?q=%22unbalanced').then((r) => {
            expect(r.status).to.eq(200);
            expect(r.body).to.contain("We couldn’t read this search");
            expect(r.body).not.to.contain("Invalid search query");
        });
    });

    it("keeps the query in the search box and links to the search tips", () => {
        cy.visit('search?q=%22unbalanced');
        cy.get("#search-field", { timeout: 15000 }).should("have.value", '"unbalanced');
        cy.get(".hsg-search-unreadable a[href$='/search/tips']").should("exist");
        cy.get(".hsg-results-summary").should("not.exist");
    });

    it("catches a dangling operator and an unclosed parenthesis too", () => {
        ["nuclear%20AND", "(nuclear%20accident"].forEach((q) => {
            cy.request(`search?q=${q}`).its("body").should("contain", "We couldn’t read this search");
        });
    });

    it("catches it in a hybrid search", () => {
        cy.request('search?q=%22unbalanced&within=documents&mode=hybrid')
            .its("body").should("contain", "We couldn’t read this search");
    });

    it("does not flag a legitimate query", () => {
        cy.request("search?q=Gorbachev").then((r) => {
            expect(r.status).to.eq(200);
            expect(r.body).not.to.contain("We couldn’t read this search");
        });
    });
});

describe("400 invalid search query", () => {
    it("still rejects query-guard payloads with 400", () => {
        cy.request({ url: "search?q=1%20OR%201%3D1", failOnStatusCode: false }).then((r) => {
            expect(r.status).to.eq(400);
            expect(r.body).to.contain("Invalid search query");
        });
    });
});
