// Department History wording restored to production's (history.state.gov):
// intros, the career-appointee note, breadcrumbs, <title>s, the chiefs of
// mission listing's section heading and full dates, and the Bayard link.
// Headings are in headings.cy.js.

const text = ($el) => $el.text().replace(/\s+/g, " ").trim();
const SITE = "Office of the Historian";
const lastCrumb = () => cy.get('nav[aria-label="breadcrumb"] li').last();

describe("Department History wording", () => {
    it("by-name and by-year intros", () => {
        cy.visit("departmenthistory/people/by-name");
        cy.get("main .usa-prose > p").first().should(($p) =>
            expect(text($p)).to.eq("Select a letter to view the names and records of all matching Principal Officers and Chiefs of Mission."));
        cy.visit("departmenthistory/people/by-year");
        cy.get("main .usa-prose > p").first().should(($p) =>
            expect(text($p)).to.eq("Select a year to view the Principal Officers and Chiefs of Mission who served in that year."));
    });

    ["departmenthistory/people/by-name/a", "departmenthistory/people/by-year/1800"].forEach((path) => {
        it(`/${path} explains the asterisk`, () => {
            cy.visit(path);
            cy.get("main .usa-prose > p").should("contain.text", "Note: Career Foreign Service appointees are asterisked.");
        });
    });

    it("principal officers breadcrumb", () => {
        cy.visit("departmenthistory/people/principalofficers");
        lastCrumb().should(($li) => expect(text($li)).to.eq("Principal Officers By Title"));
        cy.visit("departmenthistory/people/principalofficers/secretary");
        cy.get('nav[aria-label="breadcrumb"] li').eq(-2).should(($li) => expect(text($li)).to.eq("Principal Officers By Title"));
    });

    it("secretaries breadcrumb", () => {
        cy.visit("departmenthistory/people/secretaries");
        lastCrumb().should(($li) => expect(text($li)).to.eq("Biographies of the Secretaries of State"));
    });

    it("per-role and per-mission pages have production's <title>", () => {
        cy.visit("departmenthistory/people/principalofficers/secretary-of-foreign-affairs-continental-congress");
        cy.title().should("eq", `Secretaries of Foreign Affairs Under the Continental Congress - Principal Officers - People - Department History - ${SITE}`);
        cy.visit("departmenthistory/people/chiefsofmission/afghanistan");
        cy.title().should("eq", `Afghanistan - Chiefs of Mission - People - Department History - ${SITE}`);
    });

    it("a country's chiefs of mission: one heading, full dates, country alone in the breadcrumb", () => {
        cy.visit("departmenthistory/people/chiefsofmission/afghanistan");
        // The h1 names the list; no "Chiefs of Mission" h2 repeats it
        // (OP#1615). "Other Nominees" still heads its own list.
        cy.get("main h1").should("have.text", "Chiefs of Mission for Afghanistan");
        cy.get("main h2").then(($h2) => {
            const texts = [...$h2].map((h) => h.textContent.trim());
            expect(texts).not.to.include("Chiefs of Mission");
            expect(texts).to.include("Other Nominees");
        });
        lastCrumb().should(($li) => expect(text($li)).to.eq("Afghanistan"));
        cy.get('main a[href$="/departmenthistory/people/hornibrook-william-harrison"]')
            .closest(".usa-collection__item")
            .find(".usa-collection__meta")
            .should(($p) => expect(text($p)).to.eq("Envoy Extraordinary and Minister Plenipotentiary, May 4, 1935–March 16, 1936"));
    });

    it("Thomas F. Bayard is linked in the Principal Officers and Chiefs of Mission article", () => {
        cy.visit("departmenthistory/people/principals-chiefs");
        cy.contains("main a", "Thomas F. Bayard").should("have.attr", "href").and("match", /\/departmenthistory\/people\/bayard-thomas-francis$/);
    });
});
