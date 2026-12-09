// Sidebar panels (OP#1571, OP#1560): every sidebar label is a band in
// primary-darker with bold white 16px Public Sans, attached to its framed
// white list; entries are 14px regular in dark gray, the current entry
// bold in primary-dark. One page per kind of sidebar.

const NAVY = "rgb(11, 71, 120)";
const pages = [
    ["/historicaldocuments/frus1981-88v05/d1", "aside.before .hsg-frus__sidebar-title"],
    ["/historicaldocuments/frus1981-88v05/d1", "aside.after .usa-in-page-nav__heading"],
    ["/historicaldocuments/frus1977-80v27", "aside.after .tags-panel .usa-in-page-nav__heading"],
    ["/milestones/1750-1775", "aside.before .hsg-frus__sidebar-title"],
    ["/conferences/2010-southeast-asia", "aside.before nav.toc > h2"],
    ["/historicaldocuments/frus-history", "aside.before nav.hsg-frus-history__nav .hsg-sidebar-panel__title"],
    ["/departmenthistory/short-history/containmentandcoldwar", "aside.before nav.toc > h2"],
];

describe("sidebar panels", () => {
    pages.forEach(([path, label]) => {
        it(`labels and lists on ${path} (${label})`, () => {
            cy.viewport(1440, 900);
            cy.visit(path);
            cy.get(label).first()
                .should("have.css", "background-color", NAVY)
                .and("have.css", "color", "rgb(255, 255, 255)")
                .and("have.css", "font-size", "16px")
                .and("have.css", "font-weight", "700")
                .and("have.css", "text-transform", "none")
                .and("have.css", "font-family").and("match", /Public Sans/);
            cy.get(label).first().then(($label) => {
                // the next box starts where the label ends: attached
                const next = $label[0].nextElementSibling || $label[0].parentElement.nextElementSibling;
                if (next) {
                    expect(next.getBoundingClientRect().top - $label[0].getBoundingClientRect().bottom).to.be.closeTo(0, 1);
                }
            });
            cy.get(label).first().parent().find("li a:not(.usa-current):not([aria-current]):not(.usa-button)").first()
                .should("have.css", "font-size", "14px")
                .and("have.css", "font-weight", "400")
                .and("have.css", "color", "rgb(46, 46, 46)");
        });
    });

    it("fills the sidebar with the Persons and Abbreviations & Terms panels", () => {
        cy.viewport(1440, 900);
        cy.visit("/historicaldocuments/frus1981-88v05/d1");
        cy.get("aside.after nav.hsg-frus__registers").should("have.length", 2);
        cy.get("aside.after").then(($aside) => {
            const aside = $aside[0].getBoundingClientRect();
            $aside.find("nav.hsg-frus__registers > :is(h2, ul)").each((i, el) => {
                const r = el.getBoundingClientRect();
                expect(r.left, `${el.tagName} left`).to.be.closeTo(aside.left, 1);
                expect(r.width, `${el.tagName} width`).to.be.closeTo(aside.width, 1);
            });
        });
    });

    it("leaves a gap between the Persons and Abbreviations & Terms panels", () => {
        cy.viewport(1440, 900);
        cy.visit("/historicaldocuments/frus1981-88v05/d1");
        cy.get("aside.after nav.hsg-frus__registers").should("have.length", 2).then(($navs) => {
            expect($navs[1].getBoundingClientRect().top - $navs[0].getBoundingClientRect().bottom).to.be.closeTo(24, 1);
        });
    });
});

// A sidebar longer than the page's content keeps the same space above the
// footer as the main column (OP#1598), instead of touching it.
describe("sidebar gap above the footer", () => {
    ["/departmenthistory", "/search", "/historicaldocuments/frus1981-88v05/pressrelease"].forEach((path) => {
        it(`leaves space below the last sidebar block on ${path}`, () => {
            cy.viewport(1440, 900);
            cy.visit(path);
            cy.get("footer.usa-footer").then(($footer) => {
                const footerTop = $footer[0].getBoundingClientRect().top;
                cy.get(".sticky-layout > aside.before > *").last().then(($last) => {
                    expect(footerTop - $last[0].getBoundingClientRect().bottom).to.be.at.least(64);
                });
            });
        });
    });
});

// The search page's keyword box has 4px rounded outer corners; every
// sidebar panel has them too: the label's top corners and the bottom
// corners of the box that closes the panel.
describe("sidebar panels have rounded corners", () => {
    pages.forEach(([path, label]) => {
        it(`on ${path} (${label})`, () => {
            cy.viewport(1440, 900);
            cy.visit(path);
            cy.get(label).first()
                .should("have.css", "border-top-left-radius", "4px")
                .and("have.css", "border-top-right-radius", "4px")
                .and("have.css", "border-bottom-left-radius", "0px");
            cy.get(label).first().then(($label) => {
                // the panel's last framed box: within the label's own
                // panel, or the nav.toc right after a label above it
                const panel = $label.parent().is("aside") ? $label.next("nav.toc") : $label.parent();
                const last = panel.children().last();
                expect(getComputedStyle(last[0]).borderBottomLeftRadius, "closing box").to.equal("4px");
                expect(getComputedStyle(last[0]).borderBottomRightRadius, "closing box").to.equal("4px");
            });
        });
    });

    it("the volume's search box has the keyword box's rounded outer corners", () => {
        cy.viewport(1440, 900);
        cy.visit("/historicaldocuments/frus1981-88v05");
        cy.get(".hsg-frus__ways-to-explore .usa-search .usa-input").should("have.css", "border-radius", "4px 0px 0px 4px");
        cy.get(".hsg-frus__ways-to-explore .usa-search .usa-button").should("have.css", "border-radius", "0px 4px 4px 0px");
    });
});
