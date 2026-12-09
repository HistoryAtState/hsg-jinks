// The filters a search has applied, under the results summary, each a
// link that removes it (srch:applied-filters), and a summary that names
// them whether or not anything was found.

describe("applied filters", () => {
    // FRUS has no historical documents before 1861, so these dates find
    // nothing on any corpus; without them, "irkutsk" finds documents
    const search = "search?within=documents&start-date=1800&end-date=1801&q=irkutsk&sort-by=relevance";

    it("names the keyword, section and dates when nothing is found", () => {
        cy.visit(search);
        cy.get(".hsg-results-summary").invoke("text").then((text) => {
            expect(text.replace(/\s+/g, " ").trim()).to.eq(
                "No results were found for keyword “irkutsk” within documents between January 1, 1800 and December 31, 1801."
            );
        });
    });

    it("shows each filter with a link that removes it", () => {
        cy.visit(search);
        cy.get(".hsg-applied-filter").should("have.length", 2);
        cy.get(".hsg-applied-filter").eq(1)
            .should("contain.text", "Jan 1, 1800 – Dec 31, 1801")
            .find(".usa-sr-only").should("have.text", "Remove filter: ");
        cy.get(".hsg-applied-filter").eq(1).click();
        cy.location("search").should("not.include", "start-date").and("not.include", "end-date").and("include", "q=irkutsk");
        cy.get(".hsg-results-summary").should("contain.text", "Displaying");
    });

    it("drops the dates and volumes with the Historical Documents section", () => {
        cy.visit("search?q=soviet&within=documents&start-date=1985&end-date=1986&volume-id=frus1981-88v05");
        cy.get(".hsg-applied-filter").should("have.length", 3).eq(2).should("contain.text", "Vol. V");
        cy.get(".hsg-applied-filter").contains("Historical Documents").click();
        cy.location("search").should("not.include", "start-date").and("not.include", "volume-id").and("not.include", "within=documents");
    });

    it("lists the search options, then the sections, the dates and the volumes", () => {
        cy.visit("search?q=soviet&within=documents&start-date=1985&end-date=1986&volume-id=frus1981-88v05&stem=yes");
        cy.get(".hsg-applied-filter").then(($chips) => {
            const labels = [...$chips].map((chip) => chip.textContent.replace("Remove filter: ", "").replace(/\s+/g, " ").trim());
            expect(labels[0]).to.eq("Word forms");
            expect(labels[1]).to.eq("Historical Documents");
            expect(labels[2]).to.eq("Jan 1, 1985 – Dec 31, 1986");
            expect(labels[3]).to.contain("Vol. V");
        });
    });

    it("clears them all, keeping the keywords", () => {
        cy.visit("search?q=soviet&within=documents&start-date=1985&end-date=1986&stem=yes");
        cy.get(".hsg-applied-filter").contains("Word forms");
        cy.get(".hsg-applied-filters__clear").click();
        cy.location("search").should("include", "q=soviet")
            .and("not.include", "start-date").and("not.include", "stem=").and("not.include", "within=documents");
        cy.get(".hsg-applied-filters").should("not.exist");
    });

    it("shows nothing without a filter", () => {
        cy.visit("search?q=soviet");
        cy.get(".hsg-results-summary").should("exist");
        cy.get(".hsg-applied-filters").should("not.exist");
    });
});
