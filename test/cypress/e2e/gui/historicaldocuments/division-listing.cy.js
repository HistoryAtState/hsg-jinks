// Division listing pages (OP#1479, Figma node 4290-19925): chapters,
// compilations and subchapters, rendered by templates/pages/volume/
// division-listing.html from hsg:division-listing() (modules/templates/hsg.xqm).
// The volume title as an overline, the division title and notes, pagination
// above and below, one card per entry, and no right-hand sidebar.

const CHAPTER = "historicaldocuments/frus1981-88v05/ch1";

describe("division listing page", () => {
    // Tests that only read the chapter page share one visit; the two that
    // navigate elsewhere run on their own.
    describe("the chapter page", { testIsolation: false }, () => {
        before(() => cy.visit(CHAPTER));

        it("links the volume title above the division title", () => {
            cy.get(".hsg-frus__overline a")
                .should("contain.text", "Foreign Relations of the United States, 1981–1988, Volume V")
                .and("have.attr", "href").and("match", /\/historicaldocuments\/frus1981-88v05$/);
            cy.get("h1.hsg-frus__division-title").should("contain.text", "Gorbachev");
        });

        it("has the volume table of contents but no right sidebar", () => {
            cy.get("pb-page > aside.before .usa-sidenav").should("be.visible");
            cy.get("pb-page > aside.after").should("not.be.visible");
        });

        it("pages the documents with USWDS pagination above and below the list", () => {
            cy.get(".hsg-frus__pagination").should("have.length", 2);
            cy.get(".hsg-frus__pagination").first().within(() => {
                cy.get(".usa-pagination__button.usa-current").should("have.text", "1").and("have.attr", "aria-current", "page");
                cy.get(".usa-pagination__next-page").should("have.attr", "href", "?start=31");
            });
            // Both centred within the listing.
            cy.get(".hsg-frus__pagination").each(($nav) => {
                const nav = $nav[0].getBoundingClientRect();
                const list = $nav.find(".usa-pagination__list")[0].getBoundingClientRect();
                expect(list.left - nav.left).to.be.closeTo(nav.right - list.right, 2);
            });
        });
    });

    it("keeps the page buttons in place when Previous or Next is missing", () => {
        cy.visit(CHAPTER);
        const positions = () => cy.get(".hsg-frus__pagination").first().find(".usa-pagination__button")
            .then(($buttons) => [...$buttons].map((button) => Math.round(button.getBoundingClientRect().left)));
        cy.get(".hsg-frus__pagination").first().find(".hsg-pagination__placeholder")
            .should("have.attr", "aria-hidden", "true")
            .and("have.css", "visibility", "hidden")
            .and("not.have.descendants", "a");
        positions().then((first) => {
            cy.visit(`${CHAPTER}?start=31`);
            cy.get(".hsg-frus__pagination").first().find("a.usa-pagination__next-page").should("not.exist");
            positions().should("deep.equal", first);
        });
    });

    it("colours the pagination like the search results' pagination", () => {
        const PROPS = ["color", "background-color"];
        const SELECTORS = [".usa-pagination__button.usa-current", ".usa-pagination__button:not(.usa-current)", ".usa-pagination__link"];
        const styles = ($nav) => SELECTORS.map((sel) => {
            const style = getComputedStyle($nav.find(sel)[0]);
            return PROPS.map((prop) => style.getPropertyValue(prop));
        });
        cy.visit("search?q=salt");
        cy.get(".hsg-search-pagination").then(($search) => {
            const expected = styles($search);
            cy.visit(CHAPTER);
            cy.get(".hsg-frus__pagination").first().then(($nav) => {
                expect(styles($nav)).to.deep.equal(expected);
            });
        });
    });

    describe("the chapter page's document cards", { testIsolation: false }, () => {
        before(() => cy.visit(CHAPTER));

        it("gives each document a card with its title, dateline and source note, as on the reference site", () => {
            cy.get(".hsg-frus__doc-entry").first().within(() => {
                cy.get(".hsg-frus__doc-title a").should("have.attr", "href").and("match", /\/d1$/);
                cy.get(".hsg-frus__doc-dateline")
                    .should("contain.text", "Washington, March 11, 1985")
                    .and("have.css", "text-align", "right");
                cy.get(".hsg-frus__doc-source").invoke("text").should("match", /^\s*Source: /);
                cy.get(".hsg-frus__doc-title ~ *").then(($els) => {
                    expect([...$els].map((el) => el.className)).to.deep.equal(["hsg-frus__doc-dateline", "hsg-frus__doc-source"]);
                });
            });
            cy.get(".hsg-frus__doc-entry").first().should("have.css", "background-color", "rgb(255, 255, 255)");
        });

        it("shows no facsimile link on the document cards (OP#1537)", () => {
            cy.request(CHAPTER).its("status").should("eq", 200);
            cy.get(".hsg-frus__doc-entry").should("exist");
            cy.get(".hsg-frus__doc-entry a[href*='/pg']").should("not.exist");
            cy.get(".hsg-frus__doc-entry").should("not.contain.text", "Facsimile Page");
        });
    });
});

describe("division listing page of a microfiche supplement", () => {
    it("lists the chapter's documents", () => {
        cy.visit("historicaldocuments/frus1958-60v05mSupp/ch1");
        cy.get(".hsg-frus__doc-entry").should("have.length", 30);
    });
});

describe("subchapter listing", () => {
    // A subchapter holds documents like a chapter; it used to fall through to
    // the prose rendering, which showed nothing but the prev/next links.
    it("lists its documents", () => {
        cy.visit("historicaldocuments/frus1861/subch1");
        cy.get("h1.hsg-frus__division-title").should("contain.text", "Case of the Perthshire");
        cy.get(".hsg-frus__doc-entry").should("have.length", 5);
        cy.get(".hsg-frus__doc-entry .hsg-frus__doc-title a").first()
            .should("have.attr", "href").and("match", /\/frus1861\/d106$/);
        cy.get(".hsg-frus__pagination").should("not.exist");
    });
});

describe("pending chapter listing", () => {
    it("shows the chapter's publication notice below its title", () => {
        cy.visit("historicaldocuments/frus1977-80v27/ch9");
        cy.get(".hsg-frus__division-notes")
            .should("contain.text", "will be published once all documents have been cleared")
            .find("a").should("have.attr", "href").and("match", /\/frus1977-80v27\/about-the-digital-edition$/);
    });

    // Reference parity (OP#1549): an unpublished document is listed with a
    // link to its placeholder page and the placeholder note below its title.
    it("links each pending document and shows its placeholder note", () => {
        cy.visit("historicaldocuments/frus1977-80v27/ch1");
        cy.get(".hsg-frus__doc-entry.pending").first().within(() => {
            cy.get(".hsg-frus__doc-title a")
                .should("have.text", "Document 1")
                .and("have.attr", "href").and("match", /\/frus1977-80v27\/d1$/);
            cy.get(".hsg-frus__doc-placeholder")
                .should("contain.text", "will be published once its chapter has been cleared")
                .find("a").should("have.attr", "href").and("match", /\/frus1977-80v27\/about-the-digital-edition$/);
        });
        cy.get(".hsg-frus__doc-entry.pending .hsg-frus__doc-title a").first().click();
        cy.location("pathname").should("match", /\/frus1977-80v27\/d1$/);
        cy.get("main").invoke("text").invoke("replace", /\s+/g, " ")
            .should("contain", "will be published once its chapter has been cleared");
    });
});
