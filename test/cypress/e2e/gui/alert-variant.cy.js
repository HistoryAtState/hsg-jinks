// Every warning box on the site is the red USWDS alert variant, as on the
// milestones page (OP#1567); none is the yellow "warning" variant.

describe("warning boxes", () => {
    [
        "milestones",
        "departmenthistory/people/principals-chiefs",
        "departmenthistory/travels/president",
        // about/content-warning is a plain paragraph, as in production
    ].forEach((path) => {
        it(`/${path} shows its notice in the red variant`, () => {
            cy.visit(path);
            cy.get("main .usa-alert").first().should("have.class", "usa-alert--error");
            cy.get(".usa-alert--warning").should("not.exist");
        });
    });
});
