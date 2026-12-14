// A chapter's document cards in a volume whose documents have no printed
// number: the title carries the number in square brackets, and the inline
// source note is listed (OP#1673). A numbered head stays as it is.

describe("document cards in a chapter listing", () => {
    it("prefix an unnumbered head with the document number", () => {
        cy.visit("historicaldocuments/frus1861/ch6");
        cy.get("main .hsg-frus__doc-title a[href$='/d111']")
            .should("have.text", "[111] Mr. Seward to Mr. Burlingame.");
    });

    it("list the inline source note", () => {
        cy.visit("historicaldocuments/frus1861/ch6");
        cy.get("main .hsg-frus__doc-title a[href$='/d111']")
            .parents(".hsg-frus__doc-entry")
            .find(".hsg-frus__doc-meta dt")
            .contains("Source")
            .next("dd")
            .should("have.text", "[Extracts.]");
    });

    it("leave a head that begins with its number alone", () => {
        cy.visit("historicaldocuments/frus1981-88v05/ch1");
        cy.get("main .hsg-frus__doc-title a[href$='/d1']")
            .invoke("text")
            .should("match", /^1\. /);
    });
});
