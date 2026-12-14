// The FRUS History subsection (OP#1294): the "Toward 'Thorough, Accurate,
// and Reliable'" monograph landing and division pages, the documents /
// research / events collections and the Appendix A production chart, all
// backed by the frus-history data package. Reference parity with hsg-shell's
// pages/historicaldocuments/frus-history/*.
//
// Every count of data-derived content uses a lower bound per CLAUDE.md
// "Cypress assertions on data-package counts": frus-history's collections
// are slow-moving (monograph frozen since 2015) but the package keeps
// getting releases. Write-time values: 63 documents, 28 authored articles,
// 13 events, 29 monograph TOC entries.

const SECTION = "historicaldocuments/frus-history";

// The tests share one visit.
describe("the FRUS History landing page", { testIsolation: false }, () => {
    before(() => cy.visit(SECTION));

    it("features the book like a FRUS volume landing (OP#1603)", () => {
        cy.get("main article.hsg-frus__landing h1", { timeout: 15000 }).should(
            "contain.text",
            "Foreign Relations of the United States"
        );
        cy.get("main .hsg-frus__cover").should("have.attr", "src").and("match", /frus-history\.png$/);
        cy.get("main .hsg-frus__meta dt").then(($dt) => {
            expect([...$dt].map((dt) => dt.textContent.trim())).to.deep.eq(["Authors:", "Publisher:", "Printed edition:"]);
        });
        cy.get("main .hsg-frus__meta dd").first().should("contain.text", "William B. McAllister");
        cy.get("main .hsg-frus__meta").should("contain.text", "Office of the Historian, U.S. Department of State")
            .and("contain.text", "March 2015");
        cy.get("main a.hsg-frus__open").should("have.text", "Open")
            .and("have.attr", "href").and("match", /frus-history\/epigraph$/);
        cy.get("main .usa-prose p").should("contain.text", "explores the");
        cy.get("main .toc-inner").should("not.exist");
    });

    it("lists the book's contents, then the FRUS History block, then the section list", () => {
        cy.get("aside.before > *").then(($panels) => {
            expect($panels[0].matches("nav.toc")).to.be.true;
            expect($panels[1].matches("nav.hsg-frus-history__nav")).to.be.true;
            expect($panels[2].matches("nav.hsg-section-nav")).to.be.true;
        });
        cy.get("aside.before nav.toc a").should("have.length.at.least", 20);
        cy.get("aside.before nav.toc a[href$='frus-history/chapter-1']").should("exist");
        cy.get("aside.before nav.hsg-frus-history__nav a").then(($a) => {
            expect([...$a].map((a) => a.textContent.trim())).to.deep.eq(["Monograph", "Documents", "Research", "Events"]);
        });
    });

    it("offers the ebook downloads as buttons in the card, beneath Open", () => {
        const dl = ".hsg-frus__landing-summary > .hsg-frus__open + .hsg-frus__ways-to-explore";
        cy.get(`${dl} .hsg-frus__label`).should("have.text", "Download");
        cy.get(`${dl} a.hsg-frus__download`).should("have.length", 3);
        cy.get(`${dl} a.hsg-frus__download`).eq(0).should("contain.text", "EPUB").and("have.attr", "href").and("match", /frus-history\.epub$/);
        cy.get(`${dl} a.hsg-frus__download`).eq(1).should("contain.text", "Mobi");
        cy.get(`${dl} a.hsg-frus__download`).eq(2).should("contain.text", "PDF").and("have.attr", "href").and("match", /frus-history\.pdf$/);
        cy.get(dl).should("contain.text", "Ebook editions last updated: November 25, 2020.");
        cy.get(`${dl} a`).contains("About ebooks").should("have.attr", "href").and("match", /historicaldocuments\/ebooks$/);
        cy.get("aside.after a.hsg-frus__download").should("not.exist");
        cy.get("aside.before #downloads, aside.before #sections").should("not.exist");
    });
});

