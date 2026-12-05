// Supplementary divisions, a press release, errata, About the Digital
// Edition, are not part of the printed volume's run of pages: they show no
// "[Page N]" facsimile links, and the landing page's Open button passes
// them by (OP#1625).

describe("supplementary divisions", () => {
    it("shows no page link in a press release", () => {
        cy.visit("historicaldocuments/frus1981-88v05/pressrelease");
        cy.get("main .hsg-frus__prose", { timeout: 15000 }).should("contain.text", "Press Release")
            .find(".hsg-facs-link").should("not.exist");
    });

    it("still shows page links in printed front matter", () => {
        cy.visit("historicaldocuments/frus1981-88v05/abouttheseries");
        cy.get("main .hsg-frus__prose .hsg-facs-link", { timeout: 15000 }).should("have.length.at.least", 1);
    });

    it("opens a volume past About the Digital Edition", () => {
        cy.visit("historicaldocuments/frus1977-80v27");
        cy.get("a.hsg-frus__open").should("have.attr", "href").and("match", /\/frus1977-80v27\/about-the-series$/);
    });
});
