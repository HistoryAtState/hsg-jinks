// Footnote ids and the links that point at them. A footnote's HTML id is
// its anchor's xml:id (global:footnote-id): the note's list item takes it,
// its marker takes it plus "ref", and a pointer to the footnote names it.
// These tests hold for frus-tei before and after 2.0.0, which changed the
// pointer form (frus:VOL/d18#d18-f2 for #d18-f2) and gave each attachment
// footnote ids of its own (d68-a1-f2, where attachments used to repeat their
// parent's ids).

const ids = ($els) => [...$els].map((el) => el.id);

describe("footnote ids on a page with an attachment", () => {
    // d18 includes d18-a1, and both have footnotes
    beforeEach(() => cy.visit("historicaldocuments/frus1981-88v05/d18"));

    it("every id on the page is unique", () => {
        cy.get("main [id]").then(($els) => {
            const all = ids($els);
            const dups = all.filter((id, i) => all.indexOf(id) !== i);
            expect(dups, "duplicate ids").to.be.empty;
        });
    });

    it("every footnote marker links to a footnote on the page, and back", () => {
        cy.get("main sup.footnote-ref a").should("have.length.at.least", 2).each(($a) => {
            const target = $a.attr("href").replace(/^#/, "");
            cy.get(`main ol.footnotes li[id="${target}"]`).should("exist")
                .find("a.footnote-backlink").should("have.attr", "href", `#${$a.attr("id")}`);
        });
    });

    it("lists the footnotes in the order their markers appear", () => {
        cy.get("main sup.footnote-ref a").then(($markers) => {
            const order = [...$markers].map((a) => a.getAttribute("href").slice(1));
            cy.get("main ol.footnotes > li").then(($items) => {
                expect(ids($items)).to.deep.equal(order.filter((id, i) => order.indexOf(id) === i));
            });
        });
    });
});

describe("links to a footnote", () => {
    it("go to the footnote's id on its document's page", () => {
        // d28 cites d18's second footnote
        cy.visit("historicaldocuments/frus1981-88v05/d28");
        cy.get('main a[href$="/historicaldocuments/frus1981-88v05/d18#d18-f2"]').should("exist");
        cy.visit("historicaldocuments/frus1981-88v05/d18");
        cy.get('main [id="d18-f2"]').should("exist");
    });

    it("go to an attachment's footnote on its document's page", () => {
        // frus-tei 2 points at d68-a1-f2 as frus:frus1981-88v05/d68-a1#d68-a1-f2;
        // attachments have no page of their own, so the link is d68#d68-a1-f2.
        // Earlier data has no such pointer: skip there.
        cy.visit("historicaldocuments/frus1981-88v05/d73");
        cy.get("main").then(($main) => {
            const link = $main.find('a[href*="#d68-a1-f2"]');
            if (link.length === 0) {
                cy.log("no pointer to d68-a1-f2 in this data");
                return;
            }
            expect(link.attr("href")).to.match(/\/historicaldocuments\/frus1981-88v05\/d68#d68-a1-f2$/);
            cy.visit("historicaldocuments/frus1981-88v05/d68");
            cy.get('main [id="d68-a1-f2"]').should("exist");
        });
    });
});

describe("chapter listings", () => {
    it("show a chapter's own text above its documents", () => {
        // frus1873p2v3's appendix opens with a contents list, as on hsg-shell
        cy.visit("historicaldocuments/frus1873p2v3/ch3");
        cy.get(".hsg-frus__division-intro").should("contain.text", "Articles of treaty")
            .find('a[href$="/historicaldocuments/frus1873p2v3/pg175"]').should("exist");
    });

    it("show a pending document's placeholder once, without a Source row", () => {
        // ch9's documents are unpublished; each one's only note is the
        // placeholder, which the data types as its source note
        cy.visit("historicaldocuments/frus1977-80v27/ch9");
        cy.get("li.hsg-frus__doc-entry.pending").should("have.length.at.least", 1).each(($li) => {
            cy.wrap($li).find(".hsg-frus__doc-placeholder").should("have.length", 1);
            cy.wrap($li).find("dt").each(($dt) => expect($dt.text()).not.to.eq("Source"));
        });
    });
});
