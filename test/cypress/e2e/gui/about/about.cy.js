// Covers OP#1097/OP#1158 "Find an answer or committee record without knowing
// which publication holds it" -- the About Us section landing page, the
// FAQ/HAC TOC + interior pages (the monograph-toc/monograph-section pattern
// shared with departmenthistory's Short History/Buildings), the section's
// five static pages, and the site-wide footer Content Warning link.
//
// baseUrl comes from CYPRESS_BASE_URL (this worktree's .env) -- see
// cypress.config.cjs and README "Parallel worktrees".

// The tests only read the page, so they share one visit.
describe("About Us section landing page", { testIsolation: false }, () => {
    before(() => cy.visit("about"));

    it("lists links to every about/* subsection", () => {
        cy.get("main h1").should("contain.text", "About Us");
        // The About Us section list, from the site menu (OP#1571).
        cy.get("aside.before .hsg-section-nav .hsg-sidebar-panel__title").should("have.text", "About Us");
        cy.contains("aside.before .hsg-section-nav a", "Frequently Asked Questions").should("have.attr", "href").and("match", /\/about\/faq$/);
        cy.contains("aside.before .hsg-section-nav a", "Historical Advisory Committee").should("have.attr", "href").and("match", /\/about\/hac$/);
    });

    it("sidebar lists the About Us menu's entries in its order, Overview current", () => {
        // The reference site's aside#sections order (7 entries), after the
        // section landing's own "Overview" entry, as in the menu.
        cy.get("aside.before .hsg-section-nav a").then(($links) => {
            const labels = [...$links].map((el) => el.textContent.trim());
            expect(labels).to.deep.equal([
                "Overview",
                "Contact Us",
                "Frequently Asked Questions",
                "The Historian",
                "Historical Advisory Committee",
                "Recent Publications",
                "Reports",
                "Content Warning",
            ]);
        });
        cy.get("aside.before .hsg-section-nav a[aria-current]").should("have.text", "Overview");
    });

    it("offers no brochure download (OP#1530)", () => {
        cy.get("main h1").should("contain.text", "About Us");
        cy.get("main").should("not.contain.text", "brochure");
        cy.get('main a[href*="brochure"]').should("not.exist");
    });
});

describe("Contact Us", () => {
    it("gives the email address and no phone number (OP#1530)", () => {
        cy.request("about/contact-us").its("status").should("eq", 200);
        cy.visit("about/contact-us");
        cy.contains("main p", "can be reached via email at")
            .should("contain.text", "history@state.gov.")
            .and("not.contain.text", "phone");
        cy.get("main").invoke("text").should("not.match", /\d{3}-\d{3}-\d{4}/);
    });
});

