// Titles of FRUS result cards. A division's title is its own head; a
// division with no head in the source (mostly attachments) shows the
// attachment's label when the data gives one, otherwise "[Untitled]", and
// never its xml:id. The phrases are unique to one division each; a hit is
// found by its link, the attachment URL or the parent document#attachment.

const heading = (query) => {
    cy.visit(`search?${query}`);
    return cy.get(".usa-collection__heading a");
};

describe("FRUS result titles", () => {
    it("a headless attachment without a label is [Untitled], not its id", () => {
        heading("q=%22oath+of+office+and+allegiance%22&within=documents&volume-id=frus1873p2v3")
            .filter("[href$='/frus1873p2v3/d23-a1'], [href*='/frus1873p2v3/d23#']")
            .should("have.length", 1)
            .and("have.text", "[Untitled]");
    });

    it("a headless attachment with a label shows the label", () => {
        heading("q=%22Confidential+memorandum+for+the+use+of+the+Commissioners%22&within=documents&volume-id=frus1873p2v3")
            .filter("[href$='/frus1873p2v3/d24-a1'], [href*='/frus1873p2v3/d24#']")
            .should("have.length", 1)
            .and("have.text", "Inclosure.");
    });

    it("shows a bracketed label as written", () => {
        heading("q=%22Military+Assistance+Program+for+Haiti%22&within=documents")
            .filter("[href$='/frus1958-60v05mSupp/ha_d21-a1'], [href*='/frus1958-60v05mSupp/ha_d21#']")
            .should("have.length", 1)
            .and("have.text", "[Enclosure]");
    });

    it("no FRUS result is titled with a division id", () => {
        heading("q=%22oath+of+office+and+allegiance%22&within=documents&volume-id=frus1873p2v3")
            .each(($a) => expect($a.text().trim()).not.to.match(/^[a-z_]*d\d+(-a\d+)*$/));
    });
});
