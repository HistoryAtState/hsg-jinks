// Footnote markers show their footnote in a popover on hover and jump to it
// on click. Ported from hsg-shell's WebdriverIO
// footnote/prod_footnote_popover.spec.js, which no Cypress spec there
// covered (OP#1466). The popover is a pb-popover rendered by tippy, the
// same on touch devices, so hsg-shell's separate touch modal has no
// counterpart here.

const PAGE = "historicaldocuments/frus-history/introduction";
const popover = () => cy.get(".tippy-box[data-state='visible']");

describe("footnote popover", () => {
    beforeEach(() => cy.visit(PAGE));

    it("numbers the marker and links it to the footnote", () => {
        cy.get("#fnref_introductionfn1")
            .should("have.text", "1")
            .and("have.attr", "href", "#fn_introductionfn1");
        cy.get("#fn_introductionfn1 .fn-number").should("have.text", "1");
    });

    it("appears on hover with the footnote text", () => {
        cy.get(".tippy-box").should("not.exist");
        cy.get("#fnref_introductionfn1").scrollIntoView().trigger("mouseenter");
        popover().should("contain.text", "Congressional Record—Senate");
    });

    it("has no back link", () => {
        cy.get("#fnref_introductionfn1").scrollIntoView().trigger("mouseenter");
        popover().should("be.visible").find(".fn-back").should("not.exist");
    });

    it("disappears when the cursor leaves the marker", () => {
        cy.get("#fnref_introductionfn1").scrollIntoView().trigger("mouseenter");
        popover().should("be.visible");
        cy.get("#fnref_introductionfn1").trigger("mouseleave");
        popover().should("not.exist");
    });

    it("shows the other footnote for the other marker", () => {
        cy.get("#fnref_introductionfn2").scrollIntoView().trigger("mouseenter");
        popover().should("contain.text", "Skowronek").and("not.contain.text", "Congressional Record");
    });

    it("scrolls to the footnote when the marker is clicked", () => {
        cy.get("#fnref_introductionfn1").click();
        cy.location("hash").should("eq", "#fn_introductionfn1");
        cy.get("#fn_introductionfn1").should(($fn) => {
            const { top, bottom } = $fn[0].getBoundingClientRect();
            expect(top, "top").to.be.at.least(-1);
            expect(bottom, "bottom").to.be.at.most(Cypress.config("viewportHeight"));
        });
    });
});

// FRUS documents: their footnotes pop up over the text when the reader points
// at a marker, as they did on hsg-shell and do on FRUS History and Buildings.
// Each note's list item carries a pb-popover attached to its marker; the copy
// stays hidden in the list, so the note's text shows once there.

describe("FRUS footnote pop-ups", () => {
    beforeEach(() => cy.visit("historicaldocuments/frus1981-88v05/d3"));

    it("every marker has a pop-up holding its note", () => {
        cy.get("main sup.footnote-ref a[id]").should("have.length.at.least", 2).each(($a) => {
            const note = $a.attr("href").replace(/^#/, "");
            cy.get(`main ol.footnotes li[id="${note}"] pb-popover`)
                .should("have.attr", "for", $a.attr("id"));
        });
    });

    it("shows the note when the reader points at its marker", () => {
        cy.get("main ol.footnotes > li").eq(1).invoke("text").then((text) => {
            const start = text.trim().slice(0, 40);
            cy.get("main sup.footnote-ref a[id]").eq(1).scrollIntoView().trigger("mouseenter");
            cy.get("[data-tippy-root]").should("be.visible").and("contain.text", start);
        });
    });

    it("shows each note's text once in the list", () => {
        cy.get("main ol.footnotes > li pb-popover").each(($p) => {
            expect($p[0].getBoundingClientRect().width).to.eq(0);
        });
    });
});

// The pop-ups' look, on every publication: serif on white, as hsg-shell's
// were, and inside the text column rather than over the sidebars
// (resources/scripts/popovers.js).
describe("footnote pop-ups across the site", () => {
    const pages = [
        ["a FRUS document", "historicaldocuments/frus1981-88v05/d3", "main sup.footnote-ref a[id]", 1],
        ["FRUS History", "historicaldocuments/frus-history/chapter-12", "main a[rel=footnote]", 1],
        ["Buildings", "departmenthistory/buildings/section3", "main a[rel=footnote]", 0],
    ];
    [1280, 390].forEach((width) => {
        pages.forEach(([name, path, marker, index]) => {
            it(`${name} at ${width}px: serif, light, inside the text column`, () => {
                cy.viewport(width, 900);
                cy.visit(path);
                cy.get(marker).eq(index).scrollIntoView({ offset: { top: -300 } }).trigger("mouseenter");
                cy.get("[data-tippy-root] .tippy-box").should("be.visible").then(($box) => {
                    const box = $box[0];
                    const view = box.ownerDocument.defaultView;
                    const style = view.getComputedStyle(box);
                    expect(style.fontFamily).to.match(/Merriweather/);
                    expect(style.backgroundColor).to.eq("rgb(255, 255, 255)");
                    const rect = box.getBoundingClientRect();
                    const column = box.ownerDocument.querySelector("main").getBoundingClientRect();
                    expect(rect.left, "left edge").to.be.at.least(column.left);
                    expect(rect.right, "right edge").to.be.at.most(column.right);
                });
            });
        });
    });
});

// The Persons and Terms panels' tooltips (USWDS) wrap to the panel's width
// rather than running out over the text on one line.
describe("register tooltips in the sidebar", () => {
    [1280, 390].forEach((width) => {
        it(`stay within their panel at ${width}px`, () => {
            cy.viewport(width, 900);
            cy.visit("historicaldocuments/frus1981-88v05/d3");
            cy.contains("aside .usa-tooltip", "McFarlane").first()
                .scrollIntoView({ offset: { top: -300 } }).trigger("mouseover").trigger("focus");
            cy.get("aside .usa-tooltip__body.is-visible").should("be.visible").then(($body) => {
                const rect = $body[0].getBoundingClientRect();
                const panel = $body[0].closest("ul").getBoundingClientRect();
                expect(rect.left, "left edge").to.be.at.least(panel.left);
                expect(rect.right, "right edge").to.be.at.most(panel.right);
            });
        });
    });
});
