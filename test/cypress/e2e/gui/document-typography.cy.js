// Document page type and left sidebar (OP#1462, Figma node 4298:27011): the
// volume title above the content is shown in print only, the division title a 28px semi-bold Merriweather (the
// variable cut from profile-theme-uswds, which has the 500 weight), and the
// table of contents is a sidebar panel (OP#1571): a "Contents" band above a
// white framed list, entries 14px regular in dark gray at every level, nested
// ones indented, the current entry bold in primary-dark, and each document
// range inside its entry's link as on the reference site.

const DOCUMENT = "historicaldocuments/frus1981-88v05/d1";

describe("document page typography", () => {
    beforeEach(() => {
        cy.viewport(1440, 1000);
        cy.visit(DOCUMENT);
    });

    it("loads the variable Merriweather with a 500 weight", () => {
        cy.document().then((doc) => doc.fonts.ready.then(() => doc));
        cy.document().should((doc) => {
            expect(doc.fonts.check('500 1rem "Merriweather Variable"')).to.equal(true);
        });
    });

    it("shows the volume title in print only, not on screen", () => {
        cy.get("main .hsg-navigation-title").should("exist").and("not.be.visible");
    });

    it("sets the division title at 28px, semi-bold", () => {
        cy.get("main .hsg-frus__prose h1.tei-head")
            .first()
            .should("have.css", "font-size", "28px")
            .and("have.css", "font-weight", "500");
    });

    it("renders a semi-bold title wider than regular and narrower than bold", () => {
        cy.get("main .hsg-frus__prose h1.tei-head")
            .first()
            .then(($h) => {
                const el = $h[0];
                const width = (weight) => {
                    el.style.fontWeight = weight;
                    const range = el.ownerDocument.createRange();
                    range.selectNodeContents(el);
                    return range.getBoundingClientRect().width;
                };
                el.style.whiteSpace = "nowrap";
                const regular = width("400");
                const semibold = width("500");
                const bold = width("700");
                el.style.fontWeight = "";
                el.style.whiteSpace = "";
                expect(semibold).to.be.greaterThan(regular);
                expect(semibold).to.be.lessThan(bold);
            });
    });

    it("styles the table of contents as a sidebar panel list (OP#1571)", () => {
        cy.visit("historicaldocuments/frus1981-88v05/ch1");
        // every level 14px regular in dark gray, nesting by indentation
        cy.get("nav.toc > ul.usa-sidenav > li > a:not(.usa-current)")
            .first()
            .should("have.css", "font-size", "14px")
            .and("have.css", "font-weight", "400")
            .and("have.css", "color", "rgb(46, 46, 46)");
        cy.get("nav.toc .usa-sidenav__sublist a:not(.usa-current)")
            .first()
            .should("have.css", "font-size", "14px")
            .and("have.css", "font-weight", "400")
            .and("have.css", "padding-left", "30px");
        cy.get("nav.toc a.usa-current")
            .should("have.css", "font-weight", "700")
            .and("have.css", "color", "rgb(44, 96, 138)");
        cy.get("nav.toc > ul.usa-sidenav > .usa-sidenav__item")
            .eq(1)
            .should("have.css", "border-top-color", "rgb(230, 230, 230)");
        // the range is muted and regular, in its entry's size
        cy.get("nav.toc .toc-range").each(($range) => {
            const entry = getComputedStyle($range.parent()[0]);
            expect($range.css("color")).to.equal("rgb(92, 92, 92)");
            expect($range.css("font-size")).to.equal(entry.fontSize);
            expect($range.css("font-weight")).to.equal("400");
        });
    });

    it("puts the table of contents in a white framed list, labeled \"Contents\" in a band above it (OP#1559, OP#1571)", () => {
        cy.get('aside nav.toc[aria-labelledby="volume-toc-heading"]')
            .within(() => {
                cy.get("h1, h2, h3, h4, h5, h6").should("not.exist");
                cy.get("ul.usa-sidenav").first()
                    .should("have.css", "background-color", "rgb(255, 255, 255)")
                    .and("have.css", "border-left-color", "rgb(11, 71, 120)");
            });
        cy.get("aside #volume-toc-heading")
            .should("have.text", "Contents")
            .and("have.css", "background-color", "rgb(11, 71, 120)");
    });

    it("keeps the table of contents clear of the band below on short pages", () => {
        cy.visit("historicaldocuments/frus1981-88v05/comp");
        cy.get("aside nav.toc").then(($toc) => {
            const panel = $toc[0].getBoundingClientRect();
            cy.get(".hsg-historicaldocuments-footer").then(($band) => {
                expect($band[0].getBoundingClientRect().top - panel.bottom).to.be.at.least(48);
            });
        });
    });

    it("shows each document range inside its entry's link", () => {
        cy.get("aside nav.toc .toc-range")
            .should("have.length.at.least", 1)
            .each(($range) => {
                expect($range.parent().is("a")).to.equal(true);
                // numbered or lettered (appendix) documents, e.g. "(Documents A–C)"
                expect($range.text()).to.match(/^ \(Documents? [^()]+\)$/);
            });
        cy.get("aside nav.toc a")
            .contains("Soviet Union, March 1985–October 1986")
            .should("contain.text", "(Documents 1–309)");
    });
});
