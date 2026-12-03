// "Note to Readers" notices sit below the page title on every page, with
// the same space around them: 16px under the h1 and at least 24px before
// what follows. One page per template that shows a notice.

const pages = [
    "/education",
    "/education/modules",
    "/education/modules/documents-intro",
    "/milestones",
    "/milestones/all",
    "/milestones/1750-1775",
    "/milestones/1750-1775/incidents",
    "/departmenthistory/short-history",
    "/departmenthistory/short-history/containmentandcoldwar",
    "/departmenthistory/people/chiefsofmission",
    "/departmenthistory/people/principals-chiefs",
    "/departmenthistory/travels/president",
    "/departmenthistory/travels/president/france",
];

describe("Note to Readers notices", () => {
    pages.forEach((path) => {
        it(`sit below the title with even spacing on ${path}`, () => {
            cy.viewport(1440, 900);
            cy.visit(path);
            cy.get("main h1").first().then(($h1) => {
                cy.get("main .usa-alert--error").first().then(($alert) => {
                    const h1 = $h1[0];
                    const alert = $alert[0];
                    // the title comes first in the document
                    expect(h1.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0);
                    const gapAbove = alert.getBoundingClientRect().top - h1.getBoundingClientRect().bottom;
                    expect(gapAbove).to.be.closeTo(16, 1);
                    let next = alert.nextElementSibling;
                    while (next && next.getBoundingClientRect().height === 0) next = next.nextElementSibling;
                    if (next) {
                        const gapBelow = next.getBoundingClientRect().top - alert.getBoundingClientRect().bottom;
                        expect(gapBelow).to.be.at.least(23.5);
                    }
                });
            });
        });
    });
});