// The short FRUS History block (OP#1603) on every interior page, with the
// part the page belongs to marked; no lists of individual items.
describe("the FRUS History block", () => {
    [
        ["chapter-1", "Monograph"],
        ["appendix-a", "Monograph"],
        ["documents", "Documents"],
        ["documents/1957-03-21-kennan-to-leopold", "Documents"],
        ["research", "Research"],
        ["research/the-first-volume", "Research"],
        ["events", "Events"],
    ].forEach(([page, current]) => {
        it(`marks ${current} on ${page}`, () => {
            cy.visit(`${SECTION}/${page}`);
            cy.get("aside.before nav.hsg-frus-history__nav a.usa-current").should("have.length", 1).and("have.text", current);
            cy.get("aside.before nav.hsg-frus-history__nav + nav.hsg-section-nav").should("exist");
            cy.get("aside.before #sections").should("not.exist");
        });
    });
});

describe("a monograph division page", () => {
    it("renders a chapter with prev/next and a highlighted TOC entry", () => {
        cy.visit(`${SECTION}/chapter-1`);
        cy.get("main h1", { timeout: 15000 }).should("contain.text", "Chapter 1");
        cy.get("main .usa-pagination__previous-page").should("exist");
        cy.get("main .usa-pagination__next-page").should("exist");
        cy.get("aside.before .usa-sidenav a.usa-current").should("contain.text", "Chapter 1");
    });

    it("renders a part as a contents list of its chapters", () => {
        cy.visit(`${SECTION}/part-1`);
        cy.get("main h1", { timeout: 15000 }).should("contain.text", "Part I");
        cy.get("main ul.usa-list a").should("have.length.at.least", 4);
    });

    it("returns 404 for an unknown section id", () => {
        cy.request({ url: `${SECTION}/no-such-section`, failOnStatusCode: false })
            .its("status")
            .should("eq", 404);
    });
});

describe("the documents list", () => {
    it("groups by posting batch by default, with the sort toggle", () => {
        cy.visit(`${SECTION}/documents`);
        cy.get("main h1", { timeout: 15000 }).should("have.text", "Documents");
        cy.get("main").should("contain.text", "sorted by date posted");
        cy.get("main ol a").should("have.length.at.least", 50);
        cy.get("main a[href='?sort-by=created']").should("exist");
    });

    it("sorts flat by document date with ?sort-by=created", () => {
        cy.visit(`${SECTION}/documents?sort-by=created`);
        cy.get("main ol > li", { timeout: 15000 }).should("have.length.at.least", 50);
        cy.get("main").should("contain.text", "sorted by document date");
        cy.get("main a[href='?sort-by=posted']").should("exist");
    });
});

describe("a document page", () => {
    it("renders the document with its source note and sidebar highlight", () => {
        cy.visit(`${SECTION}/documents/1957-03-21-kennan-to-leopold`);
        cy.get("main h1", { timeout: 15000 }).should(
            "contain.text",
            "Correspondence Between Richard Leopold and George Kennan"
        );
        cy.get("main").should(
            "contain.text",
            "A scan of the original document is available for download"
        );
        cy.get("aside.before nav.hsg-frus-history__nav a.usa-current").should("have.text", "Documents");
    });

    it("returns 404 for an unknown document id", () => {
        cy.request({ url: `${SECTION}/documents/no-such-document`, failOnStatusCode: false })
            .its("status")
            .should("eq", 404);
    });
});

