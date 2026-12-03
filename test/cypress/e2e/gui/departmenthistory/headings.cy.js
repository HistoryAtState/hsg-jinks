// Department History page headings, ported from hsg-shell's per-route
// headline specs (tests/cypress/e2e/departmenthistory/*, OP#1466). Routes
// another spec already asserts the heading of are left out: buildings,
// buildings/section2 and section3, short-history and its foundations and
// origins chapters, and wwi.


const shouldBeHeaded = (expected) =>
    cy.get("main h1").filter(":visible").first().should(($h1) => {
        expect($h1.text().replace(/\s+/g, " ").trim()).to.eq(expected);
    });

describe("department history page headings", () => {
    [
        ["departmenthistory", "Department History"],
        ["departmenthistory/buildings/foreword", "Original Foreword"],
        ["departmenthistory/buildings/intro", "Introduction"],
        ["departmenthistory/buildings/section1", "The Period of the Continental Congress"],
        ["departmenthistory/diplomatic-couriers", "U.S. Diplomatic Couriers"],
        ["departmenthistory/people/principals-chiefs", "Principal Officers and Chiefs of Mission"],
        ["departmenthistory/people/secretaries", "Biographies of the Secretaries of State"],
        ["departmenthistory/people/by-name", "Principal Officers and Chiefs of Mission Alphabetical Listing"],
        ["departmenthistory/people/by-name/a", "Principal Officers and Chiefs of Mission, by Name: A"],
        ["departmenthistory/people/by-year", "Principal Officers and Chiefs of Mission Chronological Listing"],
        ["departmenthistory/people/by-year/1800", "Principal Officers and Chiefs of Mission, by Year: 1800"],
        ["departmenthistory/people/principalofficers", "Principal Officers By Title"],
        ["departmenthistory/people/chiefsofmission/by-country", "Chiefs of Mission By Country"],
        ["departmenthistory/people/chiefsofmission/by-organization", "Chiefs of Mission to International Organizations"],
        ["departmenthistory/people/chiefsofmission/japan", "Chiefs of Mission for Japan"],
        ["departmenthistory/travels/president", "Travels Abroad of the President"],
        ["departmenthistory/travels/secretary", "Travels Abroad of the Secretary of State"],
        ["departmenthistory/visits", "Visits by Foreign Leaders"],
        ["departmenthistory/visits/1990", "Visits by Foreign Leaders in 1990"],
        ["departmenthistory/visits/albania", "Visits by Foreign Leaders of Albania"],
    ].forEach(([path, expected]) => {
        it(`/${path} is headed "${expected}"`, () => {
            cy.visit(path);
            shouldBeHeaded(expected);
        });
    });
});
