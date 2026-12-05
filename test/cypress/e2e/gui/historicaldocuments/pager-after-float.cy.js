// The previous/next pager comes below a division that ends in a floated
// paragraph, not beside it (OP#1621): About the Digital Edition of a
// partially published volume ends in a "Last updated" line set
// #float-right.
//
// frus1981-88v16 is not among the curated volumes CI installs, so the
// test skips where the volume is absent and runs on a full-data instance.

const PAGE = "historicaldocuments/frus1981-88v16/about-the-digital-edition";

describe("pager after a floated last paragraph", () => {
    it("sits below the Last updated line", function () {
        cy.request({ url: PAGE, failOnStatusCode: false }).then((res) => {
            if (res.status === 404) {
                this.skip();
            }
            cy.visit(PAGE);
            cy.contains("main p", "Last updated").then(($p) => {
                const bottom = $p[0].getBoundingClientRect().bottom;
                cy.get("main .hsg-frus__pager").should(($nav) => {
                    expect($nav[0].getBoundingClientRect().top).to.be.at.least(bottom);
                });
            });
        });
    });
});
