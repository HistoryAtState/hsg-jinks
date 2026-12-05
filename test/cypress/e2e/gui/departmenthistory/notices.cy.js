// The "Note to Readers" notices in Department History, placed where
// production (hsg-shell) places them: the POCOM hiatus notice right below
// the h1 of every page that lists POCOM records, and the Travels of the
// President notice only on president listings, never on a secretary's.

const pocomRoutes = [
    "departmenthistory/people/by-name",
    "departmenthistory/people/by-name/a",
    "departmenthistory/people/by-year",
    "departmenthistory/people/by-year/1800",
    "departmenthistory/people/principalofficers",
    "departmenthistory/people/principalofficers/secretary",
    "departmenthistory/people/chiefsofmission/by-country",
    "departmenthistory/people/chiefsofmission/by-organization",
    "departmenthistory/people/chiefsofmission/japan",
];

describe("POCOM hiatus notice", () => {
    pocomRoutes.forEach((route) => {
        it(`shows below the h1 on ${route}`, () => {
            cy.visit(route);
            cy.get("main h1")
                .next(".usa-alert--error")
                .should("contain.text", "Note to Readers")
                .and("contain.text", "Principal Officers and Chiefs of Mission database");
        });
    });
});

describe("Travels of the President hiatus notice", () => {
    it("is absent from a secretary's travels listing", () => {
        cy.visit("departmenthistory/travels/secretary/kerry-john-forbes");
        cy.get("main h1").should("contain.text", "John Forbes Kerry");
        cy.get("main .usa-alert").should("not.exist");
    });

    it("is present on a president's by-destination listing", () => {
        cy.visit("departmenthistory/travels/president/france");
        cy.get("main h1")
            .next(".usa-alert--error")
            .should("contain.text", "Travels of the President database");
    });
});

describe("Note to Readers dates (OP#1620)", () => {
    // Every notice sets its posted and updated dates the same way:
    // right-aligned, italic, regular weight.
    [
        "departmenthistory/people/principals-chiefs",
        "departmenthistory/travels/president/france",
        "departmenthistory/short-history",
        "milestones",
        "education",
    ].forEach((url) => it(url, () => {
        cy.visit(url);
        cy.contains(".usa-alert__text", /Notice\s+posted/)
            .should("have.class", "hsg-notice__date")
            .and("have.css", "text-align", "right")
            .and("have.css", "font-style", "italic")
            .and("have.css", "font-weight", "400");
    }));
});
