// Covers #1149 "Read the department's history publications" -- Short
// History/Buildings (TEI monograph TOC + division), Diplomatic Couriers
// (video + transcript), and the WWI/Marine Corps static pamphlet pages.
//
// baseUrl is http://localhost:8080/exist/apps/hsg-jinks (cypress.config.cjs).
// Override for a remapped host port, e.g.
// `cypress run --config baseUrl=http://localhost:8090/exist/apps/hsg-jinks`.

describe("Short History and Buildings: TOC, chapter, prev/next, sidebar", () => {
    it("Short History: TOC lists chapters, opens a chapter, and the sidebar marks it current", () => {
        cy.visit("departmenthistory/short-history");
        cy.get("main h1").should("contain.text", "A Short History of the Department of State");
        cy.contains(".usa-sidenav a", "Foundations of Foreign Affairs").click();
        cy.location("pathname").should("match", /short-history\/foundations$/);
        cy.get("main h1").should("contain.text", "Foundations of Foreign Affairs");
        cy.get("nav[aria-label='Side navigation'] a.usa-current").should("contain.text", "Foundations of Foreign Affairs");
    });

    it("Short History: moves forward with Next and the breadcrumb tracks the current chapter/subchapter", () => {
        cy.visit("departmenthistory/short-history/foundations");
        cy.get(".usa-pagination__next-page").click();
        cy.location("pathname").should("match", /short-history\/origins$/);
        cy.get("main h1").should("contain.text", "Origins of a Diplomatic Tradition");
        cy.get("nav[aria-label='breadcrumb']").first().within(() => {
            cy.contains("a", "Short History");
            cy.contains("a", "Foundations of Foreign Affairs");
            cy.contains("li", "Origins of a Diplomatic Tradition");
        });
    });

    it("Buildings: flat TOC (no nested subchapters), first section has no Previous", () => {
        cy.visit("departmenthistory/buildings");
        cy.get("main h1").should("contain.text", "Buildings of the Department of State");
        cy.contains(".usa-sidenav a", "Introduction").click();
        cy.location("pathname").should("match", /buildings\/intro$/);
        cy.get(".usa-pagination__previous-page").should("not.exist");
    });

    it("rejects a whitespace-mangled section id (exact-division guard)", () => {
        cy.request({ url: "departmenthistory/short-history/foundations%20origins", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
        cy.request({ url: "departmenthistory/short-history/foundations%20", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
    });
});

describe("Diplomatic Couriers: series page, film, video, transcript", () => {
    it("opens a film from the series page and shows the YouTube embed and transcript", () => {
        cy.visit("departmenthistory/diplomatic-couriers");
        cy.contains("a", "Through the Khyber Pass").click();
        cy.location("pathname").should("match", /diplomatic-couriers\/through-the-khyber-pass$/);
        cy.get("main h1").should("contain.text", "Through the Khyber Pass");
        cy.contains("h2", "Transcript").should("exist");
        cy.get("main").contains("MR VERREOS").should("exist");
        cy.get("main .hsg-video iframe")
            .should("have.attr", "src", "https://www.youtube-nocookie.com/embed/bPZ0SlFV68Y")
            .and("have.attr", "title", "U.S. Diplomatic Couriers: Through the Khyber Pass");
        cy.contains("main .hsg-video__link a", "on YouTube")
            .should("have.attr", "href", "https://www.youtube.com/watch?v=bPZ0SlFV68Y");
        cy.request("departmenthistory/diplomatic-couriers/through-the-khyber-pass").its("body").should("not.match", /brightcove/i);
    });

    it("404s an unknown film id (the id whitelist, not a collection scan)", () => {
        cy.request({ url: "departmenthistory/diplomatic-couriers/nosuchfilm", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
    });
});

describe("WWI and Marine Corps: static pamphlet pages with PDF downloads", () => {
    it("Marine Corps page reads and links its PDF via a usa-button", () => {
        cy.visit("departmenthistory/marine-corps");
        cy.get("main h1").should("contain.text", "The U.S. Marine Corps and the Department");
        cy.contains("a.usa-button", "Download PDF").should("have.attr", "href").and("match", /static\.history\.state\.gov/);
    });

    it("WWI page reads and links both of its PDFs", () => {
        cy.visit("departmenthistory/wwi");
        cy.get("main h1").should("contain.text", "World War I and the Department");
        cy.get("a.usa-button").should("have.attr", "href").and("match", /static\.history\.state\.gov/);
    });
});

describe("breadcrumbs lead back to the section landing", () => {
    it("Short History chapter breadcrumb links back through the section", () => {
        // the Short History is filed under More Resources (OP#1605, OP#1635)
        cy.visit("departmenthistory/short-history/foundations");
        cy.get("nav[aria-label='breadcrumb']").first().contains("a", "More Resources").click();
        cy.location("pathname").should("match", /more-resources$/);
    });
});

// Known gap, not yet fixed (tracked under #1147's data-transformation scope,
// deliberately out of scope for #1134/#1135): the 108 Short History/Buildings
// graphics carry bare filenames with no S3 base-URI resolution, so `<img>`
// src attributes do not currently resolve. No assertion here pending that fix
// -- asserting it now would either be a false negative or would need to be
// skipped, and either hides the real, still-open gap rather than tracking it.

// Publication landing pages (OP#1604): the contents in the left sidebar,
// above the section list, and an Open button to the first section in place
// of the contents in the body.
describe("publication landing pages", () => {
    it("Buildings is drawn as a FRUS volume landing, with its cover", () => {
        cy.visit("departmenthistory/buildings");
        cy.get("main article.hsg-frus__landing h1").should("have.text", "Buildings of the Department of State");
        cy.get("main .hsg-frus__cover").should("have.attr", "src", "https://static.history.state.gov/buildings/1-homes-cover.jpg");
        cy.get("main .hsg-frus__meta").should("contain.text", "Department of State").and("contain.text", "1985");
        cy.get("main a.hsg-frus__open").should("have.text", "Open")
            .and("have.attr", "href").and("match", /buildings\/intro$/);
        cy.get("main .usa-sidenav").should("not.exist");
        cy.get("aside.before > nav.toc + nav.hsg-section-nav").should("exist");
        cy.get("aside.before nav.toc a").first().should("have.text", "Introduction");
        cy.get("aside.before nav.toc a.usa-current").should("not.exist");
    });

    it("Short History has an Open button beneath the Note to Readers", () => {
        cy.visit("departmenthistory/short-history");
        cy.get("main .usa-alert + .hsg-monograph__open a.hsg-frus__open").should("have.text", "Open")
            .and("have.attr", "href").and("match", /short-history\/foundations$/);
        cy.get("main .usa-sidenav").should("not.exist");
        cy.get("aside.before > nav.toc + nav.hsg-section-nav").should("exist");
        cy.get("aside.before nav.toc a").first().should("contain.text", "Foundations of Foreign Affairs");
    });

    it("Short History's Open button keeps its width and is centered in the page's column", () => {
        cy.viewport(1440, 900);
        cy.visit("departmenthistory/short-history");
        cy.get("main .usa-alert").then(($alert) => {
            const column = $alert[0].getBoundingClientRect();
            cy.get("main a.hsg-frus__open").then(($button) => {
                const button = $button[0].getBoundingClientRect();
                expect(button.width).to.be.closeTo(320, 1);
                expect(button.left - column.left).to.be.closeTo(column.right - button.right, 2);
            });
        });
    });
});

// A publication's Contents lists chapter titles, not article titles, on
// every page (OP#1606). A chapter's page shows its introduction only,
// with its articles listed beneath it, and Next leads to the first one.
describe("Short History: chapter titles in the contents, a chapter's articles on its page", () => {
    const sublists = "aside.before nav.toc .usa-sidenav__sublist";

    it("lists chapters only, on the landing, chapter and article pages", () => {
        ["departmenthistory/short-history", "departmenthistory/short-history/foundations", "departmenthistory/short-history/origins"].forEach((page) => {
            cy.visit(page);
            cy.get("aside.before nav.toc > ul > li").should("have.length.at.least", 6);
            cy.get(sublists).should("not.exist");
            cy.get("aside.before nav.toc a").contains("Origins of a Diplomatic Tradition").should("not.exist");
        });
    });

    it("marks the chapter on its own page and on its articles' pages", () => {
        cy.visit("departmenthistory/short-history/foundations");
        cy.get("aside.before nav.toc a.usa-current").should("have.attr", "aria-current", "page")
            .and("contain.text", "Foundations of Foreign Affairs");
        cy.visit("departmenthistory/short-history/origins");
        cy.get("aside.before nav.toc a.usa-current").should("contain.text", "Foundations of Foreign Affairs");
    });

    it("shows the chapter's introduction, not its articles, and lists the articles beneath it", () => {
        cy.visit("departmenthistory/short-history/foundations");
        cy.get("main h1").should("have.text", "Foundations of Foreign Affairs, 1775-1823");
        cy.get("main .usa-prose").should("contain.text", "American diplomats played a key role")
            .and("not.contain.text", "Despite their status as colonial subjects");
        cy.get("main nav.hsg-monograph__chapter-contents h2").should("have.text", "Contents");
        cy.get("main nav.hsg-monograph__chapter-contents li a").then(($a) => {
            const hrefs = [...$a].map((a) => a.getAttribute("href").replace(/^.*\//, ""));
            expect(hrefs.slice(0, 2)).to.deep.eq(["origins", "diplomacy"]);
            expect(hrefs[hrefs.length - 1]).to.eq("conc1");
        });
        cy.get("main .usa-pagination__previous-page").should("not.exist");
        cy.get("main .usa-pagination__next-page").should("have.attr", "href").and("match", /short-history\/origins$/);
    });

    it("an article's page has no chapter contents, and Previous leads back to its chapter", () => {
        cy.visit("departmenthistory/short-history/origins");
        cy.get("main nav.hsg-monograph__chapter-contents").should("not.exist");
        cy.get("main .usa-pagination__previous-page").should("have.attr", "href").and("match", /short-history\/foundations$/);
        cy.get("main .usa-pagination__next-page").should("have.attr", "href").and("match", /short-history\/diplomacy$/);
    });
});
