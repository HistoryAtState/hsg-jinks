// Upstream frus.odd list/dateline design (OP#1317). The former item/label/
// opener ODD guards are retired; these tests pin the adopted markup contract
// so a regression in the ODD chain (odd:merge replaces wholesale!) is caught
// structurally, not just visually.

const VOLUME = "historicaldocuments/frus1981-88v05";

describe("FRUS description lists (upstream design)", () => {
    it("renders a subject list as ul.description with its label as a heading line", () => {
        cy.visit(`${VOLUME}/d16`);
        cy.get("ul.description.subtype-subject", { timeout: 15000 })
            .first()
            .within(() => {
                cy.get("li.listLabel").should("contain.text", "SUBJECT");
                cy.get("li").should("have.length.at.least", 2);
            });
    });

    it("renders a participants list the same way", () => {
        cy.visit(`${VOLUME}/d38`);
        cy.get("ul.description.subtype-participants", { timeout: 15000 })
            .first()
            .find("li.listLabel")
            .should("exist");
    });
});

describe("FRUS participants grouped by agency or delegation", () => {
    // A group nested inside a participants entry is not another indent step:
    // the group's label ("State:") and its names sit on the same measure as
    // an ungrouped entry (hsg-shell 95b02bb8). Leaf entries and group labels
    // all start at one left edge.
    const leftEdges = ($list) =>
        [...$list[0].querySelectorAll("li")]
            // every entry that holds no group, except the list's own label
            .filter((li) => !li.querySelector("ul"))
            .filter((li) => !(li.parentElement === $list[0] && li.classList.contains("listLabel")))
            .map((li) => Math.round(li.getBoundingClientRect().left));

    [
        ["labeled groups", "historicaldocuments/frus1981-88v05/d94"],
        ["unlabeled groups", "historicaldocuments/frus1958-60v05mSupp/eta_d8"],
    ].forEach(([kind, url]) => {
        it(`sets ${kind} on the ungrouped entries' measure`, () => {
            cy.visit(url);
            cy.get("main ul.description.subtype-participants", { timeout: 15000 })
                .first()
                .should(($list) => {
                    expect($list.find("ul").length, "nested groups").to.be.greaterThan(0);
                    const edges = new Set(leftEdges($list));
                    expect([...edges], "left edges of entries and group labels").to.have.length(1);
                });
        });
    });

    it("sets a group's label in italic, not bold, as in print", () => {
        cy.visit("historicaldocuments/frus1981-88v05/d94");
        cy.get("main ul.description.subtype-participants", { timeout: 15000 })
            .first()
            .should(($list) => {
                const top = $list.children("li.listLabel")[0];
                const group = $list.find("ul.description > li.listLabel")[0];
                expect(Number(getComputedStyle(top).fontWeight), "the list's own label").to.be.at.least(700);
                expect(group.textContent.trim()).to.eq("Office of the Vice President");
                expect(getComputedStyle(group).fontStyle).to.eq("italic");
                expect(Number(getComputedStyle(group).fontWeight)).to.be.below(600);
            });
    });
});

describe("FRUS dateline (upstream design)", () => {
    it("is an inline span inside the opener paragraph, floated by its rendition", () => {
        cy.visit(`${VOLUME}/d57`);
        cy.get("p.opener", { timeout: 15000 }).first().within(() => {
            cy.get("span.dateline").should("contain.text", "July 8, 1985");
        });
        // the invalid shape the retired opener guard used to prevent
        cy.get("p.opener > div").should("not.exist");
    });
});

describe("FRUS index divisions", () => {
    // The same check on the back-matter index lives in
    // volume-front-back-matter.cy.js, the one test that renders that slow
    // page (OP#1470).
    it("renders register entries as items of one flat ul.index (OP#1539)", () => {
        cy.visit(`${VOLUME}/persons`);
        cy.get("main ul.index > li", { timeout: 15000 }).should("have.length.at.least", 50);
        cy.get("main ul.index ul").should("not.exist");
        cy.get("main div.tei-item").should("not.exist");
        cy.get("main ul.index").first().should("have.css", "list-style-type", "none");
    });
});

describe("FRUS labelled lists", () => {
    // Point 2 of eta_d20 has a page break between its label and its item
    // (OP#1543): the label must still head its own dt, the item its dd.
    it("pairs a label with its item across a page break", () => {
        cy.visit("historicaldocuments/frus1958-60v05mSupp/eta_d20");
        cy.get("main dl.frus-labeled-list", { timeout: 15000 })
            .filter(":contains('reasonably strong role')")
            .first()
            .as("list");
        cy.get("@list").children("li").should("not.exist");
        cy.get("@list")
            .children("dt")
            .filter(":contains('2.')")
            .next("dd")
            .should("contain.text", "reasonably strong role")
            .find("a.tei-pb")
            .should("exist");
    });
});