describe("the research list", () => {
    it("lists the authored sesquicentennial posts, most recent first", () => {
        cy.visit(`${SECTION}/research`);
        cy.get("main .article-container", { timeout: 15000 }).should("have.length.at.least", 25);
        cy.get("main .article-container h3 a")
            .first()
            .should("have.attr", "href")
            .and("match", /frus-history\/research\//);
        cy.get("main .article-container").first().should("contain.text", "By ");
    });

    it("puts each post's date on its own line, below the byline", () => {
        cy.visit(`${SECTION}/research`);
        cy.get("main .article-container", { timeout: 15000 }).each(($post) => {
            const byline = $post.find("p.hsg-article-byline")[0];
            const time = $post.find("p.hsg-article-date time")[0];
            expect(byline.textContent).to.match(/^By \S/);
            expect(time.getAttribute("datetime")).to.match(/^\d{4}-\d{2}-\d{2}$/);
            expect(time.getBoundingClientRect().top).to.be.at.least(
                byline.getBoundingClientRect().bottom - 1
            );
        });
    });
});

describe("an article page", () => {
    it("renders the byline with the Released date and sidebar highlight", () => {
        cy.visit(`${SECTION}/research/the-first-volume`);
        cy.get("main h1", { timeout: 15000 }).should(
            "contain.text",
            "Exploring the History of the First"
        );
        cy.get("main h4").should("contain.text", "Released");
        cy.get("aside.before nav.hsg-frus-history__nav a.usa-current").should("have.text", "Research");
    });

    it("returns 404 for an unknown article id", () => {
        cy.request({ url: `${SECTION}/research/no-such-article`, failOnStatusCode: false })
            .its("status")
            .should("eq", 404);
    });
});

describe("the events page", () => {
    it("shows Recent Events with one block per event", () => {
        cy.visit(`${SECTION}/events`);
        cy.get("main h1", { timeout: 15000 }).should("contain.text", "Recent Events");
        cy.get("main div.frus-history-event").should("have.length.at.least", 10);
    });
});

describe("the Appendix A chart page", () => {
    it("serves the graph target, dataset toggles and highlighted TOC entry", () => {
        cy.visit(`${SECTION}/appendix-a`);
        cy.get("main #graph", { timeout: 15000 }).should("exist");
        cy.get("main #graph-fieldset input[type=checkbox]").should("have.length", 3);
        cy.get("aside.before .usa-sidenav a.usa-current").should("contain.text", "Appendix A");
    });
});

// An id of the monograph that is no division (OP#1674) redirects to the
// division page showing it, as on hsg-shell; the index's page references
// link there directly.
describe("ids inside a monograph division", () => {
    [
        ["an index anchor", "b_1025", "/chapter-11#b_1025"],
        ["a range of index anchors", "range(b_1240-start,b_1240-end)", "/chapter-1#b_1240-start"],
        ["a footnote", "chapter-1fn4", "/chapter-1#chapter-1fn4"],
        ["an index entry", "in21", "/index#in21"],
        ["the book's own id", "frus-history", ""],
    ].forEach(([what, id, target]) => {
        it(`redirects ${what} to its page`, () => {
            cy.request({ url: `${SECTION}/${id}`, followRedirect: false }).then((response) => {
                expect(response.status).to.eq(301);
                expect(response.headers.location).to.match(new RegExp(`/${SECTION}${target}$`));
            });
        });
    });

    it("returns 404 for ids the book does not have", () => {
        ["no-such-id", "range(no-such-id,no-such-end)"].forEach((id) => {
            cy.request({ url: `${SECTION}/${id}`, failOnStatusCode: false }).its("status").should("eq", 404);
        });
    });

    it("links the index's page references to the place in the chapter", () => {
        cy.visit(`${SECTION}/index`);
        cy.get("main .hsg-frus__prose a.tei-ref", { timeout: 15000 }).should("have.length.at.least", 1000)
            .then(($a) => {
                expect([...$a].filter((a) => a.getAttribute("href").startsWith("#"))).to.have.length(0);
            });
        cy.get(`main a.tei-ref[href$='/${SECTION}/chapter-11#b_1025']`).should("have.text", "280");
        cy.get(`main a.tei-ref[href$='/${SECTION}/chapter-1#b_1240-start']`).should("exist");
    });

    it("renders the anchors in the text, a range's ends included, not as footnotes", () => {
        cy.visit(`${SECTION}/chapter-11`);
        cy.get("main .hsg-frus__prose p #b_1025", { timeout: 15000 }).should("exist");
        // this range ends in the next chapter
        cy.visit(`${SECTION}/chapter-2`);
        cy.get("main .hsg-frus__prose p #b_1240-end", { timeout: 15000 }).should("exist");
        cy.visit(`${SECTION}/chapter-1`);
        cy.get("main .hsg-frus__prose p #b_1240-start", { timeout: 15000 }).should("exist");
        cy.get("main dl.footnote").should("have.length.at.least", 20).each(($note) => {
            expect($note.find(".fn-content").text().trim().length).to.be.greaterThan(1);
        });
    });
});
