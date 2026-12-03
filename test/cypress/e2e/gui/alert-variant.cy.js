// Every warning box on the site keeps the USWDS "error" alert class, as on
// the milestones page (OP#1567); none is the yellow "warning" variant. The
// theme restyles those boxes as a calm "take note" panel: pale yellow, a
// thin gold bar on the left and a gold-brown warning icon, with text and
// links that pass WCAG AA on that background.

describe("warning boxes", () => {
    [
        "milestones",
        "departmenthistory/people/principals-chiefs",
        "departmenthistory/travels/president",
        // about/content-warning is a plain paragraph, as in production
    ].forEach((path) => {
        it(`/${path} shows its notice as a pale yellow note`, () => {
            cy.visit(path);
            cy.get("main .usa-alert").first().should("have.class", "usa-alert--error");
            cy.get(".usa-alert--warning").should("not.exist");

            cy.get("main .usa-alert--error").first().as("note")
                .should("have.css", "background-color", "rgb(250, 243, 209)")
                .and("have.css", "border-left-width", "4px")
                .and("have.css", "border-left-style", "solid")
                .and("have.css", "border-left-color", "rgb(221, 170, 1)");
            cy.get("@note").find(".usa-alert__body")
                .should("have.css", "background-color", "rgb(250, 243, 209)")
                .and("have.css", "color", "rgb(27, 27, 27)");
            cy.get("@note").find(".usa-alert__body").then(($body) => {
                const before = window.getComputedStyle($body[0], "::before");
                expect(before.backgroundColor).to.eq("rgb(107, 90, 57)");
                const mask = before.maskImage || before.webkitMaskImage;
                expect(mask).to.include("warning.svg");
            });
        });
    });
});
