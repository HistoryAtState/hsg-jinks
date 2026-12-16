// Interior division page chrome and sidebar: the volume-title h2 above the
// content, prev/next on section pages, the "Page N" page-break markers, and
// the right-hand sidebar (Persons, Abbreviations & Terms as one USWDS in-page
// navigation). Reference parity with hsg-shell's volume-interior template
// (navigation title, fh:facets).
//
// frus1958-60v05mSupp is a frozen microfiche supplement (published 2020,
// content stable), so exact assertions against its data are safe.

const VOLUME_TITLE =
    "Foreign Relations of the United States, 1958–1960, Volume V, Microfiche Supplement, American Republics";

const SEC6 = "historicaldocuments/frus1958-60v05mSupp/sec6";

describe("section page (sec6)", () => {
    // The tests that only read the page share one visit; the tooltip and
    // link tests interact with it and run on their own.
    describe("reading", { testIsolation: false }, () => {
        before(() => cy.visit(SEC6));

        it("shows the volume title as navigation heading", () => {
            cy.get("main h2.hsg-navigation-title").should("have.text", VOLUME_TITLE);
        });

        it("has prev/next navigation to the neighboring sections", () => {
            cy.get(".hsg-frus__pager-prev").should("have.attr", "href").and("match", /\/frus1958-60v05mSupp\/sec5$/);
            cy.get(".hsg-frus__pager-next").should("have.attr", "href").and("match", /\/frus1958-60v05mSupp\/sec7$/);
        });

        it("renders page breaks as 'Page N' facsimile links, not bare numbers", () => {
            // plain links to the facsimile pages, at the page break ids
            // (this booklet's are booklet-pg_66 and so on), since OP#1335.
            // frus-tei 2 opens the section with the typeset page it starts on
            // (pgLXI) before the booklet's page 66, so not necessarily first.
            cy.get('main a.hsg-facs-link[href="booklet-pg_66"]')
                .should("contain.text", "Page 66");
        });

        it("gives Persons and Abbreviations & Terms a sidebar panel each", () => {
            cy.get("aside nav.hsg-frus__registers").should("have.length", 2);
            cy.get("aside nav.hsg-frus__registers").each(($nav) => {
                cy.wrap($nav).find("ul.hsg-frus__register-list").should("have.length", 1);
                cy.wrap($nav).should("have.attr", "aria-labelledby")
                    .then((id) => cy.wrap($nav).find(`h2#${id}`).should("have.length", 1));
            });
            cy.contains("aside", "On this page").should("not.exist");
        });

        it("labels the Persons panel with a link to the register", () => {
            cy.get("aside nav.hsg-frus__registers").eq(0).within(() => {
                cy.get("h2.usa-in-page-nav__heading a").should("contain.text", "Persons")
                    .and("have.attr", "href").and("match", /\/frus1958-60v05mSupp\/persons$/);
                // 8 persName refs in sec6; the supplement is frozen.
                cy.get("li").should("have.length", 8);
                cy.get("li").eq(0).find("a")
                    .should("contain.text", "Betancourt, Romulo")
                    .and("have.attr", "href").and("match", /\/persons#p_/);
            });
        });

        it("labels the Abbreviations & Terms panel with a link to the register", () => {
            cy.get("aside nav.hsg-frus__registers").eq(1).within(() => {
                cy.get("h2.usa-in-page-nav__heading a").should("contain.text", "Abbreviations & Terms")
                    .and("have.attr", "href").and("match", /\/terms$/);
                cy.get("li").should("have.length", 1);
                cy.get("li").eq(0).should("contain.text", "OAS");
            });
        });
    });

    it("shows a register entry's description as a USWDS tooltip", () => {
        // The USWDS script moves the title into the tooltip body and wraps
        // the link; the body shows on hover.
        cy.visit(SEC6);
        cy.contains(".hsg-frus__register-list a", "Betancourt, Romulo")
            .should("have.class", "usa-tooltip__trigger")
            .and("not.have.attr", "title");
        cy.contains(".hsg-frus__register-list a", "Betancourt, Romulo").trigger("mouseover");
        cy.contains(".usa-tooltip__body", "President of Venezuela").should("be.visible");
        cy.contains(".hsg-frus__register-list a", "OAS").trigger("mouseover");
        cy.contains(".usa-tooltip__body", "Organization of American States").should("be.visible");
    });

    it("keeps register links working", () => {
        // USWDS cancels clicks on usa-in-page-nav__link; register links must
        // not carry it.
        cy.visit(SEC6);
        cy.get(".hsg-frus__register-list a.usa-in-page-nav__link").should("not.exist");
        cy.contains(".hsg-frus__register-list a", "Betancourt, Romulo").click();
        cy.location("pathname").should("match", /\/frus1958-60v05mSupp\/persons$/);
        cy.location("hash").should("match", /^#p_/);
    });
});

// The tests only read the page, so they share one visit.
describe("document page (eta_d1) chrome", { testIsolation: false }, () => {
    before(() => cy.visit("historicaldocuments/frus1958-60v05mSupp/eta_d1"));

    it("shows the volume title as navigation heading", () => {
        cy.get("main h2.hsg-navigation-title").should("have.text", VOLUME_TITLE);
    });

    it("stacks title, content and pager in one column", () => {
        // Regression: content and pager used to render side by side because
        // the layout's main is a flex row assigning flex: 1 per child.
        cy.get("main > *").should("have.length", 1);
        cy.get("main .hsg-frus__pager").then(($pager) => {
            cy.get("main .tei-TEI").then(($content) => {
                expect($pager[0].getBoundingClientRect().top).to.be.greaterThan(
                    $content[0].getBoundingClientRect().bottom - 1
                );
            });
        });
    });

    it("shows the register lists in the sidebar", () => {
        cy.get(".hsg-frus__register-list").should("have.length.at.least", 1);
    });
});

describe("container pages keep the sidebar minimal", () => {
    it("chapter page has no register lists", () => {
        cy.visit("historicaldocuments/frus1958-60v05mSupp/ch1");
        cy.get(".hsg-frus__registers").should("not.exist");
        // Division listings show the volume title as a linked overline (OP#1479).
        cy.get("main .hsg-frus__overline a").should("have.text", VOLUME_TITLE);
    });

    it("compilation page has no register lists", () => {
        cy.visit("historicaldocuments/frus1958-60v05mSupp/comp1");
        cy.get(".hsg-frus__registers").should("not.exist");
    });
});

describe("FRUS cross-reference resolution (PR #32 review)", () => {
    // The corpus encodes document references as bare fragments ("#bl_d5")
    // and cross-volume pointers ("frusXXX#dN"); both must become app URLs
    // (shell's pmf:ref parity), since in the per-division v2 data the
    // target is a different file and a fragment href goes nowhere.
    it("resolves same-volume document refs on a section page", () => {
        cy.visit("historicaldocuments/frus1958-60v05mSupp/sec2");
        cy.contains("main a", "BL–5")
            .should("have.attr", "href")
            .and("match", /\/historicaldocuments\/frus1958-60v05mSupp\/bl_d5$/);
        cy.contains("main a", "BL–15")
            .should("have.attr", "href")
            .and("match", /\/historicaldocuments\/frus1958-60v05mSupp\/bl_d15$/);
    });

    it("navigates a document ref to the document page", () => {
        cy.visit("historicaldocuments/frus1958-60v05mSupp/sec2");
        cy.contains("main a", "BL–5").click();
        cy.location("pathname").should("match", /historicaldocuments\/frus1958-60v05mSupp\/bl_d5$/);
        cy.get("main h2.hsg-navigation-title").should("contain.text", "Microfiche Supplement");
    });

    it("resolves cross-volume refs to the other volume's document URL", () => {
        cy.visit("historicaldocuments/frus1958-60v05mSupp/eta_d1");
        cy.get('main a[href$="/historicaldocuments/frus1958-60v10p2/d303"]').should("exist");
    });

    it("maps page refs to the page's URL, its id", () => {
        // "#pg31": a page's facsimile URL is its page break's id
        cy.visit("historicaldocuments/frus1861/toc");
        cy.get('main a[href$="/historicaldocuments/frus1861/pg31"]').should("exist");
        cy.get('main a[href$="/historicaldocuments/frus1861/pg_31"]').should("not.exist");
        cy.request("historicaldocuments/frus1861/pg31").its("status").should("eq", 200);
    });

    it("links a footnote of another document as a fragment of that document (OP#1551)", () => {
        // "#d269-f3" is the footnote marker in d269, not a page of its own.
        cy.visit("historicaldocuments/frus1977-80v27/d273");
        cy.get('main a.tei-ref[href$="/historicaldocuments/frus1977-80v27/d269#d269-f3"]').first().click();
        cy.location("pathname").should("match", /\/frus1977-80v27\/d269$/);
        cy.location("hash").should("eq", "#d269-f3");
        cy.get("#d269-f3").should("exist");
        cy.get('main a[href$="/historicaldocuments/frus1977-80v27/d269-f3"]').should("not.exist");
    });

    it("drops the frus: prefix of cross-volume refs", () => {
        // "frus:frus1981-88v03" in the preface's list of related volumes
        cy.visit("historicaldocuments/frus1981-88v05/preface");
        cy.get('main a[href$="/historicaldocuments/frus1981-88v03"]').should("exist");
        cy.get('main a[href*="/historicaldocuments/frus:"]').should("not.exist");
    });
});

describe("ODD audit regressions (PR #32 review)", () => {
    it("resolves FRUS document graphics against static.history.state.gov/frus", () => {
        cy.visit("historicaldocuments/frus1981-88v05/appC");
        cy.get("main img.tei-graphic")
            .first()
            .should("have.attr", "src")
            .and("match", /^https:\/\/static\.history\.state\.gov\/frus\/frus1981-88v05\/.+\.png$/);
    });

    it("keeps cell renditions from the source", () => {
        cy.visit("historicaldocuments/frus1861/d180");
        cy.get("main td.document_middle").should("have.length.at.least", 1);
    });
});
