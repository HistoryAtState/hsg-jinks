// A document's person and term links point at persons#p_RR_1 and
// terms#t_NSC_1, the ids of the register's structured standOff records.
// The entry shown for that person or term carries the id, so the link
// lands on it, and the site's :target fade marks it (OP#1624).

describe("persons and terms entries are link targets", () => {
    [
        ["historicaldocuments/frus1981-88v05/persons#p_RR_1", "Robinson, Roger"],
        ["historicaldocuments/frus1981-88v05/terms#t_NSC_1", "NSC"],
    ].forEach(([url, name]) => it(url, () => {
        cy.visit(url);
        const id = url.split("#")[1];
        // The text as read, whitespace collapsed: the data may break a line
        // inside a name ("Robinson,\n Roger").
        cy.get(`main li#${id}`).should(($li) => {
            expect($li.text().replace(/\s+/g, " ")).to.contain(name);
        }).and(($li) => {
            // scrolled into view (smoothly, so retried)
            const { top, bottom } = $li[0].getBoundingClientRect();
            const win = $li[0].ownerDocument.defaultView;
            expect(top, "top").to.be.greaterThan(0);
            expect(bottom, "bottom").to.be.lessThan(win.innerHeight);
            expect($li[0].matches(":target"), ":target").to.eq(true);
            expect(win.getComputedStyle($li[0]).animationName).to.eq("hsg-target-fade");
        });
    }));

    it("gives every id once", () => {
        cy.visit("historicaldocuments/frus1981-88v05/persons");
        cy.get("main li[id]").then(($li) => {
            const ids = [...$li].map((li) => li.id);
            expect(ids.length).to.be.at.least(150);
            expect(new Set(ids).size).to.eq(ids.length);
        });
    });
});
