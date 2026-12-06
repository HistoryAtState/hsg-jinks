// FRUS rollups above the search results (srch:title-rollups). Volumes whose
// own title matches the keyword get one row; divisions that include other
// divisions (most chapters, subchapters and compilations) and match get
// another, and are never listed among the results. Leaf divisions, front
// and back matter included, are results. Tables of contents are in neither.
// Both rows are on the first page only, and only for a search with a
// keyword. Needs frus-tei's frus-search-role facet and hsg-volume-title
// field.

const rollup = (query) => {
    cy.visit(`search?${query}`);
    return cy.get(".hsg-rollups");
};

const resultLinks = () => cy.get(".hsg-results .usa-collection__heading a");

describe("FRUS search rollups", () => {
    it("rolls up a volume whose own title matches", () => {
        rollup("q=soviet")
            .find(".hsg-disclosure__summary")
            .should("contain.text", "with “soviet” in the title");
        cy.get(".hsg-rollup a[href$='/historicaldocuments/frus1981-88v05']").should("have.length", 1);
    });

    it("rolls up a matching chapter instead of listing it as a result", () => {
        rollup("q=chernobyl&within=documents&volume-id=frus1981-88v05")
            .find("a[href$='/frus1981-88v05/ch5']")
            .should("have.length", 1);
        resultLinks().should("have.length.at.least", 1)
            .filter("[href$='/frus1981-88v05/ch5']").should("have.length", 0);
    });

    it("lists front matter among the results, not in the rollup", () => {
        cy.visit("search?q=preface&within=documents&volume-id=frus1981-88v05");
        resultLinks().filter("[href$='/frus1981-88v05/preface']").should("have.length", 1);
        cy.get(".hsg-rollups a[href$='/frus1981-88v05/preface']").should("not.exist");
    });

    it("leaves the table of contents out of both", () => {
        cy.visit("search?q=reykjavik&within=documents&volume-id=frus1981-88v05");
        resultLinks().should("have.length.at.least", 1);
        cy.get("a[href$='/frus1981-88v05/toc']").should("not.exist");
    });

    it("rolls up a chapter close in meaning in hybrid mode", () => {
        rollup("q=nuclear+accident+in+ukraine&within=documents&volume-id=frus1981-88v05&mode=hybrid")
            .find("a[href$='/frus1981-88v05/ch5']")
            .should("have.length", 1);
        resultLinks().should("have.length.at.least", 1)
            .filter("[href$='/frus1981-88v05/ch5']").should("have.length", 0);
    });

    it("leaves the volume row out when the search names volumes", () => {
        rollup("q=soviet&within=documents&volume-id=frus1981-88v05")
            .find(".hsg-disclosure__summary")
            .should("not.contain.text", "in the title");
    });

    it("shows no rollups after the first page", () => {
        cy.visit("search?q=soviet&start=11");
        cy.get(".hsg-results").should("exist");
        cy.get(".hsg-rollups").should("not.exist");
    });

    it("lists the chapters and sections as bulleted lists, nested under their volumes", () => {
        rollup("q=chernobyl&within=documents&volume-id=frus1981-88v05");
        cy.get(".hsg-rollup").last().as("chapters").find("summary").click();
        cy.get("@chapters").find("> ul.usa-list > li.hsg-rollup__volume").should("have.length.at.least", 1).first().within(() => {
            cy.get("> .hsg-rollup__volume-title").should("not.be.empty");
            cy.get("> ul.usa-list > li a[href$='/frus1981-88v05/ch5']").should("have.length", 1);
        });
        cy.get("@chapters").find("ul.usa-list > li").first().should("have.css", "list-style-type", "disc");
    });

    it("shows no rollups for a search without a keyword", () => {
        cy.visit("search?within=documents&start-date=1985-01-01&end-date=1985-12-31");
        cy.get(".hsg-rollups").should("not.exist");
    });
});
