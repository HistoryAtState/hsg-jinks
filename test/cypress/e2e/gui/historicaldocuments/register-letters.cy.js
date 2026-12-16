// The FRUS persons and terms registers take the shared alphabetical-listing
// pattern (modules/templates/alpha.xqm) through hsg-jinks.odd and the
// ext:register-* helpers in modules/frus-ext.xqm: an A-Z bar above, a
// letter heading per group, the entries flush left with their hanging
// indent and no extra level of indentation. Groups follow the TEI where it
// has per-letter lists, and split a flat list where the letter changes.

// Media emulation goes through the Chrome DevTools protocol, as in
// print-view.cy.js, so the print test needs a Chromium-based browser.
const setMedia = (media) =>
    Cypress.automation("remote:debugger:protocol", {
        command: "Emulation.setEmulatedMedia",
        params: { media },
    });

describe("FRUS registers grouped by letter", () => {
    [
        // TEI groups the entries in a wrapper item per letter
        ["frus1981-88v05/persons", "Abrahamson, James A."],
        ["frus1981-88v05/terms", "ABM"],
        // one list per letter
        ["frus1989-92v31/persons", "Akhromeyev, Sergei F."],
        // one list per letter, 374 entries
        ["frus1958-60v05mSupp/persons", null],
        // Most volumes have one flat list, grouped where the letter
        // changes; none of those volumes is served by the test data set.
    ].forEach(([path, firstEntry]) => {
        it(`${path}: a letter heading per group, entries left-aligned with no extra indentation`, () => {
            cy.visit(`historicaldocuments/${path}`);
            cy.get("main .hsg-register .hsg-alpha__group").should("have.length.at.least", 15);
            cy.get("main .hsg-register h2.hsg-alpha__letter").first().should("have.text", "A");
            if (firstEntry) {
                // whitespace collapsed: the data may break a line inside a name
                cy.get("main .hsg-register .hsg-alpha__group").first().find("li").first()
                    .should(($li) => expect($li.text().replace(/\s+/g, " ")).to.contain(firstEntry));
            }
            // Each group's entries start with its letter's heading
            cy.get("main .hsg-register .hsg-alpha__group").each(($group) => {
                expect($group.find("> ul.index > li").length, $group.attr("id")).to.be.at.least(1);
            });
            // No extra level of indentation: the lists sit flush with the
            // register's title, and entries keep their hanging indent
            cy.get("main h1").then(($h1) => {
                const left = $h1[0].getBoundingClientRect().left;
                cy.get("main .hsg-register ul.index").each(($ul) => {
                    expect($ul[0].getBoundingClientRect().left).to.be.closeTo(left, 1);
                    expect($ul.css("padding-left")).to.eq("0px");
                });
            });
            cy.get("main .hsg-register ul.index > li").first()
                .should("have.css", "padding-left", "24px")
                .and("have.css", "text-indent", "-24px");
        });
    });

    [1440, 1024, 390].forEach((width) => {
        it(`nothing runs past the screen at ${width}px`, () => {
            cy.viewport(width, 900);
            cy.visit("historicaldocuments/frus1981-88v05/persons");
            cy.get("main .hsg-alpha-nav a").should("have.length.at.least", 14);
            cy.document().then((doc) => {
                expect(doc.documentElement.scrollWidth).to.be.at.most(doc.documentElement.clientWidth);
                doc.querySelectorAll("main .hsg-alpha-nav, main .hsg-register, main .hsg-register *").forEach((el) => {
                    const rect = el.getBoundingClientRect();
                    if (rect.width === 0) return;
                    expect(rect.right, `${el.tagName}.${el.className}`).to.be.at.most(doc.documentElement.clientWidth + 0.5);
                });
            });
        });
    });

    it("a letter out of order heads a second group with its own id", () => {
        // frus1958-60v05mSupp's terms run E, F, E, F: ids stay unique
        cy.visit("historicaldocuments/frus1958-60v05mSupp/terms");
        cy.get("main .hsg-register .hsg-alpha__group").then(($groups) => {
            const ids = [...$groups].map((g) => g.id);
            expect(new Set(ids).size).to.eq(ids.length);
            expect(ids).to.include("letter-E-2");
        });
        cy.get("main .hsg-alpha-nav a[href='#letter-E']").should("have.length", 1);
    });

    it("bar links land on the register's letter headings", () => {
        cy.visit("historicaldocuments/frus1981-88v05/persons");
        cy.get("main .hsg-alpha-nav").should("have.length", 1);
        cy.contains("main .hsg-alpha-nav a", /^M$/).click();
        cy.location("hash").should("eq", "#letter-M");
        cy.get("#letter-M h2").should("have.text", "M");
    });

    it("in print the bar is hidden and the lists stay flush with the title", () => {
        cy.visit("historicaldocuments/frus1981-88v05/persons");
        cy.then(() => setMedia("print"));
        cy.get("main .hsg-alpha-nav").should("not.be.visible");
        cy.get("main h2.hsg-alpha__letter").first().should("be.visible");
        cy.get("main h1").then(($h1) => {
            const left = $h1[0].getBoundingClientRect().left;
            cy.get("main .hsg-register ul.index").first().then(($ul) => {
                expect($ul[0].getBoundingClientRect().left).to.be.closeTo(left, 1);
            });
        });
        cy.then(() => setMedia(""));
    });
});
