// Visits are indexed one by one but served a year to a page
// (/departmenthistory/visits/1990), so a search lists one result per
// year page, titled as the page is, with that year's matching visits and
// their visitors, as Travels lists one per traveler (srch:visits-by-year).
// The visits data is the same on CI's data and the full corpus.

const visitCards = () => cy.get(".usa-collection__item").filter(':has(a[href*="/departmenthistory/visits/"])');

describe("visits in search results", () => {
    it("lists one result per year page, titled as the page", () => {
        cy.visit("search?q=mitterrand&within=department&per-page=50");
        visitCards().should("have.length.at.least", 5).then(($cards) => {
            const hrefs = [...$cards].map((c) => c.querySelector(".usa-collection__heading a").getAttribute("href"));
            expect(new Set(hrefs).size, "one result per year page").to.eq(hrefs.length);
            [...$cards].forEach((c) => {
                const title = c.querySelector(".usa-collection__heading a").textContent.trim();
                const year = c.querySelector(".usa-collection__heading a").getAttribute("href").match(/visits\/(\d{4})$/)[1];
                expect(title).to.eq(`Visits by Foreign Leaders in ${year}`);
            });
        });
    });

    it("counts a year's matching visits and names their visitors", () => {
        cy.visit("search?q=mitterrand&within=department&per-page=50");
        cy.get(".usa-collection__heading a[href$='/departmenthistory/visits/1990']")
            .closest(".usa-collection__item").within(() => {
                cy.contains("dt", "Matching Visits").next("dd").should("have.text", "2");
                cy.contains("dt", "Visitors").next("dd").should("contain.text", "Mitterrand");
            });
    });
});
