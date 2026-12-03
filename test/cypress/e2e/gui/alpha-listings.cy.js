// Alphabetical listings share one pattern (modules/templates/alpha.xqm): an A-Z bar of
// plain links that wraps, letters with no entries grayed out; a heading
// per letter with a thin rule; unbulleted lists, name-only lists flowing
// into columns, annotated lists in one column. Lists under 40 entries get
// no bar. Data-derived counts are lower bounds (CLAUDE.md).

const viewports = [
    [1440, 900],
    [1024, 768],
    [390, 844],
];

const listings = [
    // path, heading level of the letters, layout
    ["countries/all", "h2", "columns"],
    ["countries/archives/all", "h2", "columns"],
    ["departmenthistory/people/chiefsofmission/by-country", "h2", "columns"],
    ["departmenthistory/travels/president", "h3", "columns"],
    ["departmenthistory/travels/secretary", "h3", "columns"],
    ["departmenthistory/visits", "h3", "columns"],
];

const expectNoHorizontalOverflow = () => {
    cy.document().then((doc) => {
        const width = doc.documentElement.clientWidth;
        expect(doc.documentElement.scrollWidth, "page scroll width").to.be.at.most(width);
        doc.querySelectorAll("main .hsg-alpha-nav, main .hsg-alpha, main .hsg-alpha *").forEach((el) => {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0) return;
            expect(rect.right, `${el.tagName}.${el.className} right edge`).to.be.at.most(width + 0.5);
            expect(rect.left, `${el.tagName}.${el.className} left edge`).to.be.at.least(-0.5);
        });
    });
};

describe("alphabetical listings", () => {
    listings.forEach(([path, level, layout]) => {
        it(`/${path}: bar, letter headings, unbulleted ${layout}`, () => {
            cy.visit(path);
            // The bar: all 26 letters in place, plain links for the letters
            // with entries, each pointing at its heading on the page
            cy.get("main .hsg-alpha-nav li").should("have.length", 26);
            cy.get("main .hsg-alpha-nav ul")
                .should("have.css", "flex-wrap", "wrap")
                .and("have.css", "list-style-type", "none");
            cy.get("main .hsg-alpha-nav a").should("have.length.at.least", 14).each(($a) => {
                const id = $a.attr("href").replace(/^#/, "");
                expect($a.attr("href")).to.match(/^#letter-[A-Z]$/);
                cy.get(`[id="${id}"]`).should("have.length", 1)
                    .find(`${level}.hsg-alpha__letter`).should("have.text", $a.text());
            });
            cy.get("main .hsg-alpha-nav__none").each(($none) => {
                expect($none.css("color")).to.eq("rgb(173, 173, 173)");
            });
            // Letter headings with a thin rule
            cy.get(`main .hsg-alpha ${level}.hsg-alpha__letter`).should("have.length.at.least", 14).first()
                .should("have.css", "border-bottom-width", "1px")
                .and("have.css", "border-bottom-style", "solid");
            // Unbulleted lists
            cy.get("main .hsg-alpha__list").should("have.length.at.least", 14).each(($ul) => {
                expect($ul.css("list-style-type")).to.eq("none");
            });
            cy.get(`main .hsg-alpha.hsg-alpha--${layout}`).should("exist");
        });
    });

    viewports.forEach(([width, height]) => {
        it(`wraps and nothing runs past the screen at ${width}px`, () => {
            cy.viewport(width, height);
            ["countries/all", "departmenthistory/visits", "departmenthistory/people/by-name/a"].forEach((path) => {
                cy.visit(path);
                cy.get("main .hsg-alpha-nav a").should("have.length.at.least", 14);
                expectNoHorizontalOverflow();
            });
            if (width === 390) {
                // 26 letters do not fit one row at phone width: the bar wraps
                cy.visit("countries/all");
                cy.get("main .hsg-alpha-nav li").then(($lis) => {
                    const tops = new Set([...$lis].map((li) => Math.round(li.getBoundingClientRect().top)));
                    expect(tops.size).to.be.at.least(2);
                });
            }
        });
    });

    it("name-only lists flow into columns, one letter group never split", () => {
        cy.viewport(1440, 900);
        cy.visit("countries/all");
        cy.get("main .hsg-alpha--columns").should("have.css", "column-count", "3");
        cy.get("main .hsg-alpha__group").then(($groups) => {
            const lefts = new Set([...$groups].map((g) => Math.round(g.getBoundingClientRect().left)));
            expect(lefts.size, "column positions").to.eq(3);
            $groups.each((_, g) => expect(g.getClientRects().length, `${g.id} in one piece`).to.eq(1));
        });
        cy.viewport(390, 844);
        cy.get("main .hsg-alpha__group").then(($groups) => {
            const lefts = new Set([...$groups].map((g) => Math.round(g.getBoundingClientRect().left)));
            expect(lefts.size, "one column at phone width").to.eq(1);
        });
    });

    it("travels and visits: the A-Z list goes full width below the shorter list", () => {
        cy.viewport(1440, 900);
        [
            ["departmenthistory/travels/president", "By President", "By Destination"],
            ["departmenthistory/visits", "By Year", "By Country"],
        ].forEach(([path, first, second]) => {
            cy.visit(path);
            cy.contains("main h2", first).then(($first) => {
                cy.contains("main h2", second).then(($second) => {
                    const a = $first[0].getBoundingClientRect();
                    const b = $second[0].getBoundingClientRect();
                    expect(b.top, `${second} below ${first}`).to.be.greaterThan(a.top);
                    expect(Math.round(b.left)).to.eq(Math.round(a.left));
                });
            });
            cy.get("main .hsg-alpha").then(($list) => {
                const prose = $list[0].closest(".usa-prose").getBoundingClientRect();
                expect($list[0].getBoundingClientRect().width).to.be.closeTo(prose.width, 1);
            });
        });
    });

    it("short lists get no bar and no bullets", () => {
        [
            "departmenthistory/people/chiefsofmission/by-organization",
            "departmenthistory/people/principalofficers",
        ].forEach((path) => {
            cy.visit(path);
            cy.get("main .hsg-alpha-nav").should("not.exist");
            cy.get("main .usa-prose ul").should("have.length.at.least", 1).each(($ul) => {
                expect($ul.css("list-style-type"), path).to.eq("none");
            });
        });
    });

    it("people by name: the bar links to the letter pages and marks the current one", () => {
        cy.visit("departmenthistory/people/by-name");
        cy.get("main .hsg-alpha-nav a[aria-current]").should("not.exist");
        cy.contains("main .hsg-alpha-nav a", /^B$/).should("have.attr", "href").and("match", /\/people\/by-name\/b$/);
        cy.visit("departmenthistory/people/by-name/b");
        cy.get("main .hsg-alpha-nav a[aria-current=page]").should("have.text", "B")
            .and("have.css", "background-color", "rgb(11, 71, 120)");
    });
});