describe("FAQ: accordion landing, section, prev/next, exact-division guard", () => {
    // OP#1416: the landing page is a USWDS accordion with the answers in
    // place, not a sidenav list linking out to one page per question. The
    // interior pages stay live (search results link to them).
    it("lists every question as an accordion button controlling an answer on the same page", () => {
        cy.visit("about/faq");
        cy.get("main h1").should("contain.text", "Frequently Asked Questions");
        cy.get("main .usa-sidenav").should("not.exist");
        // other-publications is append-only upstream: lower bound, not an exact count
        cy.get(".hsg-faq.usa-accordion .usa-accordion__button").should("have.length.at.least", 5);
        cy.get(".hsg-faq .usa-accordion__button").each(($button) => {
            cy.get(`#${$button.attr("aria-controls")}.usa-accordion__content`).should("exist");
        });
    });

    it("starts with every answer closed, and opening one closes the other (OP#1563)", () => {
        cy.visit("about/faq");
        cy.get(".hsg-faq .usa-accordion__button").each(($button) => {
            expect($button.attr("aria-expanded")).to.eq("false");
        });
        cy.get("#faq-state-records").should("not.be.visible");
        cy.get("#faq-what-is-frus").should("not.be.visible");

        cy.contains(".hsg-faq .usa-accordion__button", "Foreign Relations of the United States").click();
        cy.get("#faq-what-is-frus").should("be.visible").find("a").should("exist");
        cy.get(".hsg-faq .usa-accordion__button").first().click();
        cy.get("#faq-state-records").should("be.visible");
        cy.get("#faq-what-is-frus").should("not.be.visible");
    });

    it("leaves room between the heading and the accordion (OP#1563)", () => {
        cy.visit("about/faq");
        cy.get("main h1").then(($h1) => {
            cy.get(".hsg-faq").should(($faq) => {
                const gap = $faq[0].getBoundingClientRect().top - $h1[0].getBoundingClientRect().bottom;
                expect(gap).to.be.closeTo(16, 1);
            });
        });
    });

    it("marks each question with a plus, or a minus when open", () => {
        cy.visit("about/faq");
        const icon = ($button) => {
            const before = getComputedStyle($button[0], "::before");
            return { content: before.content, width: before.width, mask: before.maskImage || before.webkitMaskImage };
        };
        cy.get(".hsg-faq .usa-accordion__button").first().then(($closed) => {
            const { content, width, mask } = icon($closed);
            expect(content).to.equal('""');
            expect(width).to.equal("24px");
            expect(mask).to.contain("add.svg");
        });
        cy.get(".hsg-faq .usa-accordion__button").first().click()
            .should("have.attr", "aria-expanded", "true")
            .then(($open) => {
                expect(icon($open).mask).to.contain("remove.svg");
            });
    });

    it("does not flash closed answers open while USWDS loads", () => {
        // Hold back uswds.min.js, and look at the answers as soon as they are
        // parsed: USWDS has not run yet. An earlier test loaded the page, so
        // clear the browser cache first: a cached script never reaches the
        // intercept, USWDS runs at once and the check sees it loaded.
        cy.wrap(Cypress.automation("remote:debugger:protocol", { command: "Network.clearBrowserCache" }));
        cy.intercept("**/resources/js/uswds.min.js", (req) => {
            req.on("response", (res) => res.setDelay(3000));
        });
        const seen = {};
        cy.visit("about/faq", {
            timeout: 20000,
            onBeforeLoad(win) {
                const poll = win.setInterval(() => {
                    const first = win.document.getElementById("faq-state-records");
                    const other = win.document.getElementById("faq-what-is-frus");
                    if (first && other) {
                        win.clearInterval(poll);
                        seen.loading = win.document.documentElement.classList.contains("usa-js-loading");
                        seen.first = win.getComputedStyle(first).display;
                        seen.other = win.getComputedStyle(other).display;
                    }
                }, 20);
            },
        });
        cy.wrap(seen).should("deep.equal", { loading: true, first: "none", other: "none" });
        cy.get("#faq-what-is-frus").should("not.be.visible");
        cy.get("#faq-state-records").should("not.be.visible");
    });

    // These two only read the landing page, so they share one visit.
    describe("answers on the landing page", { testIsolation: false }, () => {
        before(() => cy.visit("about/faq"));

        it("shows the answer without repeating the question as a heading inside it", () => {
            cy.get("#faq-state-records").within(() => {
                cy.get("p").should("have.length.at.least", 1);
                cy.get(".tei-head").should("not.exist");
            });
        });

        it("resolves the $app link placeholders in the answers against the app root", () => {
            cy.get(".hsg-faq a[href*='$app']").should("not.exist");
            cy.get(".hsg-faq a[href$='/historicaldocuments/about-frus']").should("exist");
        });
    });

    it("interior page still opens and its sidebar marks the section current", () => {
        cy.visit("about/faq/what-is-frus");
        cy.get("main h1").should("contain.text", "Foreign Relations of the United States");
        cy.get("nav[aria-label='Side navigation'] a.usa-current").should("exist");
    });

    it("breadcrumb links back through the FAQ TOC", () => {
        cy.visit("about/faq/what-is-frus");
        cy.get("nav[aria-label='breadcrumb']").first().within(() => {
            cy.contains("a", /^\s*About\s*$/);
            cy.contains("li", "Where can I find information");
        });
        cy.get("nav[aria-label='breadcrumb']").first().contains("a", "Frequently Asked Questions").click();
        cy.location("pathname").should("match", /\/about\/faq$/);
    });

    it("rejects a whitespace-mangled or unknown section id (exact-division guard)", () => {
        cy.request({ url: "about/faq/what-is-frus%20", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
        cy.request({ url: "about/faq/no-such-question", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
    });
});

describe("HAC: TOC, nested meeting-notes subchapters, video embed, exact-division guard", () => {
    it("TOC lists top-level sections plus a Meeting Notes chapter", () => {
        cy.visit("about/hac");
        // The TEI title, as production heads the page; the page title and
        // breadcrumb keep the short "Historical Advisory Committee".
        cy.get("main h1").should("have.text", "Advisory Committee on Historical Diplomatic Documentation");
        cy.get("nav[aria-label='breadcrumb'] li[aria-current='page']").should("contain.text", "Historical Advisory Committee");
        cy.contains(".usa-sidenav a", "Members").should("have.attr", "href").and("match", /\/about\/hac\/members$/);
        cy.contains(".usa-sidenav a", "Meeting Notes").should("exist");
    });

    it("the sidebar lists the chapters only, Meeting Notes marked on a meeting's page (OP#1609)", () => {
        cy.visit("about/hac/december-1996");
        cy.get("aside.before nav.toc .usa-sidenav__sublist").should("not.exist");
        cy.get("aside.before nav.toc a").should("have.length.at.most", 6)
            .and("have.length.at.least", 3);
        cy.get("aside.before nav.toc a[aria-current]").should("have.length", 1)
            .and("have.attr", "aria-current", "true")
            .and("have.text", "Meeting Notes");
        cy.visit("about/hac/members");
        cy.get("aside.before nav.toc a[aria-current='page']").should("have.text", "Members");
    });

    it("Meeting Notes lists links to the meetings, not their text", () => {
        // It used to render all the meetings since 1996 on one 6 MB page.
        cy.request("about/hac/meeting-notes").its("body.length").should("be.lessThan", 500000);
        cy.visit("about/hac/meeting-notes");
        cy.get("main h1").should("have.text", "Meeting Notes");
        cy.get("main .hsg-monograph__chapter-contents h2").should("have.text", "Contents");
        cy.get("main .hsg-monograph__chapter-contents a").should("have.length.at.least", 115);
        cy.contains("main .hsg-monograph__chapter-contents a", "December 2024")
            .should("have.attr", "href").and("match", /\/about\/hac\/December-2024$/);
        cy.contains("main .hsg-monograph__chapter-contents a", "March 1996").click();
        cy.location("pathname").should("match", /\/about\/hac\/march-1996$/);
        cy.get("main h1").should("have.text", "March 1996");
    });

    it("shows simple lists without bullets", () => {
        // the charter's items carry their own numbers or letters
        ["charter", "members"].forEach((section) => {
            cy.visit(`about/hac/${section}`);
            cy.get("main ul.hsg-list-simple").should("have.length.at.least", 1)
                .each(($ul) => expect($ul).to.have.css("list-style-type", "none"));
        });
    });

    it("keeps the numbers of an ordered list", () => {
        cy.visit("about/hac/march-1996");
        cy.get("main ol.tei-list").should("have.css", "list-style-type", "decimal");
    });

    it("opens a meeting-notes subchapter and shows its YouTube video embed", () => {
        // HAC's presentations moved from a dead Brightcove account to the
        // Department's YouTube channel (HistoryAtState/hac#75, OP#1638):
        // the TEI media element renders as hsg-jinks.odd's youtube-nocookie
        // player plus a "Watch ... on YouTube" link (OP#1640).
        cy.request("about/hac/September-2024").its("body")
            .should("match", /<iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\/OmlivrUcMbA"/)
            .and("match", /<a href="https:\/\/www\.youtube\.com\/watch\?v=OmlivrUcMbA">Watch [^<]* on YouTube<\/a>/)
            .and("not.match", /brightcove/i);
    });

    it("mixed-case and lowercase meeting subchapter ids both resolve (no casing normalization)", () => {
        cy.visit("about/hac/March-2025");
        cy.get("main h1").should("exist");
        cy.visit("about/hac/december-1996");
        cy.get("main h1").should("exist");
    });

    it("rejects a whitespace-mangled or unknown section id (exact-division guard)", () => {
        cy.request({ url: "about/hac/members%20", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
        cy.request({ url: "about/hac/no-such-meeting", failOnStatusCode: false }).then((response) => {
            expect(response.status).to.eq(404);
        });
    });
});

describe("Static pages: contact-us, the-historian, reports, content-warning", () => {
    it("Contact Us page reads and links the FAQ", () => {
        cy.visit("about/contact-us");
        cy.get("main h1").should("contain.text", "Contact Us");
        cy.contains("a", "Frequently Asked Questions").should("have.attr", "href").and("match", /\/about\/faq$/);
    });

    it("The Historian page lists past directors", () => {
        cy.visit("about/the-historian");
        cy.get("main h1").should("contain.text", "The Historian");
        cy.contains("li", "John Powers").should("exist");
    });

    it("Reports page links its PDF report", () => {
        cy.visit("about/reports");
        cy.get("main h1").should("contain.text", "Reports to Congress");
        cy.contains("a", "Report to Congress").should("have.attr", "href").and("match", /static\.history\.state\.gov/);
    });

    it("Content Warning page shows the notice", () => {
        cy.visit("about/content-warning");
        cy.get("main h1").should("contain.text", "Content Warning");
        // A plain paragraph, as in production, not an alert box.
        cy.get("main .usa-alert").should("not.exist");
        cy.contains("main p", "may contain offensive language").should("exist");
    });
});

describe("Recent Publications: cross-collection FRUS listing", () => {
    it("renders the page even when no volume falls in the current/prior year window", () => {
        // Which volumes are listed depends on the data and on the current
        // year, so no test here counts them (see CLAUDE.md "Cypress
        // assertions on data-package counts").
        cy.visit("about/recent-publications");
        cy.get("main h1").should("contain.text", "Recent Publications");
    });

    it("gives every listed volume its title (OP#1529)", () => {
        // Holds for any data, an empty list included.
        cy.visit("about/recent-publications");
        cy.get("main").then(($main) => {
            const links = $main.find("h2 + ul > li > a").toArray();
            links.forEach((link) => {
                expect(link.textContent.trim(), link.getAttribute("href")).not.to.equal("");
                expect(link.textContent, link.getAttribute("href")).not.to.match(/^Foreign Relations/);
            });
        });
    });

    // Each year's volumes, with the chapters each released that year, read
    // from a page's year sections: Recent Publications' h2 year headings,
    // or Status of the Series' "Published in" ones. Both pages use the same
    // markup: h2, then a list of volume links (bulleted here, numbered
    // there), each with a ul of chapter links.
    const releasesByYear = ($main, yearPattern) =>
        $main.find("h2").toArray()
            .map((h2) => ({ h2, m: h2.textContent.trim().match(yearPattern) }))
            .filter(({ m }) => m)
            .map(({ h2, m }) => ({
                year: m[1],
                volumes: Cypress.$(h2).next("ol, ul").children("li").toArray().map((li) => ({
                    title: Cypress.$(li).children("a").text().trim(),
                    href: Cypress.$(li).children("a").attr("href"),
                    chapters: Cypress.$(li).find("ul > li > a").toArray()
                        .map((a) => a.getAttribute("href")),
                })),
            }));

    it("bullets the volumes rather than numbering them", () => {
        cy.visit("about/recent-publications");
        cy.get("main h1").should("contain.text", "Recent Publications");
        cy.get("main h2 + ol").should("not.exist");
        cy.get("main h2 + ul").each(($ul) => {
            expect($ul.css("list-style-type")).to.equal("disc");
        });
    });

    it("lists the newest year first, volumes alphabetical, no dates", () => {
        // Holds for any data, an empty list included.
        cy.visit("about/recent-publications");
        cy.get("main h1").should("contain.text", "Recent Publications");
        cy.get("main").then(($main) => {
            const years = releasesByYear($main, /^(\d{4})$/);
            const numbers = years.map((y) => Number(y.year));
            expect(numbers, "years").to.deep.equal([...numbers].sort((a, b) => b - a));
            years.forEach((y) => {
                const titles = y.volumes.map((v) => v.title);
                expect(titles, y.year).to.deep.equal([...titles].sort());
            });
            expect($main.find("time"), "dates").to.have.length(0);
        });
    });

    it("lists the same volumes and chapter releases as Status of the Series", () => {
        // Holds for any data: per year, the same volumes, and under each the
        // same chapters, as Status of the Series lists. That page orders
        // both by date, this one alphabetically and in document order, so
        // they are compared sorted.
        const sorted = (years) => years.map((y) => ({
            year: y.year,
            volumes: y.volumes
                .map((v) => ({ href: v.href, chapters: [...v.chapters].sort() }))
                .sort((a, b) => a.href.localeCompare(b.href)),
        }));
        cy.visit("historicaldocuments/status-of-the-series");
        cy.get("main h1", { timeout: 15000 }).should("exist");
        cy.get("main").then(($status) => {
            const expected = releasesByYear($status, /^Published in (\d{4})$/);
            cy.visit("about/recent-publications");
            cy.get("main h1").should("contain.text", "Recent Publications");
            cy.get("main").then(($main) => {
                expect(sorted(releasesByYear($main, /^(\d{4})$/))).to.deep.equal(sorted(expected));
                // Where the data has chapter releases (the dev subset's
                // incrementally published volumes do), they are listed
                // under their volume.
                if (expected.some((y) => y.volumes.some((v) => v.chapters.length > 0))) {
                    cy.get("main h2 + ul > li > ul > li > a").should("have.length.at.least", 1)
                        .first().should("have.attr", "href").and("match", /historicaldocuments\/frus[^/]+\/[^/]+$/);
                }
            });
        });
    });
});

describe("Content Warning link is reachable from outside the About Us section", () => {
    it("footer links to /about/content-warning from a non-about page", () => {
        cy.visit("historicaldocuments");
        cy.get("footer").contains("a", "Content Warning").should("have.attr", "href").and("match", /\/about\/content-warning$/);
    });
});
