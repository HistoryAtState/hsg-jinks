// A document head with a line break between its number and title
// ("No. 381<lb/>The Ambassador in Thailand...") is one line in a chapter's
// document listing, the break read as a space (OP#1633).
//
// frus1952-54v12p2 is not among the curated volumes CI installs, so the
// test skips where the volume is absent and runs on a full-data instance.

const PAGE = "historicaldocuments/frus1952-54v12p2/ch4";

describe("a listed document head with a line break", () => {
    it("reads the break as a space", function () {
        cy.request({ url: PAGE, failOnStatusCode: false }).then((res) => {
            if (res.status === 404) {
                this.skip();
            }
            cy.visit(PAGE);
            cy.get("main .hsg-frus__doc-title a[href$='/d381']")
                .should("have.text", "No. 381 The Ambassador in Thailand (Stanton) to the Department of State");
        });
    });
});
