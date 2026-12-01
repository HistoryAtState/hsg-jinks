// All historicaldocuments page types share templates/layouts/hsg-content.html,
// which fills base10's shared "footer" block (present since base10 already
// carries the [% block footer %][% endblock %] container -- see the reference
// implementation in eeditiones/jinks commit dc65621e, "feat(serafin): add
// footer; fix styling") with the app's own templates/footer.html. Previously
// only templates/index.html included the footer directly.

const VOLUME = "historicaldocuments/frus1981-88v05";

[
    ["landing", VOLUME],
    ["comp", `${VOLUME}/comp`],
    ["chapter", `${VOLUME}/ch1`],
    ["document", `${VOLUME}/d1`],
].forEach(([kind, path]) => {
    it(`${kind} page has a footer`, () => {
        cy.visit(path);
        cy.get("footer.usa-footer").should("exist");
    });
});

// The footer carries real content in the navy design (#1086), in the theme's
// "side-by-side" layout of the USWDS big footer, without its brand section
// (OP#1566, theme.footer.brand false): the nav, whose collapsible columns end in Contact (Contact Us, mail, the
// office's own social accounts); the secondary section keeps the policy row. Nothing of the USWDS example survives -- no
// placeholder text, no dead javascript:void(0) links, no sign-up form.
describe("footer content", () => {
    // The tests at the default viewport share one visit.
    describe("at the default viewport", { testIsolation: false }, () => {
        before(() => cy.visit(`${VOLUME}/ch1`));

        it("has the three collapsible columns of the design", () => {
            cy.get("footer.usa-footer .usa-footer__primary-link").then(($h) =>
                expect([...$h].map((el) => el.textContent.trim())).to.deep.equal([
                    "Learn more",
                    "Topics",
                    "Contact",
                ])
            );
            cy.get(
                "footer.usa-footer .usa-footer__nav .usa-footer__contact.usa-footer__primary-content--collapsible"
            ).should("exist");
        });

        it("has no logo, agency name or parent agency link (OP#1566)", () => {
            cy.get("footer.usa-footer").within(() => {
                cy.get(".usa-footer__brand, .usa-footer__logo, .usa-footer__logo-img").should("not.exist");
                cy.get(".usa-footer__logo-heading, .usa-footer__agency-parent").should("not.exist");
            });
        });

        it("gives the nav the full width of the footer", () => {
            cy.get("footer.usa-footer .usa-footer__primary-section .grid-container").then(($c) => {
                const box = $c[0].getBoundingClientRect();
                const pad = parseFloat(getComputedStyle($c[0]).paddingLeft) + parseFloat(getComputedStyle($c[0]).paddingRight);
                cy.get("footer.usa-footer .usa-footer__nav").should(($n) => {
                    expect($n[0].getBoundingClientRect().width).to.be.closeTo(box.width - pad, 40);
                });
            });
        });

        it("carries the policy links in the bottom required-links row", () => {
            cy.get("footer.usa-footer .usa-footer__required-links a").then(($a) =>
                expect([...$a].map((el) => el.textContent.trim())).to.deep.equal([
                    "Accessibility Statement",
                    "Privacy Policy",
                    "External Link Policy",
                    "Copyright Information",
                    "Content Warning",
                ])
            );
        });

        it("carries the hsg-shell 'Learn more' links", () => {
            cy.get("footer.usa-footer .usa-footer__primary-content")
                .first()
                .find("a")
                .then(($a) =>
                    expect(
                        [...$a].map((el) => [el.textContent.trim(), el.getAttribute("href")])
                    ).to.deep.equal([
                        ["Home", "/exist/apps/hsg-jinks/"],
                        ["Search", "/exist/apps/hsg-jinks/search"],
                        ["About Us", "/exist/apps/hsg-jinks/about"],
                        ["FAQ", "/exist/apps/hsg-jinks/about/faq"],
                    ])
                );
        });

        it("sets the policy links off in the headings' colour", () => {
            cy.get("footer.usa-footer .usa-footer__primary-link")
                .first()
                .then(($h) => {
                    const heading = $h.css("color");
                    cy.get("footer.usa-footer .usa-footer__required-links a").each(($a) =>
                        expect($a.css("color")).to.equal(heading)
                    );
                });
        });

        it("links every topic within this app, department policies to state.gov", () => {
            ["Historical Documents", "Department History", "Countries"].forEach((label) => {
                cy.get("footer.usa-footer a")
                    .contains(label)
                    .should("have.attr", "href")
                    .and("match", /^\/exist\/apps\/hsg-jinks\//);
            });
            cy.get("footer.usa-footer a")
                .contains("Privacy Policy")
                .should("have.attr", "href", "https://www.state.gov/privacy-policy/");
        });

        it("reaches the office through Contact Us and mail, not by phone (OP#1459)", () => {
            cy.get("footer.usa-footer .usa-footer__contact .usa-footer__secondary-link > a").then(
                ($a) =>
                    expect([...$a].map((el) => el.getAttribute("href"))).to.deep.equal([
                        "/exist/apps/hsg-jinks/about/contact-us",
                        "mailto:history@state.gov",
                    ])
            );
            cy.get('footer.usa-footer a[href^="tel:"]').should("not.exist");
        });

        it("links the office's own social accounts", () => {
            cy.get("footer.usa-footer .usa-social-link").then(($a) =>
                expect([...$a].map((el) => el.getAttribute("href"))).to.deep.equal([
                    "https://x.com/HistoryAtState",
                    "https://github.com/HistoryAtState",
                ])
            );
        });

        it("sits on the navy ground of the design", () => {
            // The design's #173a57, snapped to the palette's primary-darkest (OP#1426).
            cy.get("footer.usa-footer").should(
                "have.css",
                "background-color",
                "rgb(17, 47, 78)"
            );
        });

        it("has no leftover USWDS example scaffold", () => {
            cy.get("footer.usa-footer").within(() => {
                cy.get('a[href="javascript:void(0);"]').should("not.exist");
                cy.get(".usa-sign-up").should("not.exist");
            });
            cy.get("footer.usa-footer")
                .invoke("text")
                .should("not.match", /<Secondary link|<Topic>|<Name of Agency>/);
        });
    });

    // cy.viewport is reset before every test, so these load the page at their own width.
    describe("at other widths", () => {
        beforeEach(() => cy.visit(`${VOLUME}/ch1`));

        it("keeps the column headings on one row at tablet width", () => {
            cy.viewport(800, 900);
            cy.get("footer.usa-footer .usa-footer__primary-link").then(($h) => {
                const tops = [...$h].map((el) => Math.round(el.getBoundingClientRect().top));
                expect(new Set(tops).size, "all column headings on one row").to.equal(1);
            });
        });

        it("draws the policy row's rule like the one above the header's navigation", () => {
            cy.viewport(1440, 900);
            cy.get(".usa-header--extended .usa-nav").then(($nav) => {
                const navBox = $nav[0].getBoundingClientRect();
                cy.get("footer.usa-footer .usa-footer__secondary-section").should(($s) => {
                    const s = $s[0];
                    const box = s.getBoundingClientRect();
                    expect($s.css("border-top-style")).to.equal("solid");
                    expect($s.css("border-top-width")).to.equal($nav.css("border-top-width"));
                    expect($s.css("border-top-color")).to.equal($nav.css("border-top-color"));
                    expect(box.left).to.be.closeTo(navBox.left, 1);
                    expect(box.right).to.be.closeTo(navBox.right, 1);
                });
            });
        });
    });
});

// Below mobile-lg (480px) USWDS runs the footer nav edge to edge and leaves
// the inset to its components (OP#1465). The document is wider than the
// viewport there in stock USWDS too (the gapped row's overhang, clipped by
// body overflow-x: hidden), so these check what a reader sees instead.
describe("footer on a phone", () => {
    beforeEach(() => {
        cy.viewport(390, 844);
        cy.visit(`${VOLUME}/ch1`);
    });

    // Once with the platform's scrollbar (overlay on macOS), once with a
    // classic, space-taking one as on Windows, Linux and CI runners: a band
    // sized with 100vw counts it and shifts the footer half a scrollbar left.
    [false, true].forEach((classicScrollbar) => {
        const label = classicScrollbar ? " (classic scrollbar)" : "";
        it(`keeps every text and icon at least 16px from the screen edges${label}`, () => {
            if (classicScrollbar) {
                cy.document().then((doc) => {
                    const style = doc.createElement("style");
                    style.textContent =
                        "::-webkit-scrollbar { width: 15px; } ::-webkit-scrollbar-thumb { background: #888; }";
                    doc.head.appendChild(style);
                });
                cy.document().its("documentElement.clientWidth").should("be.lessThan", 390);
            }
            cy.get(
                "footer.usa-footer :is(a, p, button, img, .usa-footer__primary-link)"
            ).each(($el) => {
                const el = $el[0];
                if (!el.getClientRects().length) return; // collapsed list
                const range = el.ownerDocument.createRange();
                range.selectNodeContents(el);
                const box = el.tagName === "IMG" ? el.getBoundingClientRect() : range.getBoundingClientRect();
                if (!box.width) return;
                const page = el.ownerDocument.documentElement.clientWidth;
                expect(box.left, el.textContent.trim() || el.alt).to.be.at.least(16);
                expect(box.right, el.textContent.trim() || el.alt).to.be.at.most(page - 16);
            });
        });
    });

    it("renders every column heading as a left-aligned bar on the footer ground", () => {
        cy.get("footer.usa-footer .usa-footer__primary-link").each(($h) => {
            expect($h).to.have.class("usa-footer__primary-link--button");
            expect($h.css("background-color")).to.equal("rgba(0, 0, 0, 0)");
            expect($h.css("justify-content")).to.equal("flex-start");
            expect($h.css("margin-bottom")).to.equal("0px");
        });
    });

    it("draws a single rule between the columns and the policy row", () => {
        cy.get("footer.usa-footer .usa-footer__nav").should("have.css", "border-bottom-style", "none");
        cy.get("footer.usa-footer .usa-footer__required-links").should(
            "have.css",
            "border-top-style",
            "none"
        );
    });
});
