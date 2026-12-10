// The disclosures on the search page (Search options, the title rollups and
// the timeline) show a plus at the right when closed and a minus when open,
// as on the mobile menu and the FAQ accordion, with their summaries in
// regular weight.

const icon = (summary) => {
    const style = summary.ownerDocument.defaultView.getComputedStyle(summary, "::after");
    return style.maskImage || style.webkitMaskImage;
};

describe("search page disclosures", () => {
    beforeEach(() => cy.visit("search?q=soviet&within=documents"));

    // The timeline starts open from tablet width up, so each disclosure is
    // checked in the state it starts in, then again after a click.
    it("show a plus when closed and a minus when open", () => {
        const matches = ($summary) => {
            const expected = $summary[0].parentElement.open ? "remove.svg" : "add.svg";
            expect(icon($summary[0])).to.contain(expected);
        };
        cy.get("details.hsg-search-options > summary, details.hsg-disclosure > summary")
            .should("have.length.at.least", 3)
            .each(($summary) => {
                const wasOpen = $summary[0].parentElement.open;
                matches($summary);
                cy.wrap($summary).click();
                cy.wrap($summary).should(($s) => {
                    expect($s[0].parentElement.open).to.equal(!wasOpen);
                    matches($s);
                });
            });
    });

    it("set the summaries in regular weight, with no triangle", () => {
        cy.get("details.hsg-disclosure > summary").each(($summary) => {
            const style = $summary[0].ownerDocument.defaultView.getComputedStyle($summary[0]);
            expect(style.fontWeight).to.equal("400");
            expect(style.listStyleType).to.equal("none");
        });
        cy.get(".hsg-search-options__label").should("have.css", "font-weight", "400");
        cy.get(".hsg-search-options > summary").then(($summary) => {
            expect($summary[0].ownerDocument.defaultView.getComputedStyle($summary[0], "::before").content).to.be.oneOf(["none", "normal"]);
        });
    });
});
