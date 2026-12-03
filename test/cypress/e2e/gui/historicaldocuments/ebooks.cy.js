// The "Foreign Relations Ebooks" page (OP#1293), reference parity with
// hsg-shell: https://history.state.gov/historicaldocuments/ebooks
//
// The FAQ is static content (exact assertions, including the deep-link
// anchor ids that exist in the wild); the catalog is data-derived from the
// FRUS volumes carrying epub relatedItems, so its counts use lower bounds
// per CLAUDE.md "Cypress assertions on data-package counts" (the dev
// container has 6 volumes with ebooks plus the frus-history monograph).

// The tests only read the page, so they share one visit.
describe("the ebooks page", { testIsolation: false }, () => {
    before(() => cy.visit("historicaldocuments/ebooks"));

    it("returns HTTP 200", () => {
        cy.request("historicaldocuments/ebooks").its("status").should("eq", 200);
    });

    it("shows the page heading", () => {
        cy.get("main h1", { timeout: 15000 }).should("have.text", "Ebooks Initiative");
    });

    it("keeps every FAQ deep-link anchor from the reference page", () => {
        cy.get("main #faq", { timeout: 15000 }).should("exist");
        cy.get("main #tested-devices-and-apps").should("exist");
        cy.get("main #adding-ebooks-to-devices").should("exist");
        cy.get("main #side-loading").should("exist");
        cy.get("main #embedding-the-catalog").should("exist");
        cy.get("main #citing-frus-ebooks").should("exist");
        cy.get("main #known-issues").should("exist");
        cy.get("main #helpful-tips").should("exist");
        cy.get("main #feedback").should("exist");
    });

    it("renders the ebook catalog with an entry per volume", () => {
        cy.get("main #catalog", { timeout: 15000 })
            .find("li.hsg-ebook")
            .should("have.length.at.least", 3);
        cy.get("main #catalog > p").should("contain.text", "volumes are currently available");
    });

    it("includes the frus-history monograph entry (package installed in dev)", () => {
        cy.get("main #catalog li.hsg-ebook#frus-history", { timeout: 15000 })
            .find("a.usa-button").should("contain.text", "PDF");
    });

    it("shows the FAQ under an h2, each question a USWDS accordion like the About FAQ", () => {
        cy.get("main #faq > h2").should("have.text", "FAQ");
        cy.get("main #faq h3").should("not.contain.text", "FAQ");
        cy.get("main #faq .usa-accordion.hsg-faq .usa-accordion__button").then(($buttons) => {
            expect($buttons.length).to.be.at.least(1);
            [...$buttons].forEach((button, i) => {
                expect(button.getAttribute("aria-expanded")).to.eq("false");
                const panel = button.ownerDocument.getElementById(button.getAttribute("aria-controls"));
                expect(panel, "panel of " + button.textContent.trim()).to.exist;
                expect(panel.hidden).to.eq(true);
            });
        });
    });

    it("opens a FAQ answer when its question is clicked", () => {
        cy.get("main #faq .usa-accordion__button").eq(1).as("question").click();
        cy.get("@question").should("have.attr", "aria-expanded", "true")
            .invoke("attr", "aria-controls").then((id) => {
                cy.get(`#${id}`).should("be.visible");
            });
    });

    it("links EPUB downloads to the static S3 bucket", () => {
        cy.get("main #catalog a:contains('EPUB')", { timeout: 15000 })
            .first()
            .should("have.attr", "href")
            .and("match", /static\.history\.state\.gov/);
    });

    it("names the page in the breadcrumb as its title does (OP#1536)", () => {
        cy.get('nav[aria-label="breadcrumb"] li', { timeout: 15000 }).last()
            .invoke("text").then((text) => expect(text.trim()).to.eq("Ebooks Initiative"));
        cy.get("main h1").should("have.text", "Ebooks Initiative");
    });

    it("names the page Ebooks Initiative, as the site menu does", () => {
        cy.title().should("eq", "Ebooks Initiative - Office of the Historian");
    });

    it("leaves empty parts out of volume titles (frus1861 has no volume number)", () => {
        cy.get("main #catalog .usa-card__heading", { timeout: 15000 }).each(($h) => {
            expect($h.text()).not.to.match(/,\s*,/);
        });
        cy.get('main #catalog a[href$="/historicaldocuments/frus1861"]').first()
            .invoke("text").should("match", /, 1861, At the Commencement/);
    });

    it("gives the intro and the catalog the same width (OP#1536)", () => {
        cy.get("main .hsg-ebooks > p").first().then(($p) => {
            cy.get("main #catalog .hsg-ebook .usa-card__container").first().then(($card) => {
                expect($card[0].getBoundingClientRect().width)
                    .to.be.closeTo($p[0].getBoundingClientRect().width, 2);
            });
        });
    });

    it("shows each volume as a flag card: cover left, outline downloads in one row, right-aligned (OP#1536)", () => {
        cy.get("main #catalog .hsg-ebook").each(($card) => {
            expect($card).to.have.class("usa-card").and.to.have.class("usa-card--flag");
        });
        cy.get("main #catalog .hsg-ebook").first().then(($card) => {
            const cover = $card.find(".hsg-ebook__cover")[0].getBoundingClientRect();
            const heading = $card.find(".usa-card__heading")[0].getBoundingClientRect();
            const footerEl = $card.find(".usa-card__footer")[0];
            const footerContentRight = footerEl.getBoundingClientRect().right
                - parseFloat(getComputedStyle(footerEl).paddingRight);
            const buttons = [...$card.find(".usa-card__footer a.usa-button")];
            expect(heading.left).to.be.at.least(cover.right);
            const rects = buttons.map((b) => b.getBoundingClientRect());
            rects.forEach((r) => {
                expect(r.top).to.be.closeTo(rects[0].top, 1);
                expect(r.left).to.be.at.least(cover.right);
            });
            // Right-aligned: USWDS's button group has a small negative side
            // margin, so the last button may end up to 0.5rem past the
            // footer's content edge.
            expect(rects[rects.length - 1].right).to.be.closeTo(footerContentRight, 8);
            buttons.forEach((b) => expect(b).to.have.class("usa-button--outline"));
        });
    });

    it("documents the OPDS catalog URL in the embedding section", () => {
        cy.get("main a[href='https://history.state.gov/api/v1/catalog']", { timeout: 15000 })
            .should("exist");
    });

    it("lists the page in the Historical Documents section list, marked current (OP#1571)", () => {
        // The section list in the left sidebar replaced the card band
        // below the content (OP#1400) in OP#1571.
        cy.get("aside.before .hsg-section-nav #section-nav-heading", { timeout: 15000 })
            .should("have.text", "Historical Documents");
        cy.get("aside.before .hsg-section-nav a[aria-current]").should("have.length", 1)
            .and("have.class", "usa-current")
            .and("have.attr", "aria-current", "page");
        cy.get("aside.before .hsg-section-nav a[aria-current]")
            .should("have.attr", "href").and("match", /historicaldocuments\/ebooks$/);
        cy.get(".hsg-historicaldocuments-nav").should("not.exist");
    });
});

describe("the ebooks page width (OP#1536)", () => {
    it("keeps to the main column of a page with a right sidebar on desktop", () => {
        cy.viewport(1440, 900);
        cy.visit("historicaldocuments/ebooks");
        cy.get("main .hsg-ebooks", { timeout: 15000 }).then(($page) => {
            const doc = $page[0].ownerDocument;
            // Resolve the layout's band and sidebar widths with probe elements.
            const probe = (width) => {
                const el = doc.createElement("div");
                el.style.width = width;
                doc.body.appendChild(el);
                const px = el.getBoundingClientRect().width;
                el.remove();
                return px;
            };
            const band = probe("var(--jinks-page-band-width)");
            const sidebar = probe("var(--hsg-sidebar-width)");
            const gutter = probe("var(--uswds-space-3)");
            expect(sidebar).to.be.greaterThan(0);
            expect($page[0].getBoundingClientRect().width).to.be.closeTo(band - sidebar - gutter, 2);
        });
    });
});
