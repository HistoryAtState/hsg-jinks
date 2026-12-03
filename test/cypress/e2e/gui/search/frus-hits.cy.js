// Titles and links of FRUS result cards. A division's title is its own
// head; a division with no head in the source (mostly attachments) shows
// the attachment's label when the data gives one, otherwise "[Untitled]",
// and never its xml:id. An attachment has no page of its own, so its card
// links to its document's page at the attachment's section. The phrases
// are unique to one division each.

const heading = (query) => {
    cy.visit(`search?${query}`);
    return cy.get(".usa-collection__heading a");
};

describe("FRUS result titles", () => {
    it("a headless attachment without a label is [Untitled], not its id", () => {
        heading("q=%22oath+of+office+and+allegiance%22&within=documents&volume-id=frus1873p2v3")
            .filter("[href$='/frus1873p2v3/d23#d23-a1']")
            .should("have.length", 1)
            .and("have.text", "[Untitled]");
    });

    it("a headless attachment with a label shows the label", () => {
        heading("q=%22Confidential+memorandum+for+the+use+of+the+Commissioners%22&within=documents&volume-id=frus1873p2v3")
            .filter("[href$='/frus1873p2v3/d24#d24-a1']")
            .should("have.length", 1)
            .and("have.text", "Inclosure.");
    });

    it("shows a bracketed label as written", () => {
        heading("q=%22Military+Assistance+Program+for+Haiti%22&within=documents")
            .filter("[href$='/frus1958-60v05mSupp/ha_d21#ha_d21-a1']")
            .should("have.length", 1)
            .and("have.text", "[Enclosure]");
    });

    it("no FRUS result is titled with a division id", () => {
        heading("q=%22oath+of+office+and+allegiance%22&within=documents&volume-id=frus1873p2v3")
            .each(($a) => expect($a.text().trim()).not.to.match(/^[a-z_]*d\d+(-a\d+)*$/));
    });
});

describe("FRUS attachment hits link to their document", () => {
    // d297-a1-a1 is an attachment of d297-a1, itself an attachment of d297
    const NESTED = "q=%22declaration+of+Paris+of+April+16%2C+1856%2C+made+by+the+representatives%22&within=documents&volume-id=frus1861";

    it("links an unlabeled attachment to its document's section", () => {
        heading("q=%22oath+of+office+and+allegiance%22&within=documents&volume-id=frus1873p2v3")
            .should("have.attr", "href")
            .and("match", /\/historicaldocuments\/frus1873p2v3\/d23#d23-a1$/);
    });

    it("links a nested attachment to the outermost document", () => {
        heading(NESTED)
            .should("have.attr", "href")
            .and("match", /\/historicaldocuments\/frus1861\/d297#d297-a1-a1$/);
    });

    it("the link lands on the attachment's section", () => {
        heading(NESTED).click();
        cy.location("pathname").should("match", /\/frus1861\/d297$/);
        cy.location("hash").should("eq", "#d297-a1-a1");
        cy.get("main section#d297-a1-a1").should("exist");
    });

    it("no hit, keyword or hybrid, links to an attachment's own URL", () => {
        ["", "&mode=hybrid"].forEach((mode) => {
            heading(`q=%22declaration+of+Paris%22&within=documents&volume-id=frus1861&per-page=100${mode}`)
                .should("have.length.at.least", 2)
                // a path ending in an attachment id; d60#d60-a3 is fine
                .each(($a) => expect($a.attr("href")).not.to.match(/\/[^/#]+-a\d+$/));
        });
    });
});
