// Service records in the by-name and by-year listings match production's
// (hsg-shell's pocom:format-index): start date falls back to the
// appointment, a missing end date is not "present", living people have an
// open life range, roles in production's order; and the by-year listing
// includes anyone with a dated event in the year.

const personEntry = (id) =>
    cy.get(`main a[href$="/departmenthistory/people/${id}"]`).closest(".usa-collection__item");

const roleTexts = ($items) =>
    Cypress._.map($items, (li) => li.querySelector(".usa-collection__heading").textContent.trim() + " | " +
        (li.querySelector(".usa-collection__meta")?.textContent.trim() ?? ""));

describe("by-name service records", () => {
    beforeEach(() => {
        cy.visit("departmenthistory/people/by-name/a");
    });

    it("Acheson: roles in production's order, no end date is not 'present'", () => {
        personEntry("acheson-dean-gooderham").within(() => {
            cy.get(".usa-collection__heading a").should("have.text", "Dean Gooderham Acheson (1893–1971)");
            cy.get(".usa-collection .usa-collection__item").then(($items) => {
                expect(roleTexts($items)).to.deep.equal([
                    "Assistant Secretary of State | 1941",
                    "Assistant Secretary of State for Legislative Affairs | 1945",
                    "Under Secretary of State | 1945–1947",
                    "Secretary of State | 1949–1953",
                ]);
            });
        });
    });

    it("Abramowitz: appointment dates, Career Ambassador with no end, country after the title", () => {
        personEntry("abramowitz-morton-isaac").within(() => {
            cy.get(".usa-collection .usa-collection__item").then(($items) => {
                expect(roleTexts($items)).to.deep.equal([
                    "Ambassador Extraordinary and Plenipotentiary, Thailand | 1978–1981",
                    "Assistant Secretary of State for Intelligence and Research | 1985–1989",
                    "Ambassador Extraordinary and Plenipotentiary, Turkey | 1989–1991",
                    "Career Ambassador | 1989",
                ]);
            });
        });
    });

    it("Aaron: start date falls back to the appointment, open life range", () => {
        personEntry("aaron-david-laurence").within(() => {
            cy.get(".usa-collection__heading a").should("contain.text", "David Laurence Aaron (1938–").and("not.contain.text", "?)");
            cy.get(".usa-collection .usa-collection__meta").first().should("have.text", "1993–1997");
        });
    });

    it("never shows 'present' or an unknown start", () => {
        cy.get("main .usa-collection .usa-collection .usa-collection__meta").each(($meta) => {
            expect($meta.text()).not.to.match(/present|^\?/);
        });
    });
});

describe("by-year listing", () => {
    it("1778 lists Benjamin Franklin, his France mission highlighted", () => {
        cy.visit("departmenthistory/people/by-year/1778");
        personEntry("franklin-benjamin").within(() => {
            cy.get(".usa-collection .usa-collection__item").then(($items) => {
                expect(roleTexts($items)).to.deep.equal([
                    "Minister Plenipotentiary, France | 1778–1785",
                    "Minister Plenipotentiary, Sweden | 1782",
                ]);
            });
            cy.get(".usa-collection__item--current").should("have.length", 1).and("contain.text", "France");
        });
    });
});

describe("service records in the by-name and by-year listings (OP#1616)", () => {
    // A person's positions are a sublist of their entry: no rule between
    // the name and the positions, nor between the positions.
    ["departmenthistory/people/by-name/a", "departmenthistory/people/by-year/1900"].forEach((url) => it(url, () => {
        cy.visit(url);
        cy.get("main .usa-collection .usa-collection > .usa-collection__item").should("have.length.at.least", 5)
            .each(($li) => expect($li.css("border-top-width"), $li.text().slice(0, 40)).to.eq("0px"));
    }));
});
