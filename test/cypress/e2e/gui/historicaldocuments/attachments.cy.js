// Attachments (enclosures, tabs, translations) have no page of their own:
// each is rendered as a section of its document's page, and its own URL
// 404s, as on the reference site. They are recognized by their
// relatedItem type="attachment-source", not by frus-attachment-label, which
// most attachments leave empty. Attachments can nest: frus1861 d297-a1-a1
// is an attachment of d297-a1, itself an attachment of d297.

const status = (path) =>
    cy.request({ url: `historicaldocuments/${path}`, failOnStatusCode: false }).its("status");

describe("attachment URLs", () => {
    it("404s for an attachment with a label", () => {
        // d10-a1's label is "Attachment"
        status("frus1981-88v05/d10-a1").should("eq", 404);
    });

    it("404s for an attachment without a label", () => {
        status("frus1873p2v3/d23-a1").should("eq", 404);
    });

    it("404s for a nested attachment", () => {
        status("frus1861/d297-a1-a1").should("eq", 404);
    });

    it("the document page renders each attachment as a section with its id", () => {
        cy.visit("historicaldocuments/frus1861/d297");
        cy.get("main section#d297-a1").should("exist");
        cy.get("main section#d297-a1-a1").should("exist");
    });
});

describe("documents on this page, nested attachments", () => {
    it("attributes a page inside a nested attachment to its document", () => {
        // page 413's only page break sits in d297-a1-a1
        cy.visit("historicaldocuments/frus1861/pg_413");
        cy.get(".hsg-frus__docs-on-page li a").should("have.length", 1)
            .first()
            .should("contain.text", "Document 297")
            .and("have.attr", "href")
            .and("match", /\/historicaldocuments\/frus1861\/d297$/);
    });
});

describe("prev/next pager passes by attachments", () => {
    // The data's prev/next chain runs through attachments: d10's next is
    // d10-a1 and d11's previous is d10-a1. The pager and the link rel
    // prev/next go to the next or previous division that has a page.
    const pager = (path, prev, next) => {
        cy.visit(`historicaldocuments/${path}`);
        cy.get(".hsg-frus__pager-prev").should("have.attr", "href").and("match", prev);
        cy.get(".hsg-frus__pager-next").should("have.attr", "href").and("match", next);
    };

    it("steps past a labeled attachment", () => {
        pager("frus1981-88v05/d10", /\/frus1981-88v05\/d9$/, /\/frus1981-88v05\/d11$/);
        pager("frus1981-88v05/d11", /\/frus1981-88v05\/d10$/, /\/frus1981-88v05\/d12$/);
    });

    it("steps past an unlabeled attachment at a chapter boundary", () => {
        // d23's attachments d23-a1 to d23-a3 end its chapter
        pager("frus1873p2v3/d23", /\/frus1873p2v3\/d22$/, /\/frus1873p2v3\/ch6$/);
    });

    it("steps past nested attachments", () => {
        // d297, then d297-a1, then d297-a1-a1, then chapter 18
        pager("frus1861/d297", /\/frus1861\/d296$/, /\/frus1861\/ch18$/);
    });

    it("the link rel prev/next match the pager", () => {
        cy.request("historicaldocuments/frus1981-88v05/d11").its("body").then((body) => {
            expect(body).to.match(/<link rel="prev" href="[^"]*frus1981-88v05\/d10"/);
            expect(body).to.match(/<link rel="next" href="[^"]*frus1981-88v05\/d12"/);
        });
    });
});
