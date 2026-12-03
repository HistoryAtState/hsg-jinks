// Page breaks that name no image (pb without @facs) are not shown. frus-apex
// records the pages of the manuscript a document was printed from that way,
// for proofreading; frus1981-88v16 d369 has four of them, which showed as
// "[Page 1]" to "[Page 4]" labels right after the document's own page marker.
//
// frus1981-88v16 is not among the curated volumes CI installs, and none of
// those has such a page break, so the test skips where the volume is absent
// and runs on a full-data instance.

const DOC = "historicaldocuments/frus1981-88v16/d369";

describe("page breaks without an image", () => {
    it("are not shown in frus1981-88v16 d369", function () {
        cy.request({ url: DOC, failOnStatusCode: false }).then((res) => {
            if (res.status === 404) {
                this.skip();
            }
            cy.visit(DOC);
            cy.get("main .hsg-frus__prose", { timeout: 15000 }).should("exist");
            ["[Page 1]", "[Page 2]", "[Page 4]"].forEach((label) => {
                cy.get("main .hsg-frus__prose").should("not.contain.text", label);
            });
        });
    });
});
